import 'dotenv/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AttendanceStatus, ClassStatus, Region, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('M4 Tutor Tuition Portal TUT-01..05 (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tutor1Cookie: string;
  let tutor2Cookie: string;
  let adminCookie: string;

  const createdNoteIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdUserIds: string[] = [];

  async function loginAndGetCookie(email: string, password: string): Promise<string> {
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

    [tutor1Cookie, tutor2Cookie, adminCookie] = await Promise.all([
      loginAndGetCookie('tutor1@genz.test', 'Tutor@123456'),
      loginAndGetCookie('tutor2@genz.test', 'Tutor@123456'),
      loginAndGetCookie('admin@genz.test', 'Admin@123456'),
    ]);
  });

  afterAll(async () => {
    if (createdNoteIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          entityType: 'SessionNote',
          entityId: { in: createdNoteIds },
        },
      });
      await prisma.sessionNote.deleteMany({
        where: { id: { in: createdNoteIds } },
      });
    }
    if (createdClassIds.length > 0) {
      await prisma.tuitionClass.deleteMany({
        where: { id: { in: createdClassIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await app.close();
  });

  it('rejects unauthenticated requests with 401 on SSR /tutor and all /api/tutor/* routes', async () => {
    const ssrRes = await request(app.getHttpServer()).get('/tutor').expect(401);
    expect(ssrRes.text).toContain('/login?next=%2Ftutor');

    await request(app.getHttpServer()).get('/api/tutor/dashboard').expect(401);
    await request(app.getHttpServer()).get('/api/tutor/classes').expect(401);
    await request(app.getHttpServer())
      .get('/api/tutor/classes/seed-class-1/students')
      .expect(401);
    await request(app.getHttpServer()).get('/api/tutor/schedules').expect(401);
    await request(app.getHttpServer()).get('/api/tutor/session-notes').expect(401);
    await request(app.getHttpServer())
      .post('/api/tutor/session-notes')
      .send({
        tuitionClassId: 'seed-class-1',
        sessionDate: '2026-11-28',
        attendanceStatus: 'COMPLETED',
        topicsCovered: 'Unauth test',
        notes: 'Should fail 401',
      })
      .expect(401);
    await request(app.getHttpServer())
      .patch('/api/tutor/session-notes/seed-note-1')
      .send({ notes: 'Should fail 401' })
      .expect(401);
  });

  it('rejects TUTOR without TutorProfile (403) and deactivated TUTOR (401)', async () => {
    const email = `m4-noprofile-${Date.now()}@genz.test`;
    const passwordHash = await bcrypt.hash('Temp@123456', 10);
    const tempUser = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: 'Profileless Tutor',
        role: Role.TUTOR,
        isActive: true,
      },
    });
    createdUserIds.push(tempUser.id);

    const cookie = await loginAndGetCookie(email, 'Temp@123456');

    const ssrForbidden = await request(app.getHttpServer())
      .get('/tutor')
      .set('Cookie', [cookie])
      .expect(403);
    expect(ssrForbidden.text).toContain('Access Denied (403)');

    await request(app.getHttpServer())
      .get('/api/tutor/dashboard')
      .set('Cookie', [cookie])
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/tutor/classes')
      .set('Cookie', [cookie])
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/tutor/classes/seed-class-1/students')
      .set('Cookie', [cookie])
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/tutor/schedules')
      .set('Cookie', [cookie])
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/tutor/session-notes')
      .set('Cookie', [cookie])
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/tutor/session-notes')
      .set('Cookie', [cookie])
      .send({
        tuitionClassId: 'seed-class-1',
        sessionDate: '2026-11-28',
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Blocked topic',
        notes: 'Blocked note',
      })
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/tutor/session-notes/seed-note-1')
      .set('Cookie', [cookie])
      .send({ notes: 'Blocked edit' })
      .expect(403);

    await prisma.user.update({
      where: { id: tempUser.id },
      data: { isActive: false },
    });

    await request(app.getHttpServer())
      .get('/api/tutor/dashboard')
      .set('Cookie', [cookie])
      .expect(401);
  });

  it('TUT-01..04: tutor1 sees only assigned classes, schedules, students, safe meeting links, and zero /admin links on SSR /tutor', async () => {
    const ssrRes = await request(app.getHttpServer())
      .get('/tutor')
      .set('Cookie', [tutor1Cookie])
      .expect(200);

    expect(ssrRes.text).toContain('Tajweed Foundations');
    expect(ssrRes.text).toContain('https://meet.google.com/genz-tajweed-eu');
    expect(ssrRes.text).toContain('rel="noopener noreferrer"');
    expect(ssrRes.text).toContain('Join Online Meeting');
    expect(ssrRes.text).not.toContain('Arabic &amp; Islamic Studies — Asia');
    expect(ssrRes.text).not.toContain('Arabic & Islamic Studies — Asia');
    expect(ssrRes.text).not.toContain('href="/admin"');

    const dashRes = await request(app.getHttpServer())
      .get('/api/tutor/dashboard')
      .set('Cookie', [tutor1Cookie])
      .expect(200);

    expect(dashRes.body.tutorProfile.id).toBe('seed-tutor-profile-1');
    expect(dashRes.body.classes.length).toBeGreaterThanOrEqual(2);
    expect(
      dashRes.body.classes.every(
        (c: { tutorProfileId: string }) =>
          c.tutorProfileId === 'seed-tutor-profile-1',
      ),
    ).toBe(true);

    const classesRes = await request(app.getHttpServer())
      .get('/api/tutor/classes')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(classesRes.body.length).toBeGreaterThanOrEqual(2);
    for (const cls of classesRes.body) {
      expect(cls.tutorProfileId).toBe('seed-tutor-profile-1');
      if (cls.meetingUrl !== null) {
        expect(cls.meetingUrl).toMatch(/^https?:\/\//);
      }
    }

    const studentsRes = await request(app.getHttpServer())
      .get('/api/tutor/classes/seed-class-1/students')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    const studentIds = studentsRes.body.map((s: { id: string }) => s.id);
    expect(studentIds).toContain('seed-student-1');
    expect(studentIds).toContain('seed-student-2');

    const schedulesRes = await request(app.getHttpServer())
      .get('/api/tutor/schedules')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(schedulesRes.body.length).toBeGreaterThanOrEqual(3);
    for (const sched of schedulesRes.body) {
      expect(sched.tuitionClass.tutorProfileId).toBe('seed-tutor-profile-1');
      expect(typeof sched.tutorTimezone).toBe('string');
      expect(typeof sched.studentTimezone).toBe('string');
      expect(sched.dayOfWeek).toBeGreaterThanOrEqual(0);
      expect(sched.dayOfWeek).toBeLessThanOrEqual(6);
      expect(sched.startTimeUtc).toMatch(/^\d{2}:\d{2}$/);
    }
  });

  it('TUT-04: sanitizes unsafe javascript: meetingUrl in SSR and API responses', async () => {
    const unsafeClass = await prisma.tuitionClass.create({
      data: {
        title: 'Unsafe Meeting Link Probe',
        subject: 'Tajweed',
        region: Region.EUROPE,
        tutorProfileId: 'seed-tutor-profile-1',
        meetingUrl: 'javascript:alert(1)',
        status: ClassStatus.ACTIVE,
      },
    });
    createdClassIds.push(unsafeClass.id);

    const classesRes = await request(app.getHttpServer())
      .get('/api/tutor/classes')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    const found = classesRes.body.find(
      (c: { id: string }) => c.id === unsafeClass.id,
    );
    expect(found).toBeDefined();
    expect(found.meetingUrl).toBeNull();

    const ssrRes = await request(app.getHttpServer())
      .get('/tutor')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(ssrRes.text).toContain('Unsafe Meeting Link Probe');
    expect(ssrRes.text).not.toContain('javascript:alert(1)');
    expect(ssrRes.text).toContain('Meeting link unavailable');

    await prisma.tuitionClass.delete({ where: { id: unsafeClass.id } });
    createdClassIds.pop();
  });

  it('enforces strict anti-IDOR isolation between tutor1 and tutor2', async () => {
    // Query param spoofing ignored
    const spoofDash = await request(app.getHttpServer())
      .get('/api/tutor/dashboard?tutorProfileId=seed-tutor-profile-2')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(spoofDash.body.tutorProfile.id).toBe('seed-tutor-profile-1');

    const spoofClasses = await request(app.getHttpServer())
      .get('/api/tutor/classes?tutorProfileId=seed-tutor-profile-2')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(
      spoofClasses.body.some((c: { id: string }) => c.id === 'seed-class-3'),
    ).toBe(false);

    const spoofSchedules = await request(app.getHttpServer())
      .get('/api/tutor/schedules?tutorProfileId=seed-tutor-profile-2')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(
      spoofSchedules.body.some((s: { id: string }) => s.id === 'seed-sched-4'),
    ).toBe(false);

    const spoofNotes = await request(app.getHttpServer())
      .get('/api/tutor/session-notes?tutorProfileId=seed-tutor-profile-2')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(
      spoofNotes.body.some((n: { id: string }) => n.id === 'seed-note-4'),
    ).toBe(false);

    const foreignFilterNotes = await request(app.getHttpServer())
      .get('/api/tutor/session-notes?classId=seed-class-3')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(foreignFilterNotes.body).toEqual([]);

    // Foreign resource mutations/reads -> 403
    await request(app.getHttpServer())
      .get('/api/tutor/classes/seed-class-3/students')
      .set('Cookie', [tutor1Cookie])
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/tutor/session-notes')
      .set('Cookie', [tutor1Cookie])
      .send({
        tuitionClassId: 'seed-class-3',
        sessionDate: '2026-11-28',
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'IDOR probe',
        notes: 'Should be rejected with 403.',
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/tutor/session-notes/seed-note-4')
      .set('Cookie', [tutor1Cookie])
      .send({ notes: 'IDOR patch probe' })
      .expect(403);

    // tutor2 accessing tutor1 resources -> 403
    await request(app.getHttpServer())
      .get('/api/tutor/classes/seed-class-1/students')
      .set('Cookie', [tutor2Cookie])
      .expect(403);

    // Missing class / missing note -> 404
    await request(app.getHttpServer())
      .get('/api/tutor/classes/non-existent-class-id/students')
      .set('Cookie', [tutor1Cookie])
      .expect(404);
    await request(app.getHttpServer())
      .patch('/api/tutor/session-notes/non-existent-note-id')
      .set('Cookie', [tutor1Cookie])
      .send({ notes: 'Missing note' })
      .expect(404);
  });

  it('TUT-05: creates and updates session notes, validates DTOs, and persists AuditLog entries', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/tutor/session-notes')
      .set('Cookie', [tutor1Cookie])
      .send({
        tuitionClassId: 'seed-class-1',
        sessionDate: '2026-11-28T17:00',
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Madd rules and Surah Al-Mulk verses 1-10',
        homework: 'Practice Madd Muttasil 15 minutes daily',
        notes: 'Excellent fluency and tajweed application.',
      })
      .expect(201);

    expect(createRes.body.id).toBeTruthy();
    expect(createRes.body.tutorProfileId).toBe('seed-tutor-profile-1');
    expect(createRes.body.tuitionClassId).toBe('seed-class-1');
    createdNoteIds.push(createRes.body.id);

    const createAudit = await prisma.auditLog.findFirst({
      where: {
        action: 'CREATE_SESSION_NOTE',
        entityType: 'SessionNote',
        entityId: createRes.body.id,
      },
    });
    expect(createAudit).not.toBeNull();
    expect(createAudit?.actorEmail).toBe('tutor1@genz.test');

    const filteredRes = await request(app.getHttpServer())
      .get('/api/tutor/session-notes?classId=seed-class-1')
      .set('Cookie', [tutor1Cookie])
      .expect(200);
    expect(
      filteredRes.body.some((n: { id: string }) => n.id === createRes.body.id),
    ).toBe(true);

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/tutor/session-notes/${createRes.body.id}`)
      .set('Cookie', [tutor1Cookie])
      .send({
        attendanceStatus: AttendanceStatus.RESCHEDULED,
        homework: '',
        notes: 'Updated note after follow-up review.',
      })
      .expect(200);

    expect(patchRes.body.attendanceStatus).toBe(AttendanceStatus.RESCHEDULED);
    expect(patchRes.body.homework).toBeNull();
    expect(patchRes.body.notes).toBe('Updated note after follow-up review.');

    const updateAudit = await prisma.auditLog.findFirst({
      where: {
        action: 'UPDATE_SESSION_NOTE',
        entityType: 'SessionNote',
        entityId: createRes.body.id,
      },
    });
    expect(updateAudit).not.toBeNull();

    // DTO validation 400 checks
    await request(app.getHttpServer())
      .post('/api/tutor/session-notes')
      .set('Cookie', [tutor1Cookie])
      .send({
        tuitionClassId: 'seed-class-1',
        sessionDate: '2026-02-30',
        attendanceStatus: 'INVALID_STATUS',
        topicsCovered: 'X',
        notes: 'Y',
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/tutor/session-notes/${createRes.body.id}`)
      .set('Cookie', [tutor1Cookie])
      .send({
        tutorProfileId: 'seed-tutor-profile-2',
        notes: 'Tampering attempt',
      })
      .expect(400);
  });

  it('allows ADMIN read-only inspection across tutors and rejects ADMIN note creation/update with 403', async () => {
    const adminSsr = await request(app.getHttpServer())
      .get('/tutor')
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(adminSsr.text).toContain('Admin inspection mode is active');

    const adminDash = await request(app.getHttpServer())
      .get('/api/tutor/dashboard')
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(adminDash.body.tutorProfile).toBeNull();
    expect(adminDash.body.classes.length).toBeGreaterThanOrEqual(3);

    const adminFilteredClasses = await request(app.getHttpServer())
      .get('/api/tutor/classes?tutorProfileId=seed-tutor-profile-2')
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(
      adminFilteredClasses.body.every(
        (c: { tutorProfileId: string }) =>
          c.tutorProfileId === 'seed-tutor-profile-2',
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .get('/api/tutor/classes/seed-class-3/students')
      .set('Cookie', [adminCookie])
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/tutor/session-notes')
      .set('Cookie', [adminCookie])
      .send({
        tuitionClassId: 'seed-class-1',
        sessionDate: '2026-11-28',
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Admin write attempt',
        notes: 'Should be rejected with 403.',
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/tutor/session-notes/seed-note-1')
      .set('Cookie', [adminCookie])
      .send({ notes: 'Admin patch attempt' })
      .expect(403);
  });
});
