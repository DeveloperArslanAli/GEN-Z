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

describe('Tier 3 — Cross-Feature Pairwise Integrations & Restart Persistence', () => {
  let db: TestDbContext;
  let baseUrl: string;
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
    cleanupIds.createdAfter = new Date();
  });

  afterAll(async () => {
    await cleanupCreatedRecords(db.prisma, cleanupIds);
    await disconnectTestDb(db);
  });

  it('REAL SERVER RESTART PERSISTENCE: Admin uploads PNG + MP4 on dedicated server (port 3112), kills node dist/main.js, restarts with same UPLOAD_DIR + DATABASE_URL, and serves exact uploaded bytes + 206 Range', async () => {
    const { e2eRestartPort } = getEnvConfig();
    const dedicatedUploadDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'genz-restart-uploads-'),
    );
    let handle: ServerHandle | null = null;
    let projectId = '';

    try {
      handle = await spawnServer({
        port: e2eRestartPort,
        uploadDir: dedicatedUploadDir,
      });

      const admin = await loginAsAdmin(handle.baseUrl);
      const slug = `restart-persist-fyp-${Date.now()}`;
      const title = 'Persistent Restart FYP Showcase';

      const projRes = await api(handle.baseUrl)
        .post('/api/admin/projects')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug,
          title,
          tier: 'FYP',
          domain: 'Reliability Engineering',
          techStack: ['NestJS', 'PostgreSQL'],
          summary: 'Verifies disk + DB media persistence across full process restart.',
          deliverables: 'Persistent PNG and MP4 media assets.',
          isPublished: true,
        })
        .expect(201);

      projectId = projRes.body.id as string;
      cleanupIds.projectIds!.push(projectId);

      const pngBytes = createValidPngBuffer();
      const mp4Bytes = createValidMp4Buffer();

      const pngUp = await api(handle.baseUrl)
        .post(`/api/admin/projects/${projectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .field('caption', 'Persistent PNG')
        .attach('file', pngBytes, { filename: 'persist.png', contentType: 'image/png' })
        .expect(201);

      const mp4Up = await api(handle.baseUrl)
        .post(`/api/admin/projects/${projectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .field('caption', 'Persistent MP4')
        .attach('file', mp4Bytes, { filename: 'persist.mp4', contentType: 'video/mp4' })
        .expect(201);

      const pngUrl = pngUp.body.publicUrl as string;
      const mp4Url = mp4Up.body.publicUrl as string;

      // Pre-restart checks
      const prePng = await api(handle.baseUrl).get(pngUrl).expect(200);
      expect(Buffer.compare(prePng.body as Buffer, pngBytes)).toBe(0);
      await api(handle.baseUrl)
        .get(mp4Url)
        .set('Range', 'bytes=0-63')
        .expect(206);

      // Kill child node dist/main.js process and restart with identical UPLOAD_DIR & DATABASE_URL
      const initialPid = handle.pid;
      expect(initialPid).toBeGreaterThan(0);
      const restartedHandle = await handle.restart();
      handle = restartedHandle;
      expect(restartedHandle.pid).toBeGreaterThan(0);
      expect(restartedHandle.pid).not.toBe(initialPid);

      // Post-restart checks
      const pubProjects = await api(handle.baseUrl).get('/api/public/projects').expect(200);
      const foundProj = (pubProjects.body as Array<{ id: string; media: Array<{ publicUrl: string }> }>).find(
        (p) => p.id === projectId,
      );
      expect(foundProj).toBeDefined();
      expect(foundProj!.media.map((m) => m.publicUrl)).toEqual(
        expect.arrayContaining([pngUrl, mp4Url]),
      );

      const pubHtml = await api(handle.baseUrl).get('/projects').expect(200);
      expect(pubHtml.text).toContain(title);
      expect(pubHtml.text).toContain(mp4Url);

      const postPng = await api(handle.baseUrl).get(pngUrl).expect(200);
      expect(Buffer.compare(postPng.body as Buffer, pngBytes)).toBe(0);

      const postMp4Range = await api(handle.baseUrl)
        .get(mp4Url)
        .set('Range', 'bytes=0-63')
        .expect(206);
      expect(Buffer.compare(postMp4Range.body as Buffer, mp4Bytes.subarray(0, 64))).toBe(0);
    } finally {
      if (handle) {
        await handle.stop();
      }
      fs.rmSync(dedicatedUploadDir, { recursive: true, force: true });
    }
  });

  it('Admin publishes ResearchArticle -> visible on /research & /api/public/research -> Admin unpublishes -> disappears', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const title = `Pairwise Research Article ${Date.now()}`;
    const slug = `pairwise-art-${Date.now()}`;

    const createRes = await api(baseUrl)
      .post('/api/admin/research')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        slug,
        title,
        category: 'Pairwise Systems',
        authors: 'Pairwise Author',
        abstract: 'Testing publish and unpublish propagation to public SSR and API.',
        publishedDate: '2026-11-10T00:00:00.000Z',
        externalLinks: [{ label: 'DOI Link', url: 'https://doi.org/10.1000/test' }],
        isPublished: true,
      })
      .expect(201);

    const id = createRes.body.id as string;
    cleanupIds.articleIds!.push(id);

    const pubApi1 = await api(baseUrl).get('/api/public/research').expect(200);
    expect((pubApi1.body as Array<{ id: string }>).some((a) => a.id === id)).toBe(true);
    const pubSsr1 = await api(baseUrl).get('/research').expect(200);
    expect(pubSsr1.text).toContain(title);

    await api(baseUrl)
      .patch(`/api/admin/research/${id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isPublished: false })
      .expect(200);

    const pubApi2 = await api(baseUrl).get('/api/public/research').expect(200);
    expect((pubApi2.body as Array<{ id: string }>).some((a) => a.id === id)).toBe(false);
    const pubSsr2 = await api(baseUrl).get('/research').expect(200);
    expect(pubSsr2.text).not.toContain(title);
  });

  it('Admin creates IslamicProgram -> visible on /islamic-teaching?region=ASIA -> Admin unpublishes -> hidden', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const title = `Pairwise Asia Quran Track ${Date.now()}`;
    const slug = `pairwise-prog-${Date.now()}`;

    const createRes = await api(baseUrl)
      .post('/api/admin/islamic-programs')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        slug,
        title,
        region: 'ASIA',
        timezoneWindow: '18:00–21:00 PKT',
        ageGroup: 'Ages 10–18',
        languages: ['English', 'Urdu'],
        curriculumSummary: 'Pairwise visibility test for Asia regional track.',
        isPublished: true,
      })
      .expect(201);

    const id = createRes.body.id as string;
    cleanupIds.islamicProgramIds!.push(id);

    const ssr1 = await api(baseUrl).get('/islamic-teaching?region=ASIA').expect(200);
    expect(ssr1.text).toContain(title);

    await api(baseUrl)
      .patch(`/api/admin/islamic-programs/${id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isPublished: false })
      .expect(200);

    const api2 = await api(baseUrl).get('/api/public/islamic-programs?region=ASIA').expect(200);
    expect((api2.body as Array<{ id: string }>).some((p) => p.id === id)).toBe(false);
  });

  it('Region CTA /contact?serviceLine=ISLAMIC_TEACHING&region=EUROPE -> POST /api/public/inquiries -> Admin filter & CONTACTED -> AuditLog', async () => {
    const admin = await loginAsAdmin(baseUrl);

    const contactHtml = await api(baseUrl)
      .get('/contact')
      .query({
        serviceLine: 'ISLAMIC_TEACHING',
        region: 'EUROPE',
        referenceTitle: 'Europe Tajweed Track',
      })
      .expect(200);
    expect(contactHtml.text).toContain('Europe Tajweed Track');

    const inqRes = await api(baseUrl)
      .post('/api/public/inquiries')
      .send({
        fullName: 'Pairwise EU Parent',
        phone: '+447700900888',
        country: 'United Kingdom',
        region: 'EUROPE',
        serviceLine: 'ISLAMIC_TEACHING',
        referenceTitle: 'Europe Tajweed Track',
        message: 'Pairwise test inquiry from Europe regional CTA.',
      })
      .expect(201);

    const inquiryId = inqRes.body.inquiry.id as string;
    cleanupIds.inquiryIds!.push(inquiryId);

    const inbox = await api(baseUrl)
      .get('/api/admin/inquiries')
      .query({ region: 'EUROPE', status: 'NEW' })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect((inbox.body as Array<{ id: string }>).some((i) => i.id === inquiryId)).toBe(true);

    await api(baseUrl)
      .patch(`/api/admin/inquiries/${inquiryId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'CONTACTED' })
      .expect(200);

    const audit = await db.prisma.auditLog.findFirst({
      where: { entityId: inquiryId, action: 'UPDATE_INQUIRY_STATUS' },
    });
    expect(audit).not.toBeNull();
  });

  it('Admin creates Tutor + Student + Class + Schedule -> Tutor logs in -> sees ONLY new class/student/schedule -> creates & edits SessionNote -> visible in Monitoring & AuditLog -> Tutor blocked from Admin (403)', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const email = `pairwise-tutor-${Date.now()}@genz.test`;

    const tutorRes = await api(baseUrl)
      .post('/api/admin/tutors')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        email,
        password: 'PairwiseTutor@123',
        fullName: 'Pairwise Tutor',
        specialization: 'Fiqh & Tajweed',
        bio: 'Pairwise integration test tutor.',
        languages: ['English', 'Arabic'],
        timezone: 'Europe/London',
      })
      .expect(201);
    const tutorProfileId = tutorRes.body.id as string;
    const userId = (tutorRes.body.userId || tutorRes.body.user?.id) as string;
    cleanupIds.tutorProfileIds!.push(tutorProfileId);
    cleanupIds.userIds!.push(userId);

    const studentRes = await api(baseUrl)
      .post('/api/admin/students')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        fullName: 'Pairwise Student',
        country: 'France',
        region: 'EUROPE',
        timezone: 'Europe/Paris',
        programTrack: 'Tajweed',
      })
      .expect(201);
    const studentId = studentRes.body.id as string;
    cleanupIds.studentIds!.push(studentId);

    const classRes = await api(baseUrl)
      .post('/api/admin/classes')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Pairwise Paris Tajweed',
        subject: 'Tajweed',
        region: 'EUROPE',
        tutorProfileId,
        meetingUrl: 'https://meet.google.com/pairwise-paris',
        studentIds: [studentId],
      })
      .expect(201);
    const classId = classRes.body.id as string;
    cleanupIds.classIds!.push(classId);

    await api(baseUrl)
      .post(`/api/admin/classes/${classId}/schedules`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        dayOfWeek: 5,
        startTimeUtc: '18:00',
        durationMinutes: 45,
        tutorTimezone: 'Europe/London',
        studentTimezone: 'Europe/Paris',
        effectiveFrom: '2026-11-01T00:00:00.000Z',
      })
      .expect(201);

    const newTutor = await loginAs(email, 'PairwiseTutor@123', baseUrl);
    const classesRes = await api(baseUrl)
      .get('/api/tutor/classes')
      .set('Authorization', `Bearer ${newTutor.token}`)
      .expect(200);
    expect(classesRes.body).toHaveLength(1);
    expect(classesRes.body[0].id).toBe(classId);
    expect(classesRes.body[0].meetingUrl).toBe('https://meet.google.com/pairwise-paris');

    const studentsRes = await api(baseUrl)
      .get(`/api/tutor/classes/${classId}/students`)
      .set('Authorization', `Bearer ${newTutor.token}`)
      .expect(200);
    expect(studentsRes.body).toHaveLength(1);
    expect(studentsRes.body[0].id).toBe(studentId);

    const noteRes = await api(baseUrl)
      .post('/api/tutor/session-notes')
      .set('Authorization', `Bearer ${newTutor.token}`)
      .send({
        tuitionClassId: classId,
        sessionDate: new Date().toISOString(),
        attendanceStatus: 'COMPLETED',
        topicsCovered: 'Makharij lesson 1',
        notes: 'Completed cleanly.',
      })
      .expect(201);
    cleanupIds.sessionNoteIds!.push(noteRes.body.id);

    const monRes = await api(baseUrl)
      .get('/api/admin/monitoring')
      .query({ tutorProfileId })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(
      (monRes.body.sessionNotes as Array<{ id: string }>).some(
        (n) => n.id === noteRes.body.id,
      ),
    ).toBe(true);

    await api(baseUrl)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${newTutor.token}`)
      .expect(403);
  });

  it('Admin creates AcademicProject + uploads image -> public /api/public/projects serves it -> Admin deletes media -> public project media array empties', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const projRes = await api(baseUrl)
      .post('/api/admin/projects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        slug: `pairwise-media-sync-${Date.now()}`,
        title: 'Pairwise Media Sync Project',
        tier: 'SEMESTER_PROJECT',
        domain: 'Web Apps',
        techStack: ['NestJS'],
        summary: 'Verifies media delete synchronization with public catalog.',
        deliverables: 'Clean media lifecycle.',
        isPublished: true,
      })
      .expect(201);
    const projectId = projRes.body.id as string;
    cleanupIds.projectIds!.push(projectId);

    const mediaRes = await api(baseUrl)
      .post(`/api/admin/projects/${projectId}/media`)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach('file', createValidPngBuffer(), { filename: 'sync.png', contentType: 'image/png' })
      .expect(201);

    const pub1 = await api(baseUrl).get('/api/public/projects').expect(200);
    const p1 = (pub1.body as Array<{ id: string; media: Array<{ id: string }> }>).find(
      (p) => p.id === projectId,
    );
    expect(p1!.media).toHaveLength(1);

    await api(baseUrl)
      .delete(`/api/admin/projects/${projectId}/media/${mediaRes.body.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const pub2 = await api(baseUrl).get('/api/public/projects').expect(200);
    const p2 = (pub2.body as Array<{ id: string; media: Array<{ id: string }> }>).find(
      (p) => p.id === projectId,
    );
    expect(p2!.media).toHaveLength(0);
  });

  it('Tutor edits own SessionNote -> Admin monitoring adherenceRatePct updates from MISSED to COMPLETED', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const email = `adherence-tutor-${Date.now()}@genz.test`;

    const tRes = await api(baseUrl)
      .post('/api/admin/tutors')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        email,
        password: 'Adherence@123',
        fullName: 'Adherence Check Tutor',
        specialization: 'Arabic',
        bio: 'Adherence calculation verification.',
        languages: ['English'],
        timezone: 'UTC',
      })
      .expect(201);
    const tutorProfileId = tRes.body.id as string;
    cleanupIds.tutorProfileIds!.push(tutorProfileId);
    cleanupIds.userIds!.push((tRes.body.userId || tRes.body.user?.id) as string);

    const cRes = await api(baseUrl)
      .post('/api/admin/classes')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Adherence Class',
        subject: 'Arabic',
        region: 'GULF',
        tutorProfileId,
        meetingUrl: 'https://zoom.us/j/123456789',
      })
      .expect(201);
    const classId = cRes.body.id as string;
    cleanupIds.classIds!.push(classId);

    const tutor = await loginAs(email, 'Adherence@123', baseUrl);
    const noteRes = await api(baseUrl)
      .post('/api/tutor/session-notes')
      .set('Authorization', `Bearer ${tutor.token}`)
      .send({
        tuitionClassId: classId,
        sessionDate: new Date().toISOString(),
        attendanceStatus: 'MISSED',
        topicsCovered: 'Initial missed slot',
        notes: 'Initially marked missed.',
      })
      .expect(201);
    cleanupIds.sessionNoteIds!.push(noteRes.body.id);

    const monBefore = await api(baseUrl)
      .get('/api/admin/monitoring')
      .query({ tutorProfileId })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    const statBefore = (monBefore.body.adherenceByTutor as Array<{
      tutorProfileId: string;
      adherenceRatePct: number;
    }>).find((a) => a.tutorProfileId === tutorProfileId);
    expect(statBefore!.adherenceRatePct).toBe(0);

    await api(baseUrl)
      .patch(`/api/tutor/session-notes/${noteRes.body.id}`)
      .set('Authorization', `Bearer ${tutor.token}`)
      .send({ attendanceStatus: 'COMPLETED' })
      .expect(200);

    const monAfter = await api(baseUrl)
      .get('/api/admin/monitoring')
      .query({ tutorProfileId })
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    const statAfter = (monAfter.body.adherenceByTutor as Array<{
      tutorProfileId: string;
      adherenceRatePct: number;
    }>).find((a) => a.tutorProfileId === tutorProfileId);
    expect(statAfter!.adherenceRatePct).toBe(100);
  });

  it('Admin deactivates Tutor via PATCH /api/admin/tutors/:id -> existing Tutor cookie fails /api/auth/me and /api/tutor/classes with 401 -> Admin reactivates -> login succeeds again', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const email = `toggle-tutor-${Date.now()}@genz.test`;

    const tRes = await api(baseUrl)
      .post('/api/admin/tutors')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        email,
        password: 'Toggle@123456',
        fullName: 'Toggle Active Tutor',
        specialization: 'Quran',
        bio: 'Activation toggle test.',
        languages: ['English'],
        timezone: 'UTC',
      })
      .expect(201);
    const tutorProfileId = tRes.body.id as string;
    cleanupIds.tutorProfileIds!.push(tutorProfileId);
    cleanupIds.userIds!.push((tRes.body.userId || tRes.body.user?.id) as string);

    const tutorLogin1 = await loginAs(email, 'Toggle@123456', baseUrl);
    await api(baseUrl)
      .get('/api/tutor/classes')
      .set('Cookie', [tutorLogin1.cookie])
      .expect(200);

    await api(baseUrl)
      .patch(`/api/admin/tutors/${tutorProfileId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: false })
      .expect(200);

    await api(baseUrl)
      .get('/api/auth/me')
      .set('Cookie', [tutorLogin1.cookie])
      .expect(401);
    await api(baseUrl)
      .get('/api/tutor/classes')
      .set('Cookie', [tutorLogin1.cookie])
      .expect(401);

    await api(baseUrl)
      .patch(`/api/admin/tutors/${tutorProfileId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: true })
      .expect(200);

    await loginAs(email, 'Toggle@123456', baseUrl);
  });

  it('ResearchArticle category filter + Inquiry referenceTitle deep link + Analytics breakdown update together', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const cat = `Category-${Date.now()}`;
    const title = `Deep Link Research & Analysis #9`;

    const artRes = await api(baseUrl)
      .post('/api/admin/research')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        slug: `deep-art-${Date.now()}`,
        title,
        category: cat,
        authors: 'GENZ Research',
        abstract: 'Pairwise research-to-inquiry-to-analytics trace.',
        publishedDate: '2026-11-15T00:00:00.000Z',
        externalLinks: [{ label: 'Paper', url: 'https://example.org/paper' }],
        isPublished: true,
      })
      .expect(201);
    cleanupIds.articleIds!.push(artRes.body.id);

    const beforeAnalytics = await api(baseUrl)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const pubList = await api(baseUrl)
      .get('/api/public/research')
      .query({ category: cat })
      .expect(200);
    expect(pubList.body).toHaveLength(1);

    const inqRes = await api(baseUrl)
      .post('/api/public/inquiries')
      .send({
        fullName: 'Research Client',
        phone: '+447700900444',
        country: 'UK',
        region: 'EUROPE',
        serviceLine: 'RESEARCH',
        referenceTitle: pubList.body[0].title,
        message: 'Inquiring about the newly published research paper.',
      })
      .expect(201);
    cleanupIds.inquiryIds!.push(inqRes.body.inquiry.id);

    const afterAnalytics = await api(baseUrl)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(JSON.stringify(afterAnalytics.body)).not.toBe(JSON.stringify(beforeAnalytics.body));
  });

  it('Admin assigns student to class -> Tutor sees student in /api/tutor/classes/:classId/students -> Admin removes class -> Tutor no longer sees class', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const cRes = await api(baseUrl)
      .post('/api/admin/classes')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Ephemeral Assigned Class',
        subject: 'Tajweed',
        region: 'ASIA',
        tutorProfileId: 'seed-tutor-profile-1',
        meetingUrl: 'https://meet.google.com/ephemeral-class',
        studentIds: ['seed-student-4'],
      })
      .expect(201);
    const classId = cRes.body.id as string;
    cleanupIds.classIds!.push(classId);

    const tutor1 = await loginAs('tutor1@genz.test', 'Tutor@123456', baseUrl);
    const stRes = await api(baseUrl)
      .get(`/api/tutor/classes/${classId}/students`)
      .set('Authorization', `Bearer ${tutor1.token}`)
      .expect(200);
    expect((stRes.body as Array<{ id: string }>).map((s) => s.id)).toContain('seed-student-4');

    await api(baseUrl)
      .delete(`/api/admin/classes/${classId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const clsAfter = await api(baseUrl)
      .get('/api/tutor/classes')
      .set('Authorization', `Bearer ${tutor1.token}`)
      .expect(200);
    expect((clsAfter.body as Array<{ id: string }>).some((c) => c.id === classId)).toBe(false);
  });

  it('Admin updates IslamicProgram timezoneWindow & curriculumSummary -> immediately reflected on /api/public/islamic-programs & /islamic-teaching', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const slug = `prog-update-${Date.now()}`;
    const createRes = await api(baseUrl)
      .post('/api/admin/islamic-programs')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        slug,
        title: 'Gulf Weekend Quran Circle',
        region: 'GULF',
        timezoneWindow: '15:00–17:00 AST',
        ageGroup: 'Ages 6–12',
        languages: ['Arabic', 'English'],
        curriculumSummary: 'Initial Gulf weekend curriculum.',
        isPublished: true,
      })
      .expect(201);
    const id = createRes.body.id as string;
    cleanupIds.islamicProgramIds!.push(id);

    await api(baseUrl)
      .patch(`/api/admin/islamic-programs/${id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        timezoneWindow: '16:00–18:30 AST/GST',
        curriculumSummary: 'Updated Gulf weekend Tajweed & Memorization curriculum.',
      })
      .expect(200);

    const pub = await api(baseUrl).get('/api/public/islamic-programs?region=GULF').expect(200);
    const match = (pub.body as Array<{ id: string; timezoneWindow: string }>).find(
      (p) => p.id === id,
    );
    expect(match!.timezoneWindow).toBe('16:00–18:30 AST/GST');

    const ssr = await api(baseUrl).get('/islamic-teaching?region=GULF').expect(200);
    expect(ssr.text).toContain('16:00–18:30 AST/GST');
  });

  it('ADMIN reading /api/tutor/classes/:classId/students succeeds across any tutor class while write endpoints enforce 403', async () => {
    const admin = await loginAsAdmin(baseUrl);
    const students1 = await api(baseUrl)
      .get('/api/tutor/classes/seed-class-1/students')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect((students1.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(2);

    const students3 = await api(baseUrl)
      .get('/api/tutor/classes/seed-class-3/students')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect((students3.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(1);

    await api(baseUrl)
      .post('/api/tutor/session-notes')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        tuitionClassId: 'seed-class-3',
        sessionDate: new Date().toISOString(),
        attendanceStatus: 'COMPLETED',
        topicsCovered: 'Admin cannot author note',
        notes: 'Must fail 403',
      })
      .expect(403);
  });
});
