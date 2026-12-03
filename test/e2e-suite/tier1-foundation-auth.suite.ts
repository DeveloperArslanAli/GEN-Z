import * as bcrypt from 'bcryptjs';
import {
  cleanupCreatedRecords,
  createTestDb,
  disconnectTestDb,
  TestDbContext,
} from './helpers/db';
import {
  api,
  getBaseUrl,
  loginAs,
  loginAsAdmin,
  loginAsTutor1,
  loginAsTutor2,
} from './helpers/http';

describe('Tier 1 — Foundation, Media Serving, Seed Data & Auth/RBAC', () => {
  let db: TestDbContext;
  let baseUrl: string;

  beforeAll(() => {
    baseUrl = getBaseUrl();
    db = createTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb(db);
  });

  describe('INF-01: Health Check', () => {
    it('GET /health returns 200 with status ok and database up', async () => {
      const res = await api(baseUrl).get('/health').expect(200);
      expect(res.body).toMatchObject({
        status: 'ok',
        database: 'up',
      });
      expect(typeof res.body.timestamp).toBe('string');
      expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
    });
  });

  describe('INF-03: Local Seeded Media Serving & Range Streaming', () => {
    it('GET seeded PNG returns 200 with image/png, nosniff header, and PNG magic bytes', async () => {
      const res = await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-000000000101.png')
        .expect(200);

      expect(res.headers['content-type']).toContain('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['accept-ranges']).toBe('bytes');
      const bodyBuf = Buffer.isBuffer(res.body)
        ? res.body
        : Buffer.from(res.text || '');
      expect(bodyBuf.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
    });

    it('GET seeded MP4 without Range returns 200 with video/mp4 and Accept-Ranges bytes', async () => {
      const res = await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
        .expect(200);

      expect(res.headers['content-type']).toContain('video/mp4');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['accept-ranges']).toBe('bytes');
      expect(Number(res.headers['content-length'])).toBeGreaterThan(64);
    });

    it('GET seeded MP4 with Range bytes=0-63 returns 206 Partial Content with exact Content-Range', async () => {
      const res = await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
        .set('Range', 'bytes=0-63')
        .expect(206);

      expect(res.headers['accept-ranges']).toBe('bytes');
      expect(res.headers['content-type']).toContain('video/mp4');
      expect(res.headers['content-range']).toMatch(/^bytes 0-63\/\d+$/);
      expect(res.headers['content-length']).toBe('64');
      expect(Buffer.isBuffer(res.body)).toBe(true);
      expect((res.body as Buffer).length).toBe(64);
    });

    it('GET seeded MP4 with open-ended Range bytes=16- returns 206 Partial Content to EOF', async () => {
      const res = await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-000000000104.mp4')
        .set('Range', 'bytes=16-')
        .expect(206);

      expect(res.headers['content-range']).toMatch(/^bytes 16-\d+\/\d+$/);
      expect(Number(res.headers['content-length'])).toBeGreaterThan(0);
    });
  });

  describe('INF-04: Seeded PostgreSQL Dataset Presence & Hash Integrity', () => {
    it('Seeded users, tutors, students, classes, schedules, notes, articles, projects, media, programs, inquiries, and audit logs exist', async () => {
      const [
        users,
        tutorProfiles,
        students,
        classes,
        schedules,
        sessionNotes,
        articles,
        projects,
        media,
        programs,
        inquiries,
        auditLogs,
      ] = await Promise.all([
        db.prisma.user.findMany({
          where: { email: { in: ['admin@genz.test', 'tutor1@genz.test', 'tutor2@genz.test'] } },
        }),
        db.prisma.tutorProfile.findMany({
          where: { id: { in: ['seed-tutor-profile-1', 'seed-tutor-profile-2'] } },
        }),
        db.prisma.student.count(),
        db.prisma.tuitionClass.count(),
        db.prisma.classSchedule.count(),
        db.prisma.sessionNote.count(),
        db.prisma.researchArticle.count({ where: { isPublished: true } }),
        db.prisma.academicProject.count({ where: { isPublished: true } }),
        db.prisma.projectMedia.count(),
        db.prisma.islamicProgram.findMany({ where: { isPublished: true } }),
        db.prisma.contactInquiry.count(),
        db.prisma.auditLog.count(),
      ]);

      expect(users).toHaveLength(3);
      for (const u of users) {
        expect(u.passwordHash.startsWith('$2')).toBe(true);
      }
      const adminUser = users.find((u) => u.email === 'admin@genz.test');
      expect(adminUser).toBeDefined();
      expect(await bcrypt.compare('Admin@123456', adminUser!.passwordHash)).toBe(true);

      expect(tutorProfiles).toHaveLength(2);
      expect(students).toBeGreaterThanOrEqual(4);
      expect(classes).toBeGreaterThanOrEqual(3);
      expect(schedules).toBeGreaterThanOrEqual(4);
      expect(sessionNotes).toBeGreaterThanOrEqual(4);
      expect(articles).toBeGreaterThanOrEqual(4);
      expect(projects).toBeGreaterThanOrEqual(4);
      expect(media).toBeGreaterThanOrEqual(6);
      expect(programs.map((p) => p.region).sort()).toEqual(['ASIA', 'EUROPE', 'GULF']);
      expect(inquiries).toBeGreaterThanOrEqual(2);
      expect(auditLogs).toBeGreaterThanOrEqual(3);
    });
  });

  describe('AUTH-01: Login, Logout, /me & SSR /login', () => {
    it('GET /login renders SSR form with expected control IDs', async () => {
      const res = await api(baseUrl).get('/login').expect(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('id="login-form"');
      expect(res.text).toContain('id="login-email"');
      expect(res.text).toContain('id="login-password"');
      expect(res.text).toContain('id="login-next"');
    });

    it('POST /api/auth/login as ADMIN sets HttpOnly SameSite=Lax cookie and omits passwordHash', async () => {
      const result = await loginAsAdmin(baseUrl);
      expect(result.user).toMatchObject({
        email: 'admin@genz.test',
        role: 'ADMIN',
        tutorProfileId: null,
      });
      expect((result.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined();
      expect(result.redirectTo).toBe('/admin');

      const cookieStr = result.setCookieHeaders.join(';');
      expect(cookieStr).toContain('genz_token=');
      expect(cookieStr).toContain('HttpOnly');
      expect(cookieStr).toContain('SameSite=Lax');
    });

    it('POST /api/auth/login as TUTOR returns tutorProfileId and /tutor redirectTo', async () => {
      const result = await loginAsTutor1(baseUrl);
      expect(result.user).toMatchObject({
        email: 'tutor1@genz.test',
        role: 'TUTOR',
        tutorProfileId: 'seed-tutor-profile-1',
      });
      expect(result.redirectTo).toBe('/tutor');
    });

    it('POST /api/auth/login preserves safe relative next path', async () => {
      const result = await loginAs(
        'tutor1@genz.test',
        'Tutor@123456',
        baseUrl,
        '/tutor?tab=schedules',
      );
      expect(result.redirectTo).toBe('/tutor?tab=schedules');
    });

    it('GET /api/auth/me authenticates via genz_token cookie and Authorization Bearer JWT', async () => {
      const login = await loginAsTutor1(baseUrl);

      const cookieRes = await api(baseUrl)
        .get('/api/auth/me')
        .set('Cookie', [login.cookie])
        .expect(200);
      expect(cookieRes.body.user).toMatchObject({
        email: 'tutor1@genz.test',
        role: 'TUTOR',
        tutorProfileId: 'seed-tutor-profile-1',
      });

      const bearerRes = await api(baseUrl)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${login.token}`)
        .expect(200);
      expect(bearerRes.body.user.email).toBe('tutor1@genz.test');
    });

    it('POST /api/auth/logout clears genz_token cookie so subsequent /api/auth/me returns 401', async () => {
      const login = await loginAsTutor1(baseUrl);

      const logoutRes = await api(baseUrl)
        .post('/api/auth/logout')
        .set('Cookie', [login.cookie])
        .expect(200);
      expect(logoutRes.body).toEqual({ ok: true });

      const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[];
      expect(Array.isArray(clearedCookies)).toBe(true);

      await api(baseUrl)
        .get('/api/auth/me')
        .set('Cookie', clearedCookies)
        .expect(401);
    });
  });

  describe('AUTH-02 & AUTH-03: Role Guards & Tutor Ownership Scoping', () => {
    it('ADMIN can access SSR /admin and GET /api/admin/analytics', async () => {
      const admin = await loginAsAdmin(baseUrl);

      const ssrRes = await api(baseUrl)
        .get('/admin')
        .set('Cookie', [admin.cookie])
        .expect(200);
      expect(ssrRes.headers['content-type']).toContain('text/html');

      await api(baseUrl)
        .get('/api/admin/analytics')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
    });

    it('TUTOR can access SSR /tutor and GET /api/tutor/dashboard', async () => {
      const tutor = await loginAsTutor1(baseUrl);

      const ssrRes = await api(baseUrl)
        .get('/tutor')
        .set('Cookie', [tutor.cookie])
        .expect(200);
      expect(ssrRes.headers['content-type']).toContain('text/html');

      const dashRes = await api(baseUrl)
        .get('/api/tutor/dashboard')
        .set('Authorization', `Bearer ${tutor.token}`)
        .expect(200);
      expect(dashRes.body.tutorProfile).toMatchObject({
        id: 'seed-tutor-profile-1',
      });
    });

    it('TUTOR1 and TUTOR2 only receive classes belonging to their own tutorProfileId', async () => {
      const tutor1 = await loginAsTutor1(baseUrl);
      const tutor2 = await loginAsTutor2(baseUrl);

      const t1Res = await api(baseUrl)
        .get('/api/tutor/classes')
        .set('Authorization', `Bearer ${tutor1.token}`)
        .expect(200);
      const t1Ids = (t1Res.body as Array<{ id: string; tutorProfileId: string }>).map(
        (c) => c.id,
      );
      expect(t1Ids).toEqual(expect.arrayContaining(['seed-class-1', 'seed-class-2']));
      expect(t1Ids).not.toContain('seed-class-3');
      for (const cls of t1Res.body as Array<{ tutorProfileId: string }>) {
        expect(cls.tutorProfileId).toBe('seed-tutor-profile-1');
      }

      const t2Res = await api(baseUrl)
        .get('/api/tutor/classes')
        .set('Authorization', `Bearer ${tutor2.token}`)
        .expect(200);
      const t2Ids = (t2Res.body as Array<{ id: string; tutorProfileId: string }>).map(
        (c) => c.id,
      );
      expect(t2Ids).toContain('seed-class-3');
      expect(t2Ids).not.toContain('seed-class-1');
      expect(t2Ids).not.toContain('seed-class-2');
    });

    it('ADMIN can inspect /api/tutor/dashboard aggregated and filtered by ?tutorProfileId=', async () => {
      const admin = await loginAsAdmin(baseUrl);

      const allDash = await api(baseUrl)
        .get('/api/tutor/dashboard')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect(allDash.body.tutorProfile).toBeNull();
      expect((allDash.body.classes as Array<{ id: string }>).length).toBeGreaterThanOrEqual(3);

      const filteredClasses = await api(baseUrl)
        .get('/api/tutor/classes?tutorProfileId=seed-tutor-profile-2')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      const ids = (filteredClasses.body as Array<{ id: string; tutorProfileId: string }>).map(
        (c) => c.id,
      );
      expect(ids).toContain('seed-class-3');
      expect(ids).not.toContain('seed-class-1');
    });

    it('Cleanup helper sanity check leaves seeded data untouched', async () => {
      await cleanupCreatedRecords(db.prisma, {
        userIds: ['seed-user-admin'],
        projectIds: ['seed-nonexistent'],
      });
      const adminStillExists = await db.prisma.user.findUnique({
        where: { id: 'seed-user-admin' },
      });
      expect(adminStillExists).not.toBeNull();
    });
  });
});
