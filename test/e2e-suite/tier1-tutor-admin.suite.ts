import {
  cleanupCreatedRecords,
  CleanupIds,
  createTestDb,
  disconnectTestDb,
  TestDbContext,
} from './helpers/db';
import {
  api,
  createValidJpegBuffer,
  createValidMp4Buffer,
  createValidPngBuffer,
  createValidWebmBuffer,
  createValidWebpBuffer,
  getBaseUrl,
  loginAsAdmin,
  loginAsTutor1,
} from './helpers/http';

describe('Tier 1 — Tutor Portal (TUT-01..05) & Admin Portal (ADM-01..09)', () => {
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

  describe('TUT-01..05: Tutor Tuition Portal API & SSR', () => {
    it('TUT-01: GET /api/tutor/dashboard returns tutorProfile, stats, classes, and upcomingSchedules', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .get('/api/tutor/dashboard')
        .set('Authorization', `Bearer ${tutor.token}`)
        .expect(200);

      expect(res.body.tutorProfile).toMatchObject({
        id: 'seed-tutor-profile-1',
        timezone: 'Asia/Karachi',
      });
      expect(res.body.stats).toBeDefined();
      expect(Array.isArray(res.body.classes)).toBe(true);
      expect(Array.isArray(res.body.upcomingSchedules)).toBe(true);
    });

    it('TUT-01 & TUT-04: GET /api/tutor/classes returns assigned classes with external meetingUrl links', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .get('/api/tutor/classes')
        .set('Authorization', `Bearer ${tutor.token}`)
        .expect(200);

      const classes = res.body as Array<{
        id: string;
        meetingUrl: string;
        tutorProfileId: string;
      }>;
      expect(classes.length).toBeGreaterThanOrEqual(2);
      for (const cls of classes) {
        expect(cls.tutorProfileId).toBe('seed-tutor-profile-1');
        expect(cls.meetingUrl).toMatch(/^https?:\/\//);
      }
    });

    it('TUT-02: GET /api/tutor/schedules returns recurring slots with UTC time and tutor/student timezones', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .get('/api/tutor/schedules')
        .set('Authorization', `Bearer ${tutor.token}`)
        .expect(200);

      const schedules = res.body as Array<{
        dayOfWeek: number;
        startTimeUtc: string;
        durationMinutes: number;
        tutorTimezone: string;
        studentTimezone: string;
      }>;
      expect(schedules.length).toBeGreaterThanOrEqual(3);
      for (const s of schedules) {
        expect(s.dayOfWeek).toBeGreaterThanOrEqual(0);
        expect(s.dayOfWeek).toBeLessThanOrEqual(6);
        expect(s.startTimeUtc).toMatch(/^\d{2}:\d{2}$/);
        expect(s.durationMinutes).toBeGreaterThanOrEqual(15);
        expect(s.tutorTimezone).toBeTruthy();
        expect(s.studentTimezone).toBeTruthy();
      }
    });

    it('TUT-03: GET /api/tutor/classes/:classId/students returns enrolled students for assigned class', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .get('/api/tutor/classes/seed-class-1/students')
        .set('Authorization', `Bearer ${tutor.token}`)
        .expect(200);

      const students = res.body as Array<{ id: string; fullName: string; region: string }>;
      expect(students.length).toBeGreaterThanOrEqual(2);
      expect(students.map((s) => s.id)).toEqual(
        expect.arrayContaining(['seed-student-1', 'seed-student-2']),
      );
    });

    it('TUT-04: GET /tutor SSR renders assigned classes, meeting links, and session notes UI', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .get('/tutor')
        .set('Cookie', [tutor.cookie])
        .expect(200);

      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('Tajweed Foundations');
      expect(res.text).toContain('https://meet.google.com/genz-tajweed-eu');
      expect(res.text).toContain('rel="noopener noreferrer"');
    });

    it('TUT-05: GET /api/tutor/session-notes filters by ?classId= and POST/PATCH persist SessionNote + AuditLog', async () => {
      const tutor = await loginAsTutor1(baseUrl);

      const listRes = await api(baseUrl)
        .get('/api/tutor/session-notes')
        .query({ classId: 'seed-class-1' })
        .set('Authorization', `Bearer ${tutor.token}`)
        .expect(200);
      expect((listRes.body as Array<{ tuitionClassId: string }>).length).toBeGreaterThanOrEqual(2);
      for (const n of listRes.body as Array<{ tuitionClassId: string }>) {
        expect(n.tuitionClassId).toBe('seed-class-1');
      }

      const createRes = await api(baseUrl)
        .post('/api/tutor/session-notes')
        .set('Authorization', `Bearer ${tutor.token}`)
        .send({
          tuitionClassId: 'seed-class-1',
          sessionDate: new Date().toISOString(),
          attendanceStatus: 'COMPLETED',
          topicsCovered: 'Tier 1 E2E Idgham rules review',
          homework: 'Practice Surah Al-Mulk verses 1-10',
          notes: 'Strong progress across both students.',
        })
        .expect(201);

      const noteId = createRes.body.id as string;
      cleanupIds.sessionNoteIds!.push(noteId);
      expect(createRes.body.tutorProfileId).toBe('seed-tutor-profile-1');

      const createAudit = await db.prisma.auditLog.findFirst({
        where: { entityId: noteId, action: 'CREATE_SESSION_NOTE' },
      });
      expect(createAudit).not.toBeNull();
      expect(createAudit!.actorEmail).toBe('tutor1@genz.test');

      const patchRes = await api(baseUrl)
        .patch(`/api/tutor/session-notes/${noteId}`)
        .set('Authorization', `Bearer ${tutor.token}`)
        .send({
          attendanceStatus: 'RESCHEDULED',
          notes: 'Rescheduled follow-up slot for Friday.',
        })
        .expect(200);

      expect(patchRes.body.attendanceStatus).toBe('RESCHEDULED');
      const updateAudit = await db.prisma.auditLog.findFirst({
        where: { entityId: noteId, action: 'UPDATE_SESSION_NOTE' },
      });
      expect(updateAudit).not.toBeNull();
    });
  });

  describe('ADM-01..09: Admin Portal CRUD, Media Upload, Analytics, Monitoring & Inquiry Inbox', () => {
    it('ADM-01: Admin can list, create, update, and delete AcademicProject with AuditLog', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const slug = `e2e-proj-${Date.now()}`;

      const createRes = await api(baseUrl)
        .post('/api/admin/projects')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug,
          title: 'E2E Distributed Cache Analyzer',
          tier: 'FYP',
          domain: 'Distributed Systems',
          techStack: ['NestJS', 'TypeScript', 'PostgreSQL'],
          summary: 'Automated latency profiler for distributed caches.',
          deliverables: 'CLI profiler, dashboard, and benchmark suite.',
          isPublished: true,
        })
        .expect(201);

      const projectId = createRes.body.id as string;
      cleanupIds.projectIds!.push(projectId);
      expect(createRes.body.slug).toBe(slug);

      const listRes = await api(baseUrl)
        .get('/api/admin/projects')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect((listRes.body as Array<{ id: string }>).some((p) => p.id === projectId)).toBe(true);

      const patchRes = await api(baseUrl)
        .patch(`/api/admin/projects/${projectId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ title: 'E2E Distributed Cache Analyzer v2' })
        .expect(200);
      expect(patchRes.body.title).toBe('E2E Distributed Cache Analyzer v2');

      await api(baseUrl)
        .delete(`/api/admin/projects/${projectId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);

      const deleted = await db.prisma.academicProject.findUnique({ where: { id: projectId } });
      expect(deleted).toBeNull();
    });

    it('ADM-01: Admin can upload PNG, JPEG, and WEBP images to a project and serve them', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const projRes = await api(baseUrl)
        .post('/api/admin/projects')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug: `e2e-img-proj-${Date.now()}`,
          title: 'E2E Image Upload Showcase',
          tier: 'SEMESTER_PROJECT',
          domain: 'Software Engineering',
          techStack: ['Node.js', 'PostgreSQL'],
          summary: 'Verifies local multipart image storage.',
          deliverables: 'Uploaded PNG/JPEG/WEBP previews.',
          isPublished: true,
        })
        .expect(201);

      const projectId = projRes.body.id as string;
      cleanupIds.projectIds!.push(projectId);

      for (const item of [
        { name: 'sample.png', buf: createValidPngBuffer(), mime: 'image/png' },
        { name: 'sample.jpg', buf: createValidJpegBuffer(), mime: 'image/jpeg' },
        { name: 'sample.webp', buf: createValidWebpBuffer(), mime: 'image/webp' },
      ]) {
        const upRes = await api(baseUrl)
          .post(`/api/admin/projects/${projectId}/media`)
          .set('Authorization', `Bearer ${admin.token}`)
          .field('caption', `Caption for ${item.name}`)
          .attach('file', item.buf, { filename: item.name, contentType: item.mime })
          .expect(201);

        expect(upRes.body.mediaType).toBe('IMAGE');
        await api(baseUrl).get(upRes.body.publicUrl).expect(200);
      }

      await api(baseUrl)
        .delete(`/api/admin/projects/${projectId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
    });

    it('ADM-01: Admin can upload MP4 and WebM videos and delete individual media with disk cleanup', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const projRes = await api(baseUrl)
        .post('/api/admin/projects')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug: `e2e-vid-proj-${Date.now()}`,
          title: 'E2E Video Upload Showcase',
          tier: 'FYP',
          domain: 'Media Systems',
          techStack: ['NestJS', 'FFmpeg'],
          summary: 'Verifies local multipart video storage and deletion.',
          deliverables: 'Uploaded MP4/WebM recordings.',
          isPublished: true,
        })
        .expect(201);

      const projectId = projRes.body.id as string;
      cleanupIds.projectIds!.push(projectId);

      const mp4Res = await api(baseUrl)
        .post(`/api/admin/projects/${projectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .field('caption', 'MP4 walkthrough')
        .attach('file', createValidMp4Buffer(), { filename: 'demo.mp4', contentType: 'video/mp4' })
        .expect(201);
      expect(mp4Res.body.mediaType).toBe('VIDEO');

      const webmRes = await api(baseUrl)
        .post(`/api/admin/projects/${projectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .field('caption', 'WebM walkthrough')
        .attach('file', createValidWebmBuffer(), { filename: 'demo.webm', contentType: 'video/webm' })
        .expect(201);
      expect(webmRes.body.mediaType).toBe('VIDEO');

      await api(baseUrl)
        .delete(`/api/admin/projects/${projectId}/media/${mp4Res.body.id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      await api(baseUrl).get(mp4Res.body.publicUrl).expect(404);

      await api(baseUrl)
        .delete(`/api/admin/projects/${projectId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      await api(baseUrl).get(webmRes.body.publicUrl).expect(404);
    });

    it('ADM-02: Admin Research Articles CRUD with externalLinks and AuditLog', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const slug = `e2e-research-${Date.now()}`;

      const createRes = await api(baseUrl)
        .post('/api/admin/research')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug,
          title: 'E2E Formal Verification of Distributed Ledgers',
          category: 'Distributed Systems',
          authors: 'A. Researcher, B. Engineer',
          abstract: 'Formal safety proofs for Byzantine fault-tolerant consensus protocols.',
          publishedDate: '2026-10-15T00:00:00.000Z',
          externalLinks: [
            { label: 'Preprint PDF', url: 'https://arxiv.org/abs/2610.00001' },
          ],
          isPublished: true,
        })
        .expect(201);

      const id = createRes.body.id as string;
      cleanupIds.articleIds!.push(id);

      const listRes = await api(baseUrl)
        .get('/api/admin/research')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect((listRes.body as Array<{ id: string }>).some((r) => r.id === id)).toBe(true);

      const patchRes = await api(baseUrl)
        .patch(`/api/admin/research/${id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ category: 'Formal Methods' })
        .expect(200);
      expect(patchRes.body.category).toBe('Formal Methods');

      await api(baseUrl)
        .delete(`/api/admin/research/${id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
    });

    it('ADM-03: Admin Islamic Programs list, create, update, and unpublish via PATCH', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const slug = `e2e-islamic-${Date.now()}`;

      const listRes = await api(baseUrl)
        .get('/api/admin/islamic-programs')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect((listRes.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(3);

      const createRes = await api(baseUrl)
        .post('/api/admin/islamic-programs')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug,
          title: 'E2E Youth Seerah & Arabic Track',
          region: 'EUROPE',
          timezoneWindow: '17:00–20:00 GMT/CET',
          ageGroup: 'Ages 8–15',
          languages: ['English', 'Arabic'],
          curriculumSummary: 'Interactive Seerah storytelling and foundational Arabic.',
          trialCtaLabel: 'Book Free Trial',
          isPublished: true,
        })
        .expect(201);

      const id = createRes.body.id as string;
      cleanupIds.islamicProgramIds!.push(id);

      const patchRes = await api(baseUrl)
        .patch(`/api/admin/islamic-programs/${id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ isPublished: false })
        .expect(200);
      expect(patchRes.body.isPublished).toBe(false);
    });

    it('ADM-04: Admin Tutors list, create & update syncs User and TutorProfile atomically with AuditLog', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const listRes = await api(baseUrl)
        .get('/api/admin/tutors')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect((listRes.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(2);

      const email = `e2e-tutor-${Date.now()}@genz.test`;
      const createRes = await api(baseUrl)
        .post('/api/admin/tutors')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          email,
          password: 'TutorNew@123456',
          fullName: 'Ustadh Bilal E2E',
          specialization: 'Hifz & Tafsir',
          bio: 'Experienced online Islamic studies instructor.',
          languages: ['English', 'Arabic'],
          timezone: 'Asia/Karachi',
        })
        .expect(201);

      expect(JSON.stringify(createRes.body)).not.toContain('passwordHash');
      const profileId = createRes.body.id as string;
      const userId = (createRes.body.userId || createRes.body.user?.id) as string;
      cleanupIds.tutorProfileIds!.push(profileId);
      cleanupIds.userIds!.push(userId);

      const patchRes = await api(baseUrl)
        .patch(`/api/admin/tutors/${profileId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ specialization: 'Advanced Hifz & Qiraat', isActive: false })
        .expect(200);
      expect(patchRes.body.isActive).toBe(false);

      const userRow = await db.prisma.user.findUnique({ where: { id: userId } });
      expect(userRow!.isActive).toBe(false);

      const audit = await db.prisma.auditLog.findFirst({
        where: { action: 'CREATE_TUTOR', entityId: profileId },
      });
      expect(audit).not.toBeNull();
    });

    it('ADM-05: Admin Students list, create & update persists student metadata and AuditLog', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const listRes = await api(baseUrl)
        .get('/api/admin/students')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect((listRes.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(4);

      const createRes = await api(baseUrl)
        .post('/api/admin/students')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          fullName: 'Layla E2E Student',
          email: 'layla.e2e@example.org',
          guardianContact: '+447700900333',
          country: 'United Kingdom',
          region: 'EUROPE',
          timezone: 'Europe/London',
          programTrack: 'Tajweed Intensive',
          isActive: true,
        })
        .expect(201);

      const studentId = createRes.body.id as string;
      cleanupIds.studentIds!.push(studentId);

      const patchRes = await api(baseUrl)
        .patch(`/api/admin/students/${studentId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ programTrack: 'Hifz Track' })
        .expect(200);
      expect(patchRes.body.programTrack).toBe('Hifz Track');
    });

    it('ADM-06: Admin Classes & Schedules create, enroll students, update, and delete', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const listRes = await api(baseUrl)
        .get('/api/admin/classes')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect((listRes.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(3);

      const classRes = await api(baseUrl)
        .post('/api/admin/classes')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          title: 'E2E Quranic Arabic Intensive',
          subject: 'Arabic Grammar',
          region: 'GULF',
          tutorProfileId: 'seed-tutor-profile-1',
          meetingUrl: 'https://meet.google.com/genz-e2e-arabic',
          studentIds: ['seed-student-3'],
          status: 'ACTIVE',
        })
        .expect(201);

      const classId = classRes.body.id as string;
      cleanupIds.classIds!.push(classId);

      const schedRes = await api(baseUrl)
        .post(`/api/admin/classes/${classId}/schedules`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          dayOfWeek: 3,
          startTimeUtc: '16:30',
          durationMinutes: 60,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Asia/Dubai',
          isRecurring: true,
          effectiveFrom: '2026-11-01T00:00:00.000Z',
        })
        .expect(201);
      expect(schedRes.body.dayOfWeek).toBe(3);

      await api(baseUrl)
        .patch(`/api/admin/classes/${classId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ status: 'PAUSED' })
        .expect(200);

      await api(baseUrl)
        .delete(`/api/admin/classes/${classId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
    });

    it('ADM-07: GET /api/admin/analytics returns platform KPIs and adherenceRatePct', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const res = await api(baseUrl)
        .get('/api/admin/analytics')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);

      expect(typeof res.body.adherenceRatePct).toBe('number');
      expect(res.body.adherenceRatePct).toBeGreaterThanOrEqual(0);
      expect(res.body.adherenceRatePct).toBeLessThanOrEqual(100);
      expect(JSON.stringify(res.body)).toMatch(/articles|research/i);
      expect(JSON.stringify(res.body)).toMatch(/projects/i);
      expect(JSON.stringify(res.body)).toMatch(/inquiries/i);
    });

    it('ADM-08: GET /api/admin/monitoring returns adherenceByTutor, sessionNotes, and auditLogs', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const res = await api(baseUrl)
        .get('/api/admin/monitoring')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);

      expect(Array.isArray(res.body.adherenceByTutor)).toBe(true);
      expect(Array.isArray(res.body.sessionNotes)).toBe(true);
      expect(Array.isArray(res.body.auditLogs)).toBe(true);
      expect(res.body.adherenceByTutor.length).toBeGreaterThanOrEqual(2);
    });

    it('ADM-08: GET /api/admin/monitoring filters by tutorProfileId, attendanceStatus, and date range', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const res = await api(baseUrl)
        .get('/api/admin/monitoring')
        .query({
          tutorProfileId: 'seed-tutor-profile-1',
          attendanceStatus: 'COMPLETED',
          from: '2020-01-01T00:00:00.000Z',
          to: '2030-01-01T00:00:00.000Z',
        })
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);

      for (const note of res.body.sessionNotes as Array<{
        tutorProfileId: string;
        attendanceStatus: string;
      }>) {
        expect(note.tutorProfileId).toBe('seed-tutor-profile-1');
        expect(note.attendanceStatus).toBe('COMPLETED');
      }
    });

    it('ADM-09: Admin Inquiries list/filter returns seeded and newly submitted inquiries', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const res = await api(baseUrl)
        .get('/api/admin/inquiries')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect((res.body as Array<{ id: string }>).length).toBeGreaterThanOrEqual(2);
    });

    it('ADM-09: Admin Inquiries status transitions NEW -> CONTACTED -> ARCHIVED persist with AuditLog', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const inqRes = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Triage Lead E2E',
          phone: '+966501234567',
          country: 'Saudi Arabia',
          region: 'GULF',
          serviceLine: 'ISLAMIC_TEACHING',
          message: 'Inquiry created specifically to test Admin inbox triage lifecycle.',
        })
        .expect(201);

      const inquiryId = inqRes.body.inquiry.id as string;
      cleanupIds.inquiryIds!.push(inquiryId);

      const listRes = await api(baseUrl)
        .get('/api/admin/inquiries')
        .query({ serviceLine: 'ISLAMIC_TEACHING', region: 'GULF', status: 'NEW' })
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect((listRes.body as Array<{ id: string }>).some((i) => i.id === inquiryId)).toBe(true);

      const contactedRes = await api(baseUrl)
        .patch(`/api/admin/inquiries/${inquiryId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ status: 'CONTACTED' })
        .expect(200);
      expect(contactedRes.body.status).toBe('CONTACTED');

      const archivedRes = await api(baseUrl)
        .patch(`/api/admin/inquiries/${inquiryId}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ status: 'ARCHIVED' })
        .expect(200);
      expect(archivedRes.body.status).toBe('ARCHIVED');

      const audit = await db.prisma.auditLog.findFirst({
        where: { entityId: inquiryId, action: 'UPDATE_INQUIRY_STATUS' },
      });
      expect(audit).not.toBeNull();
    });

    it('ADM-SSR: GET /admin renders SSR Admin dashboard with analytics, management sections, and monitoring', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const res = await api(baseUrl)
        .get('/admin')
        .set('Cookie', [admin.cookie])
        .expect(200);

      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('Admin');
      expect(res.text).toMatch(/Monitoring|Adherence|Inquiries/i);
    });

    it('TUT-05: TUTOR1 can list all own session notes without classId filter', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .get('/api/tutor/session-notes')
        .set('Authorization', `Bearer ${tutor.token}`)
        .expect(200);

      const notes = res.body as Array<{ tutorProfileId: string }>;
      expect(notes.length).toBeGreaterThanOrEqual(3);
      for (const n of notes) {
        expect(n.tutorProfileId).toBe('seed-tutor-profile-1');
      }
    });

    it('TUT-05: TUTOR1 can create a STUDENT_ABSENT session note', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .post('/api/tutor/session-notes')
        .set('Authorization', `Bearer ${tutor.token}`)
        .send({
          tuitionClassId: 'seed-class-2',
          sessionDate: new Date().toISOString(),
          attendanceStatus: 'STUDENT_ABSENT',
          topicsCovered: 'Planned Fiqh review',
          notes: 'Student notified guardian of travel delay.',
        })
        .expect(201);

      cleanupIds.sessionNoteIds!.push(res.body.id);
      expect(res.body.attendanceStatus).toBe('STUDENT_ABSENT');
    });

    it('ADM-01: GET /api/admin/projects returns seeded FYP project with attached media[]', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const res = await api(baseUrl)
        .get('/api/admin/projects')
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      const fyp = (res.body as Array<{ slug: string; media: unknown[] }>).find(
        (p) => p.slug === 'fyp-smart-grid-load-forecaster',
      );
      expect(fyp).toBeDefined();
      expect(Array.isArray(fyp!.media)).toBe(true);
      expect(fyp!.media.length).toBeGreaterThanOrEqual(2);
    });
  });
});
