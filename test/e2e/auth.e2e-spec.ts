import 'dotenv/config';
import { Controller, Get } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { Roles } from '../../src/common/decorators/roles.decorator';
import { PrismaService } from '../../src/prisma/prisma.service';

@Controller()
class SsrGuardProbeController {
  @Get('test-ssr-tutor-probe')
  @Roles(Role.TUTOR, Role.ADMIN)
  tutorProbe() {
    return { ok: true };
  }

  @Get('test-ssr-admin-probe')
  @Roles(Role.ADMIN)
  adminProbe() {
    return { ok: true };
  }
}

describe('M2 Auth, RBAC, Media & Health (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [SsrGuardProbeController],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns 200 with database up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      database: 'up',
    });
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('POST /api/auth/login succeeds for seeded ADMIN and TUTOR, sets HttpOnly cookie, and validates input & next', async () => {
    const adminRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@genz.test', password: 'Admin@123456' })
      .expect(200);

    expect(adminRes.body.user).toMatchObject({
      email: 'admin@genz.test',
      role: 'ADMIN',
      tutorProfileId: null,
    });
    expect(adminRes.body.user.passwordHash).toBeUndefined();
    expect(adminRes.body.redirectTo).toBe('/admin');

    const adminCookies = adminRes.headers['set-cookie'] as unknown as string[];
    expect(Array.isArray(adminCookies)).toBe(true);
    const cookieStr = adminCookies.join(';');
    expect(cookieStr).toContain('genz_token=');
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('SameSite=Lax');

    const tutorRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'tutor1@genz.test',
        password: 'Tutor@123456',
        next: '//evil.com',
      })
      .expect(200);

    expect(tutorRes.body.user).toMatchObject({
      email: 'tutor1@genz.test',
      role: 'TUTOR',
    });
    expect(tutorRes.body.user.tutorProfileId).toBeTruthy();
    expect(tutorRes.body.redirectTo).toBe('/tutor');

    for (const controlNext of [
      '/\t/evil.com',
      '/\n/evil.com',
      '/\r/evil.com',
      '/\x00/evil.com',
      'javascript:alert(1)',
    ]) {
      const ctrlRes = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'tutor1@genz.test',
          password: 'Tutor@123456',
          next: controlNext,
        })
        .expect(200);
      expect(ctrlRes.body.redirectTo).toBe('/tutor');
    }

    const validNextRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'tutor1@genz.test',
        password: 'Tutor@123456',
        next: '/tutor?tab=1',
      })
      .expect(200);
    expect(validNextRes.body.redirectTo).toBe('/tutor?tab=1');

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@genz.test', password: 'WrongPassword' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'admin@genz.test',
        password: 'Admin@123456',
        role: 'ADMIN',
      })
      .expect(400);
  });

  it('GET /api/auth/me supports cookie & Bearer, rejects unauthenticated & deactivated users, and logout clears cookie', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);

    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'tutor1@genz.test', password: 'Tutor@123456' })
      .expect(200);

    const rawCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const cookieHeader = rawCookies[0].split(';')[0];
    const jwtToken = cookieHeader.replace('genz_token=', '');

    const meCookie = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', [cookieHeader])
      .expect(200);
    expect(meCookie.body.user.email).toBe('tutor1@genz.test');

    const meBearer = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${jwtToken}`)
      .expect(200);
    expect(meBearer.body.user.email).toBe('tutor1@genz.test');

    const logoutRes = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', [cookieHeader])
      .expect(200);
    expect(logoutRes.body).toEqual({ ok: true });

    const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[];
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', clearedCookies)
      .expect(401);

    // Deactivated user immediately fails with 401 even with previously valid token
    const tempEmail = `temp-deactivate-${Date.now()}@genz.test`;
    const tempHash = await bcrypt.hash('Temp@123456', 10);
    const tempUser = await prisma.user.create({
      data: {
        email: tempEmail,
        passwordHash: tempHash,
        fullName: 'Temp Deactivated User',
        role: Role.TUTOR,
        isActive: true,
      },
    });

    try {
      const tempLogin = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Temp@123456' })
        .expect(200);
      const tempCookie = (tempLogin.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Cookie', [tempCookie])
        .expect(200);

      await prisma.user.update({
        where: { id: tempUser.id },
        data: { isActive: false },
      });

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Cookie', [tempCookie])
        .expect(401);

      // Re-enable user.isActive, create inactive tutorProfile -> 401 on /me and /login
      await prisma.user.update({
        where: { id: tempUser.id },
        data: { isActive: true },
      });
      await prisma.tutorProfile.create({
        data: {
          userId: tempUser.id,
          specialization: 'Tajweed & Quran',
          bio: 'Temporary tutor profile for deactivation test.',
          languages: ['English'],
          timezone: 'UTC',
          isActive: false,
        },
      });

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Cookie', [tempCookie])
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Temp@123456' })
        .expect(401);
    } finally {
      await prisma.user.delete({ where: { id: tempUser.id } });
    }
  });

  it('GET /login strips malicious ?next= and HtmlOrJsonExceptionFilter renders 401/403 SSR HTML', async () => {
    const loginHtml = await request(app.getHttpServer())
      .get('/login?next=https://evil.com')
      .expect(200);
    expect(loginHtml.text).toContain('Portal Sign In');
    expect(loginHtml.text).not.toContain('https://evil.com');

    const tabBypassHtml = await request(app.getHttpServer())
      .get('/login?next=%2F%09%2Fevil.com')
      .expect(200);
    expect(tabBypassHtml.text).toContain('Portal Sign In');
    expect(tabBypassHtml.text).not.toContain('evil.com');

    const unauthSsr = await request(app.getHttpServer())
      .get('/test-ssr-tutor-probe')
      .expect(401);
    expect(unauthSsr.text).toContain('/login?next=%2Ftest-ssr-tutor-probe');

    const tutorLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'tutor1@genz.test', password: 'Tutor@123456' })
      .expect(200);
    const tutorCookie = (tutorLogin.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const forbiddenSsr = await request(app.getHttpServer())
      .get('/test-ssr-admin-probe')
      .set('Cookie', [tutorCookie])
      .expect(403);
    expect(forbiddenSsr.text).toContain('Access Denied (403)');
    expect(forbiddenSsr.text).toContain('/tutor');
  });

  it('GET /uploads/projects/:filename serves seeded PNG, supports Range 206 MP4 streaming, and blocks non-UUID paths', async () => {
    const pngRes = await request(app.getHttpServer())
      .get('/uploads/projects/00000000-0000-4000-8000-000000000101.png')
      .expect(200);
    expect(pngRes.headers['content-type']).toContain('image/png');
    expect(pngRes.headers['x-content-type-options']).toBe('nosniff');

    const mp4RangeRes = await request(app.getHttpServer())
      .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
      .set('Range', 'bytes=0-63')
      .expect(206);
    expect(mp4RangeRes.headers['accept-ranges']).toBe('bytes');
    expect(mp4RangeRes.headers['content-type']).toContain('video/mp4');
    expect(mp4RangeRes.headers['content-range']).toMatch(/^bytes 0-63\/\d+$/);
    expect(mp4RangeRes.headers['content-length']).toBe('64');

    await request(app.getHttpServer())
      .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
      .set('Range', 'bytes=0abc-5def')
      .expect(416);

    await request(app.getHttpServer())
      .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
      .set('Range', 'bytes=-5def')
      .expect(416);

    await request(app.getHttpServer())
      .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
      .set('Range', 'bytes=-')
      .expect(416);

    await request(app.getHttpServer())
      .get('/uploads/projects/not-a-uuid.png')
      .expect(400);
  });
});
