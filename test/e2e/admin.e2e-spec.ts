import 'dotenv/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

function createTinyPngBuffer(): Buffer {
  // Valid minimal 1x1 PNG
  return Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489' +
      '0000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex',
  );
}

describe('M5 Admin Portal ADM-01..09 & AUTH-02 (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let adminCookie: string;
  let tutor1Cookie: string;

  const createdProjectIds: string[] = [];
  const createdResearchIds: string[] = [];
  const createdProgramIds: string[] = [];
  const createdTutorProfileIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdStudentIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdInquiryIds: string[] = [];
  const suiteStartedAt = new Date();

  async function loginAndGetCookie(
    email: string,
    password: string,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    return cookies[0].split(';')[0];
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    [adminCookie, tutor1Cookie] = await Promise.all([
      loginAndGetCookie('admin@genz.test', 'Admin@123456'),
      loginAndGetCookie('tutor1@genz.test', 'Tutor@123456'),
    ]);
  });

  afterAll(async () => {
    if (createdClassIds.length > 0) {
      await prisma.tuitionClass.deleteMany({
        where: { id: { in: createdClassIds } },
      });
    }
    if (createdStudentIds.length > 0) {
      await prisma.student.deleteMany({
        where: { id: { in: createdStudentIds } },
      });
    }
    if (createdTutorProfileIds.length > 0) {
      await prisma.tutorProfile.deleteMany({
        where: { id: { in: createdTutorProfileIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    if (createdProgramIds.length > 0) {
      await prisma.islamicProgram.deleteMany({
        where: { id: { in: createdProgramIds } },
      });
    }
    if (createdResearchIds.length > 0) {
      await prisma.researchArticle.deleteMany({
        where: { id: { in: createdResearchIds } },
      });
    }
    if (createdProjectIds.length > 0) {
      await prisma.academicProject.deleteMany({
        where: { id: { in: createdProjectIds } },
      });
    }
    if (createdInquiryIds.length > 0) {
      await prisma.contactInquiry.deleteMany({
        where: { id: { in: createdInquiryIds } },
      });
    }
    await prisma.auditLog.deleteMany({
      where: { createdAt: { gte: suiteStartedAt } },
    });
    await app.close();
  });

  it('AUTH-02: enforces 401 unauthenticated and 403 for TUTOR across SSR /admin and /api/admin/*', async () => {
    const unauthSsr = await request(app.getHttpServer())
      .get('/admin')
      .expect(401);
    expect(unauthSsr.text).toContain('/login?next=%2Fadmin');

    await request(app.getHttpServer()).get('/api/admin/analytics').expect(401);
    await request(app.getHttpServer()).get('/api/admin/monitoring').expect(401);

    const tutorSsr = await request(app.getHttpServer())
      .get('/admin')
      .set('Cookie', [tutor1Cookie])
      .expect(403);
    expect(tutorSsr.text).toContain('Access Denied (403)');

    await request(app.getHttpServer())
      .get('/api/admin/analytics')
      .set('Cookie', [tutor1Cookie])
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/admin/tutors')
      .set('Cookie', [tutor1Cookie])
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/admin/inquiries/seed-inquiry-1')
      .set('Cookie', [tutor1Cookie])
      .send({ status: 'CONTACTED' })
      .expect(403);
  });

  it('SSR GET /admin renders layout navbar, tabs, upload form, inquiries, and monitoring for ADMIN', async () => {
    const res = await request(app.getHttpServer())
      .get('/admin')
      .set('Cookie', [adminCookie])
      .expect(200);

    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('Admin Portal');
    expect(res.text).toContain('data-logout-btn');
    expect(res.text).toContain('data-admin-tab="projects"');
    expect(res.text).toContain('data-admin-tab="monitoring"');
    expect(res.text).toContain('data-admin-tab="inquiries"');
    expect(res.text).toContain('enctype="multipart/form-data"');
    expect(res.text).toContain('/js/admin.js');
  });

  it('ADM-01: creates project, uploads valid PNG, rejects fake PNG (400), deletes media (200) and project (200)', async () => {
    const slug = `adm-e2e-proj-${Date.now()}`;
    const projRes = await request(app.getHttpServer())
      .post('/api/admin/projects')
      .set('Cookie', [adminCookie])
      .send({
        slug,
        title: 'Admin E2E Project',
        tier: 'FYP',
        domain: 'Systems',
        techStack: ['NestJS', 'PostgreSQL'],
        summary: 'End-to-end test project for local media persistence.',
        deliverables: 'Uploaded image file and cleanup verification.',
      })
      .expect(201);
    const projectId = projRes.body.id as string;
    createdProjectIds.push(projectId);

    // Reject fake magic bytes with 400
    await request(app.getHttpServer())
      .post(`/api/admin/projects/${projectId}/media`)
      .set('Cookie', [adminCookie])
      .attach('file', Buffer.from('not-a-real-png'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400);

    // Accept valid PNG (201) and serve it (200)
    const upRes = await request(app.getHttpServer())
      .post(`/api/admin/projects/${projectId}/media`)
      .set('Cookie', [adminCookie])
      .field('caption', 'Valid preview')
      .attach('file', createTinyPngBuffer(), {
        filename: 'valid.png',
        contentType: 'image/png',
      })
      .expect(201);
    expect(upRes.body.publicUrl).toMatch(/^\/uploads\/projects\/.+\.png$/);

    await request(app.getHttpServer()).get(upRes.body.publicUrl).expect(200);

    await request(app.getHttpServer())
      .delete(`/api/admin/projects/${projectId}/media/${upRes.body.id}`)
      .set('Cookie', [adminCookie])
      .expect(200);

    await request(app.getHttpServer()).get(upRes.body.publicUrl).expect(404);

    await request(app.getHttpServer())
      .delete(`/api/admin/projects/${projectId}`)
      .set('Cookie', [adminCookie])
      .expect(200);
  });

  it('ADM-02 & ADM-03: research articles & Islamic programs CRUD + URL validation', async () => {
    const badRes = await request(app.getHttpServer())
      .post('/api/admin/research')
      .set('Cookie', [adminCookie])
      .send({
        slug: `bad-link-${Date.now()}`,
        title: 'Bad External Link',
        category: 'Security',
        authors: 'Tester',
        abstract: 'Must reject javascript protocol in external links.',
        publishedDate: '2026-11-01T00:00:00.000Z',
        externalLinks: [{ label: 'Bad', url: 'javascript:alert(1)' }],
      })
      .expect(400);
    expect(badRes.body.statusCode).toBe(400);

    const artRes = await request(app.getHttpServer())
      .post('/api/admin/research')
      .set('Cookie', [adminCookie])
      .send({
        slug: `adm-e2e-art-${Date.now()}`,
        title: 'Verified Paper',
        category: 'AI Safety',
        authors: 'Dr. Researcher',
        abstract: 'Formal analysis of bounded deterministic inference.',
        publishedDate: '2026-11-01T00:00:00.000Z',
        externalLinks: [{ label: 'PDF', url: 'https://example.org/paper.pdf' }],
      })
      .expect(201);
    createdResearchIds.push(artRes.body.id);

    await request(app.getHttpServer())
      .delete(`/api/admin/research/${artRes.body.id}`)
      .set('Cookie', [adminCookie])
      .expect(200);

    const progRes = await request(app.getHttpServer())
      .post('/api/admin/islamic-programs')
      .set('Cookie', [adminCookie])
      .send({
        slug: `adm-e2e-prog-${Date.now()}`,
        title: 'Gulf Evening Quran',
        region: 'GULF',
        timezoneWindow: '18:00-20:00 GST',
        ageGroup: 'Ages 7-14',
        languages: ['Arabic', 'English'],
        curriculumSummary: 'Structured Tajweed and Quranic recitation program.',
      })
      .expect(201);
    createdProgramIds.push(progRes.body.id);
  });

  it('ADM-04..09: tutor lifecycle, student/class/schedule enrollment, analytics, monitoring, and inquiry triage', async () => {
    const email = `adm-e2e-tutor-${Date.now()}@genz.test`;
    const tutorRes = await request(app.getHttpServer())
      .post('/api/admin/tutors')
      .set('Cookie', [adminCookie])
      .send({
        email,
        password: 'TutorPassword@123',
        fullName: 'Ustadh E2E Admin',
        specialization: 'Tajweed',
        bio: 'Qualified instructor.',
        languages: ['English', 'Arabic'],
        timezone: 'Asia/Karachi',
      })
      .expect(201);
    expect(JSON.stringify(tutorRes.body)).not.toContain('passwordHash');
    const tutorProfileId = tutorRes.body.id as string;
    createdTutorProfileIds.push(tutorProfileId);
    createdUserIds.push(tutorRes.body.userId as string);

    // Duplicate email -> 409 Conflict
    await request(app.getHttpServer())
      .post('/api/admin/tutors')
      .set('Cookie', [adminCookie])
      .send({
        email,
        password: 'TutorPassword@123',
        fullName: 'Duplicate',
        specialization: 'Tajweed',
        bio: 'Duplicate email.',
        languages: ['English'],
        timezone: 'UTC',
      })
      .expect(409);

    const stuRes = await request(app.getHttpServer())
      .post('/api/admin/students')
      .set('Cookie', [adminCookie])
      .send({
        fullName: 'E2E Student',
        country: 'UK',
        region: 'EUROPE',
        timezone: 'Europe/London',
        programTrack: 'Tajweed',
        isActive: true,
      })
      .expect(201);
    createdStudentIds.push(stuRes.body.id);

    const clsRes = await request(app.getHttpServer())
      .post('/api/admin/classes')
      .set('Cookie', [adminCookie])
      .send({
        title: 'E2E Admin Class',
        subject: 'Tajweed',
        region: 'EUROPE',
        tutorProfileId,
        meetingUrl: 'https://meet.google.com/adm-e2e-cls',
        studentIds: [stuRes.body.id],
      })
      .expect(201);
    createdClassIds.push(clsRes.body.id);
    expect(clsRes.body.enrollments).toHaveLength(1);

    await request(app.getHttpServer())
      .post(`/api/admin/classes/${clsRes.body.id}/schedules`)
      .set('Cookie', [adminCookie])
      .send({
        dayOfWeek: 2,
        startTimeUtc: '17:30',
        durationMinutes: 60,
        tutorTimezone: 'Asia/Karachi',
        studentTimezone: 'Europe/London',
        effectiveFrom: '2026-11-01T00:00:00.000Z',
      })
      .expect(201);

    const analyticsRes = await request(app.getHttpServer())
      .get('/api/admin/analytics')
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(typeof analyticsRes.body.adherenceRatePct).toBe('number');

    const monRes = await request(app.getHttpServer())
      .get('/api/admin/monitoring')
      .query({ tutorProfileId })
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(Array.isArray(monRes.body.adherenceByTutor)).toBe(true);
    expect(monRes.body.adherenceByTutor[0].expectedWeeklySlots).toBe(1);

    const inqCreate = await request(app.getHttpServer())
      .post('/api/public/inquiries')
      .send({
        fullName: 'Admin E2E Lead',
        phone: '+447700900111',
        country: 'UK',
        region: 'EUROPE',
        serviceLine: 'ACADEMIC_HELP',
        message: 'Inquiry for admin e2e status triage verification.',
      })
      .expect(201);
    createdInquiryIds.push(inqCreate.body.inquiry.id);

    const patchInq = await request(app.getHttpServer())
      .patch(`/api/admin/inquiries/${inqCreate.body.inquiry.id}`)
      .set('Cookie', [adminCookie])
      .send({ status: 'CONTACTED' })
      .expect(200);
    expect(patchInq.body.status).toBe('CONTACTED');

    await request(app.getHttpServer())
      .delete(`/api/admin/classes/${clsRes.body.id}`)
      .set('Cookie', [adminCookie])
      .expect(200);
  });
});
