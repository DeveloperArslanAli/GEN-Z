import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  cleanupCreatedRecords,
  CleanupIds,
  createTestDb,
  disconnectTestDb,
  TestDbContext,
} from './helpers/db';
import { getEnvConfig } from './helpers/env';
import {
  api,
  createValidMp4Buffer,
  createValidPngBuffer,
  getBaseUrl,
  loginAs,
  loginAsAdmin,
} from './helpers/http';
import { ServerHandle, spawnServer } from './helpers/server';

describe('Tier 4 — Real-World End-to-End Application Workloads', () => {
  let db: TestDbContext;
  let baseUrl: string;
  let expectedWhatsappDigits: string;
  const cleanupIds: CleanupIds = {
    createdAfter: new Date(),
    mediaIds: [],
    scheduleIds: [],
    sessionNoteIds: [],
    classIds: [],
    studentIds: [],
    tutorProfileIds: [],
    userIds: [],
    projectIds: [],
    articleIds: [],
    islamicProgramIds: [],
    inquiryIds: [],
  };

  beforeAll(() => {
    baseUrl = getBaseUrl();
    db = createTestDb();
    expectedWhatsappDigits = getEnvConfig().whatsappBusinessNumber.replace(/\D/g, '');
    cleanupIds.createdAfter = new Date();
  });

  afterAll(async () => {
    await cleanupCreatedRecords(db.prisma, cleanupIds);
    await disconnectTestDb(db);
  });

  it('Workload 1: Prospective European parent discovers Islamic Teaching -> pre-filled Contact -> Inquiry persisted + wa.me -> Admin triages NEW -> CONTACTED -> ARCHIVED', async () => {
    const programsRes = await api(baseUrl)
      .get('/api/public/islamic-programs')
      .query({ region: 'EUROPE' })
      .expect(200);
    expect((programsRes.body as Array<{ region: string }>).length).toBeGreaterThanOrEqual(1);
    const euProgram = programsRes.body[0] as { title: string; region: string };

    const contactRes = await api(baseUrl)
      .get('/contact')
      .query({
        serviceLine: 'ISLAMIC_TEACHING',
        region: euProgram.region,
        referenceTitle: euProgram.title,
      })
      .expect(200);
    expect(contactRes.text).toContain('ISLAMIC_TEACHING');

    const submitRes = await api(baseUrl)
      .post('/api/public/inquiries')
      .send({
        fullName: 'Aisha Al-Mansoor',
        phone: '+447700900555',
        email: 'aisha.eu@example.org',
        country: 'United Kingdom',
        region: 'EUROPE',
        serviceLine: 'ISLAMIC_TEACHING',
        referenceTitle: euProgram.title,
        message: 'Requesting a free trial Tajweed class for our 9-year-old daughter in London.',
      })
      .expect(201);

    const inquiryId = submitRes.body.inquiry.id as string;
    cleanupIds.inquiryIds!.push(inquiryId);
    expect(submitRes.body.whatsappUrl).toMatch(
      new RegExp(`^https:\\/\\/wa\\.me\\/${expectedWhatsappDigits}\\?text=.+`),
    );
    expect(submitRes.body.channelResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ channel: 'whatsapp', status: 'READY' }),
        expect.objectContaining({ channel: 'email', status: 'SKIPPED' }),
      ]),
    );

    const admin = await loginAsAdmin(baseUrl);
    await api(baseUrl)
      .patch(`/api/admin/inquiries/${inquiryId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'CONTACTED' })
      .expect(200);

    const archived = await api(baseUrl)
      .patch(`/api/admin/inquiries/${inquiryId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'ARCHIVED' })
      .expect(200);
    expect(archived.body.status).toBe('ARCHIVED');

    const dbInquiry = await db.prisma.contactInquiry.findUnique({ where: { id: inquiryId } });
    expect(dbInquiry!.status).toBe('ARCHIVED');
  });

  it('Workload 2: Academic client inspects FYP -> Admin creates new FYP + uploads PNG & MP4 -> server restarts (dist/main.js) -> client browses & streams 206 Range video', async () => {
    const { e2eRestartPort } = getEnvConfig();
    const restartUploadDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'genz-workload2-uploads-'),
    );
    let handle: ServerHandle | null = null;

    try {
      handle = await spawnServer({
        port: e2eRestartPort,
        uploadDir: restartUploadDir,
      });

      const initialPub = await api(handle.baseUrl)
        .get('/api/public/projects')
        .query({ tier: 'FYP' })
        .expect(200);
      expect((initialPub.body as unknown[]).length).toBeGreaterThanOrEqual(2);

      const admin = await loginAsAdmin(handle.baseUrl);
      const createdProj = await api(handle.baseUrl)
        .post('/api/admin/projects')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug: `workload2-fyp-${Date.now()}`,
          title: 'Autonomous Solar Microgrid Controller FYP',
          tier: 'FYP',
          domain: 'Embedded & AI',
          techStack: ['Python', 'NestJS', 'PostgreSQL'],
          summary: 'End-to-end microgrid forecasting and inverter control FYP.',
          deliverables: 'Hardware simulator, dashboard, and walkthrough video.',
          isPublished: true,
        })
        .expect(201);
      const projectId = createdProj.body.id as string;
      cleanupIds.projectIds!.push(projectId);

      const pngBuf = createValidPngBuffer();
      const mp4Buf = createValidMp4Buffer();

      const pngRes = await api(handle.baseUrl)
        .post(`/api/admin/projects/${projectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', pngBuf, { filename: 'microgrid.png', contentType: 'image/png' })
        .expect(201);

      const mp4Res = await api(handle.baseUrl)
        .post(`/api/admin/projects/${projectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', mp4Buf, { filename: 'microgrid.mp4', contentType: 'video/mp4' })
        .expect(201);

      handle = await handle.restart();

      const afterPub = await api(handle.baseUrl)
        .get('/api/public/projects')
        .query({ tier: 'FYP', q: 'Microgrid' })
        .expect(200);
      expect(afterPub.body).toHaveLength(1);

      await api(handle.baseUrl).get(pngRes.body.publicUrl).expect(200);
      const rangeRes = await api(handle.baseUrl)
        .get(mp4Res.body.publicUrl)
        .set('Range', 'bytes=0-63')
        .expect(206);
      expect(rangeRes.headers['content-range']).toMatch(/^bytes 0-63\/\d+$/);

      const inqRes = await api(handle.baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Hamza Tariq',
          phone: '+923211234567',
          country: 'Pakistan',
          region: 'ASIA',
          serviceLine: 'ACADEMIC_HELP',
          referenceTitle: 'Autonomous Solar Microgrid Controller FYP',
          message: 'Interested in similar FYP engineering mentorship for our final year team.',
        })
        .expect(201);
      cleanupIds.inquiryIds!.push(inqRes.body.inquiry.id);
    } finally {
      if (handle) {
        await handle.stop();
      }
      fs.rmSync(restartUploadDir, { recursive: true, force: true });
    }
  });

  it('Workload 3: Researcher searches & filters published articles -> Admin publishes new article with external links -> visible in /research & API -> Admin unpublishes', async () => {
    const seedSearch = await api(baseUrl)
      .get('/api/public/research')
      .query({ q: 'Federated' })
      .expect(200);
    expect((seedSearch.body as unknown[]).length).toBeGreaterThanOrEqual(1);

    const admin = await loginAsAdmin(baseUrl);
    const title = `Workload 3 Zero-Knowledge Proofs in Healthcare ${Date.now()}`;
    const created = await api(baseUrl)
      .post('/api/admin/research')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        slug: `workload3-zkp-${Date.now()}`,
        title,
        category: 'Applied Cryptography',
        authors: 'Dr. M. Saeed, N. Farooq',
        abstract: 'Verifiable privacy-preserving clinical audit trails using zk-SNARKs.',
        publishedDate: '2026-11-20T00:00:00.000Z',
        externalLinks: [
          { label: 'IACR ePrint', url: 'https://eprint.iacr.org/2026/999' },
          { label: 'GitHub Artifacts', url: 'https://github.com/genz-example/zkp-health' },
        ],
        isPublished: true,
      })
      .expect(201);
    const articleId = created.body.id as string;
    cleanupIds.articleIds!.push(articleId);

    const apiFiltered = await api(baseUrl)
      .get('/api/public/research')
      .query({ category: 'Applied Cryptography', q: 'Zero-Knowledge' })
      .expect(200);
    expect(apiFiltered.body).toHaveLength(1);
    expect(apiFiltered.body[0].externalLinks).toHaveLength(2);

    const ssrRes = await api(baseUrl)
      .get('/research')
      .query({ category: 'Applied Cryptography' })
      .expect(200);
    expect(ssrRes.text).toContain(title);
    expect(ssrRes.text).toContain('https://eprint.iacr.org/2026/999');

    await api(baseUrl)
      .patch(`/api/admin/research/${articleId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isPublished: false })
      .expect(200);

    const afterUnpublish = await api(baseUrl)
      .get('/api/public/research')
      .query({ category: 'Applied Cryptography' })
      .expect(200);
    expect(afterUnpublish.body).toHaveLength(0);
  });

  it('Workload 4: Full Tuition Lifecycle — Admin creates Tutor + Student + Class + Schedule -> Tutor verifies scoped access & creates/edits SessionNote -> Admin verifies Monitoring, Analytics & AuditLog', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const email = `workload4-tutor-${Date.now()}@genz.test`;

    const tRes = await api(baseUrl)
      .post('/api/admin/tutors')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        email,
        password: 'Workload4@Password',
        fullName: 'Ustadha Maryam Workload',
        specialization: 'Quranic Studies & Arabic',
        bio: 'Dedicated international online instructor.',
        languages: ['English', 'Arabic'],
        timezone: 'Asia/Karachi',
      })
      .expect(201);
    const tutorProfileId = tRes.body.id as string;
    cleanupIds.tutorProfileIds!.push(tutorProfileId);
    cleanupIds.userIds!.push((tRes.body.userId || tRes.body.user?.id) as string);

    const sRes = await api(baseUrl)
      .post('/api/admin/students')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        fullName: 'Ibrahim Workload Student',
        country: 'Malaysia',
        region: 'ASIA',
        timezone: 'Asia/Kuala_Lumpur',
        programTrack: 'Arabic Fluency',
      })
      .expect(201);
    const studentId = sRes.body.id as string;
    cleanupIds.studentIds!.push(studentId);

    const cRes = await api(baseUrl)
      .post('/api/admin/classes')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Workload 4 Arabic Fluency',
        subject: 'Arabic',
        region: 'ASIA',
        tutorProfileId,
        meetingUrl: 'https://meet.google.com/workload4-arabic',
        studentIds: [studentId],
      })
      .expect(201);
    const classId = cRes.body.id as string;
    cleanupIds.classIds!.push(classId);

    await api(baseUrl)
      .post(`/api/admin/classes/${classId}/schedules`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        dayOfWeek: 2,
        startTimeUtc: '11:00',
        durationMinutes: 60,
        tutorTimezone: 'Asia/Karachi',
        studentTimezone: 'Asia/Kuala_Lumpur',
        isRecurring: true,
        effectiveFrom: '2026-11-01T00:00:00.000Z',
      })
      .expect(201);

    const tutor = await loginAs(email, 'Workload4@Password', baseUrl);
    const dash = await api(baseUrl)
      .get('/api/tutor/dashboard')
      .set('Authorization', `Bearer ${tutor.token}`)
      .expect(200);
    expect(dash.body.tutorProfile.id).toBe(tutorProfileId);
    expect(dash.body.classes).toHaveLength(1);
    expect(dash.body.upcomingSchedules).toHaveLength(1);

    const students = await api(baseUrl)
      .get(`/api/tutor/classes/${classId}/students`)
      .set('Authorization', `Bearer ${tutor.token}`)
      .expect(200);
    expect(students.body.map((s: { id: string }) => s.id)).toEqual([studentId]);

    const noteCreate = await api(baseUrl)
      .post('/api/tutor/session-notes')
      .set('Authorization', `Bearer ${tutor.token}`)
      .send({
        tuitionClassId: classId,
        sessionDate: new Date().toISOString(),
        attendanceStatus: 'RESCHEDULED',
        topicsCovered: 'Introductory diagnostic',
        homework: 'Review vocabulary sheet 1',
        notes: 'Moved by 30 minutes due to school exam.',
      })
      .expect(201);
    cleanupIds.sessionNoteIds!.push(noteCreate.body.id);

    await api(baseUrl)
      .patch(`/api/tutor/session-notes/${noteCreate.body.id}`)
      .set('Authorization', `Bearer ${tutor.token}`)
      .send({
        attendanceStatus: 'COMPLETED',
        notes: 'Makeup session completed cleanly.',
      })
      .expect(200);

    const monitoring = await api(baseUrl)
      .get('/api/admin/monitoring')
      .query({ tutorProfileId })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(monitoring.body.sessionNotes).toHaveLength(1);
    expect(monitoring.body.sessionNotes[0].attendanceStatus).toBe('COMPLETED');
    expect(monitoring.body.auditLogs.length).toBeGreaterThanOrEqual(2);

    const analytics = await api(baseUrl)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(typeof analytics.body.adherenceRatePct).toBe('number');
  });

  it('Workload 5: RBAC & Account Deactivation Lifecycle — Tutor fails Admin (403) & foreign class (403) -> Admin deactivates -> existing JWT rejected (401) -> Admin reactivates -> login restored', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const email = `workload5-rbac-${Date.now()}@genz.test`;

    const tRes = await api(baseUrl)
      .post('/api/admin/tutors')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        email,
        password: 'Workload5@Password',
        fullName: 'RBAC Lifecycle Tutor',
        specialization: 'Tajweed',
        bio: 'Lifecycle test tutor.',
        languages: ['English'],
        timezone: 'UTC',
      })
      .expect(201);
    const tutorProfileId = tRes.body.id as string;
    cleanupIds.tutorProfileIds!.push(tutorProfileId);
    cleanupIds.userIds!.push((tRes.body.userId || tRes.body.user?.id) as string);

    const tutorLogin = await loginAs(email, 'Workload5@Password', baseUrl);
    await api(baseUrl)
      .get('/api/admin/monitoring')
      .set('Authorization', `Bearer ${tutorLogin.token}`)
      .expect(403);
    await api(baseUrl)
      .get('/api/tutor/classes/seed-class-1/students')
      .set('Authorization', `Bearer ${tutorLogin.token}`)
      .expect(403);

    await api(baseUrl)
      .patch(`/api/admin/tutors/${tutorProfileId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: false })
      .expect(200);

    await api(baseUrl)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tutorLogin.token}`)
      .expect(401);

    await api(baseUrl)
      .post('/api/auth/login')
      .send({ email, password: 'Workload5@Password' })
      .expect(401);

    await api(baseUrl)
      .patch(`/api/admin/tutors/${tutorProfileId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: true })
      .expect(200);

    const restored = await loginAs(email, 'Workload5@Password', baseUrl);
    await api(baseUrl)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${restored.token}`)
      .expect(200);
  });

  it('Workload 6: Cross-Service Lead Triage & Analytics Rollup across RESEARCH, ACADEMIC_HELP, and ISLAMIC_TEACHING in EUROPE, ASIA, and GULF', async () => {
    const admin = await loginAsAdmin(baseUrl);

    const batch = [
      {
        fullName: 'Lead EU Research',
        phone: '+491701234567',
        country: 'Germany',
        region: 'EUROPE',
        serviceLine: 'RESEARCH',
        message: 'Cross-service inquiry 1 for EU research advisory.',
      },
      {
        fullName: 'Lead Asia FYP',
        phone: '+923001122334',
        country: 'Pakistan',
        region: 'ASIA',
        serviceLine: 'ACADEMIC_HELP',
        message: 'Cross-service inquiry 2 for Asia FYP mentorship.',
      },
      {
        fullName: 'Lead Gulf Islamic',
        phone: '+971501122334',
        country: 'UAE',
        region: 'GULF',
        serviceLine: 'ISLAMIC_TEACHING',
        message: 'Cross-service inquiry 3 for Gulf online Quran classes.',
      },
    ] as const;

    const createdIds: string[] = [];
    for (const item of batch) {
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send(item)
        .expect(201);
      createdIds.push(res.body.inquiry.id);
      cleanupIds.inquiryIds!.push(res.body.inquiry.id);
    }

    const euInq = await api(baseUrl)
      .get('/api/admin/inquiries')
      .query({ serviceLine: 'RESEARCH', region: 'EUROPE' })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect((euInq.body as Array<{ id: string }>).some((i) => i.id === createdIds[0])).toBe(true);

    const asiaInq = await api(baseUrl)
      .get('/api/admin/inquiries')
      .query({ serviceLine: 'ACADEMIC_HELP', region: 'ASIA' })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect((asiaInq.body as Array<{ id: string }>).some((i) => i.id === createdIds[1])).toBe(true);

    const gulfInq = await api(baseUrl)
      .get('/api/admin/inquiries')
      .query({ serviceLine: 'ISLAMIC_TEACHING', region: 'GULF' })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect((gulfInq.body as Array<{ id: string }>).some((i) => i.id === createdIds[2])).toBe(true);

    const analytics = await api(baseUrl)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    const analyticsJson = JSON.stringify(analytics.body);
    expect(analyticsJson).toContain('RESEARCH');
    expect(analyticsJson).toContain('ACADEMIC_HELP');
    expect(analyticsJson).toContain('ISLAMIC_TEACHING');
  });
});
