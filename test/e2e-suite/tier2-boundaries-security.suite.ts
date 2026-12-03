import * as bcrypt from 'bcryptjs';
import {
  cleanupCreatedRecords,
  CleanupIds,
  createTestDb,
  disconnectTestDb,
  TestDbContext,
} from './helpers/db';
import {
  api,
  createFakePngBuffer,
  createSvgPayloadBuffer,
  createValidPngBuffer,
  getBaseUrl,
  loginAsAdmin,
  loginAsTutor1,
} from './helpers/http';

describe('Tier 2 — Boundaries, Validation, Security & Anti-IDOR Enforcement', () => {
  let db: TestDbContext;
  let baseUrl: string;
  let tempProjectId: string;
  const cleanupIds: CleanupIds = {
    createdAfter: new Date(),
    mediaIds: [],
    scheduleIds: [],
    projectIds: [],
    articleIds: [],
    islamicProgramIds: [],
    userIds: [],
    tutorProfileIds: [],
    classIds: [],
    inquiryIds: [],
  };

  beforeAll(async () => {
    baseUrl = getBaseUrl();
    db = createTestDb();
    cleanupIds.createdAfter = new Date();

    const admin = await loginAsAdmin(baseUrl);
    const projRes = await api(baseUrl)
      .post('/api/admin/projects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        slug: `e2e-tier2-proj-${Date.now()}`,
        title: 'Tier 2 Media Security Target Project',
        tier: 'FYP',
        domain: 'Security',
        techStack: ['NestJS'],
        summary: 'Target project for negative upload boundary tests.',
        deliverables: 'Negative test target.',
        isPublished: false,
      })
      .expect(201);
    tempProjectId = projRes.body.id as string;
    cleanupIds.projectIds!.push(tempProjectId);
  });

  afterAll(async () => {
    await cleanupCreatedRecords(db.prisma, cleanupIds);
    await disconnectTestDb(db);
  });

  describe('INF-03: Upload Security, File Size, Magic Bytes & Range Boundaries', () => {
    it('Rejects POST /api/admin/projects/:id/media with no file attached with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .field('caption', 'Missing file payload')
        .expect(400);
    });

    it('Rejects .svg (image/svg+xml) upload with 400 to prevent stored XSS', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', createSvgPayloadBuffer(), {
          filename: 'xss.svg',
          contentType: 'image/svg+xml',
        })
        .expect(400);
    });

    it('Rejects .html upload with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', Buffer.from('<html><script>alert(1)</script></html>'), {
          filename: 'payload.html',
          contentType: 'text/html',
        })
        .expect(400);
    });

    it('Rejects .js script upload with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', Buffer.from('console.log("pwn")'), {
          filename: 'exploit.js',
          contentType: 'application/javascript',
        })
        .expect(400);
    });

    it('Rejects fake .png containing plaintext ASCII magic bytes with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', createFakePngBuffer(), {
          filename: 'fake.png',
          contentType: 'image/png',
        })
        .expect(400);
    });

    it('Rejects fake .mp4 containing plaintext ASCII magic bytes with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', Buffer.from('NOT_A_REAL_MP4_FTYP_HEADER'), {
          filename: 'fake.mp4',
          contentType: 'video/mp4',
        })
        .expect(400);
    });

    it('Rejects empty 0-byte .png upload with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', Buffer.alloc(0), {
          filename: 'empty.png',
          contentType: 'image/png',
        })
        .expect(400);
    });

    it('Rejects >10MB image upload with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const validPng = createValidPngBuffer();
      const oversized = Buffer.concat([
        validPng,
        Buffer.alloc(10 * 1024 * 1024 + 1024, 0x00),
      ]);
      await api(baseUrl)
        .post(`/api/admin/projects/${tempProjectId}/media`)
        .set('Authorization', `Bearer ${admin.token}`)
        .attach('file', oversized, {
          filename: 'huge.png',
          contentType: 'image/png',
        })
        .expect(400);
    });

    it('Rejects non-UUID filename on GET /uploads/projects/not-a-uuid.png with 400', async () => {
      await api(baseUrl).get('/uploads/projects/not-a-uuid.png').expect(400);
    });

    it('Blocks encoded path traversal /uploads/projects/..%2Fpackage.json with 400', async () => {
      const res = await api(baseUrl)
        .get('/uploads/projects/..%2Fpackage.json')
        .expect(400);
      expect(res.text).not.toContain('"dependencies"');
    });

    it('Blocks multi-segment path traversal /uploads/projects/../../../package.json with 404', async () => {
      const res = await api(baseUrl)
        .get('/uploads/projects/../../../package.json')
        .expect(404);
      expect(res.text).not.toContain('"dependencies"');
    });

    it('Returns 404 for nonexistent valid UUID media file', async () => {
      await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-999999999999.png')
        .expect(404);
    });

    it('Returns 416 for malformed Range header bytes=0abc-5def', async () => {
      await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
        .set('Range', 'bytes=0abc-5def')
        .expect(416);
    });

    it('Returns 416 for malformed Range header bytes=- and out-of-bounds range', async () => {
      await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
        .set('Range', 'bytes=-')
        .expect(416);

      await api(baseUrl)
        .get('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4')
        .set('Range', 'bytes=9999999-10000000')
        .expect(416);
    });
  });

  describe('AUTH-01..03: Validation, Open Redirect, Live Deactivation, RBAC & Anti-IDOR', () => {
    it('Rejects invalid email format on POST /api/auth/login with 400', async () => {
      await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: 'not-an-email', password: 'Password@123' })
        .expect(400);
    });

    it('Rejects empty password on POST /api/auth/login with 400', async () => {
      await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: 'admin@genz.test', password: '' })
        .expect(400);
    });

    it('Rejects mass-assignment unknown field role: ADMIN on POST /api/auth/login with 400', async () => {
      await api(baseUrl)
        .post('/api/auth/login')
        .send({
          email: 'tutor1@genz.test',
          password: 'Tutor@123456',
          role: 'ADMIN',
        })
        .expect(400);
    });

    it('Rejects wrong password with 401', async () => {
      await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: 'admin@genz.test', password: 'WrongPassword!1' })
        .expect(401);
    });

    it('Rejects nonexistent user email with 401', async () => {
      await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: 'nobody@genz.test', password: 'Admin@123456' })
        .expect(401);
    });

    it('Rejects deactivated User immediately on /api/auth/me (401) and /api/auth/login (401)', async () => {
      const tempEmail = `tier2-deact-${Date.now()}@genz.test`;
      const tempHash = await bcrypt.hash('Temp@123456', 10);
      const user = await db.prisma.user.create({
        data: {
          email: tempEmail,
          passwordHash: tempHash,
          fullName: 'Tier 2 Deactivated User',
          role: 'TUTOR',
          isActive: true,
        },
      });
      cleanupIds.userIds!.push(user.id);

      const loginRes = await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Temp@123456' })
        .expect(200);
      const token = (loginRes.headers['set-cookie'] as unknown as string[])[0]
        .split(';')[0]
        .replace('genz_token=', '');

      await db.prisma.user.update({
        where: { id: user.id },
        data: { isActive: false },
      });

      await api(baseUrl)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Temp@123456' })
        .expect(401);
    });

    it('Rejects TUTOR with deactivated TutorProfile immediately on /api/auth/me (401) and /api/auth/login (401)', async () => {
      const tempEmail = `tier2-prof-deact-${Date.now()}@genz.test`;
      const tempHash = await bcrypt.hash('Temp@123456', 10);
      const user = await db.prisma.user.create({
        data: {
          email: tempEmail,
          passwordHash: tempHash,
          fullName: 'Tier 2 Deactivated Profile',
          role: 'TUTOR',
          isActive: true,
        },
      });
      cleanupIds.userIds!.push(user.id);

      const profile = await db.prisma.tutorProfile.create({
        data: {
          userId: user.id,
          specialization: 'Tajweed',
          bio: 'Temp bio',
          languages: ['English'],
          timezone: 'UTC',
          isActive: true,
        },
      });
      cleanupIds.tutorProfileIds!.push(profile.id);

      const loginRes = await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Temp@123456' })
        .expect(200);
      const token = (loginRes.headers['set-cookie'] as unknown as string[])[0]
        .split(';')[0]
        .replace('genz_token=', '');

      await db.prisma.tutorProfile.update({
        where: { id: profile.id },
        data: { isActive: false },
      });

      await api(baseUrl)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      await api(baseUrl)
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Temp@123456' })
        .expect(401);
    });

    it('Sanitizes unsafe ?next= values on POST /api/auth/login (https://, //, /\\t/, /\\r/, /\\x00/, javascript:)', async () => {
      const badNexts = [
        'https://evil.com',
        '//evil.com',
        '/\t/evil.com',
        '/\r/evil.com',
        '/\x00/evil.com',
        'javascript:alert(1)',
        '/\\evil.com',
      ];
      for (const next of badNexts) {
        const res = await api(baseUrl)
          .post('/api/auth/login')
          .send({ email: 'tutor1@genz.test', password: 'Tutor@123456', next })
          .expect(200);
        expect(res.body.redirectTo).toBe('/tutor');
      }
    });

    it('Strips unsafe ?next= from GET /login SSR output', async () => {
      const res1 = await api(baseUrl)
        .get('/login?next=https://evil.com')
        .expect(200);
      expect(res1.text).not.toContain('https://evil.com');

      const res2 = await api(baseUrl)
        .get('/login?next=%2F%09%2Fevil.com')
        .expect(200);
      expect(res2.text).not.toContain('evil.com');
    });

    it('Rejects unauthenticated requests to all /api/tutor/* endpoints with 401', async () => {
      await api(baseUrl).get('/api/tutor/dashboard').expect(401);
      await api(baseUrl).get('/api/tutor/classes').expect(401);
      await api(baseUrl).get('/api/tutor/classes/seed-class-1/students').expect(401);
      await api(baseUrl).get('/api/tutor/schedules').expect(401);
      await api(baseUrl).get('/api/tutor/session-notes').expect(401);
      await api(baseUrl).post('/api/tutor/session-notes').send({}).expect(401);
      await api(baseUrl).patch('/api/tutor/session-notes/seed-note-1').send({}).expect(401);
    });

    it('Rejects unauthenticated requests to all /api/admin/* endpoints with 401', async () => {
      await api(baseUrl).get('/api/admin/analytics').expect(401);
      await api(baseUrl).get('/api/admin/monitoring').expect(401);
      await api(baseUrl).get('/api/admin/projects').expect(401);
      await api(baseUrl).get('/api/admin/research').expect(401);
      await api(baseUrl).get('/api/admin/islamic-programs').expect(401);
      await api(baseUrl).get('/api/admin/tutors').expect(401);
      await api(baseUrl).get('/api/admin/students').expect(401);
      await api(baseUrl).get('/api/admin/classes').expect(401);
      await api(baseUrl).get('/api/admin/inquiries').expect(401);
    });

    it('Returns 401 HTML with /login?next=%2Ftutor and /login?next=%2Fadmin on unauthenticated SSR requests', async () => {
      const tutorRes = await api(baseUrl).get('/tutor').expect(401);
      expect(tutorRes.headers['content-type']).toContain('text/html');
      expect(tutorRes.text).toContain('/login?next=%2Ftutor');

      const adminRes = await api(baseUrl).get('/admin').expect(401);
      expect(adminRes.headers['content-type']).toContain('text/html');
      expect(adminRes.text).toContain('/login?next=%2Fadmin');
    });

    it('Rejects TUTOR on all /api/admin/* endpoints with 403 Forbidden', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const auth = `Bearer ${tutor.token}`;

      await api(baseUrl).get('/api/admin/analytics').set('Authorization', auth).expect(403);
      await api(baseUrl).get('/api/admin/monitoring').set('Authorization', auth).expect(403);
      await api(baseUrl).get('/api/admin/projects').set('Authorization', auth).expect(403);
      await api(baseUrl).post('/api/admin/projects').set('Authorization', auth).send({}).expect(403);
      await api(baseUrl).get('/api/admin/research').set('Authorization', auth).expect(403);
      await api(baseUrl).get('/api/admin/islamic-programs').set('Authorization', auth).expect(403);
      await api(baseUrl).get('/api/admin/tutors').set('Authorization', auth).expect(403);
      await api(baseUrl).get('/api/admin/students').set('Authorization', auth).expect(403);
      await api(baseUrl).get('/api/admin/classes').set('Authorization', auth).expect(403);
      await api(baseUrl).get('/api/admin/inquiries').set('Authorization', auth).expect(403);
    });

    it('Returns 403 HTML Access Denied when TUTOR visits SSR GET /admin', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const res = await api(baseUrl)
        .get('/admin')
        .set('Cookie', [tutor.cookie])
        .expect(403);

      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('Access Denied (403)');
    });

    it('IDOR: Rejects TUTOR1 reading enrolled students of foreign seed-class-3 with 403', async () => {
      const tutor1 = await loginAsTutor1(baseUrl);
      await api(baseUrl)
        .get('/api/tutor/classes/seed-class-3/students')
        .set('Authorization', `Bearer ${tutor1.token}`)
        .expect(403);
    });

    it('IDOR: Rejects TUTOR1 creating a session note on foreign seed-class-3 with 403', async () => {
      const tutor1 = await loginAsTutor1(baseUrl);
      await api(baseUrl)
        .post('/api/tutor/session-notes')
        .set('Authorization', `Bearer ${tutor1.token}`)
        .send({
          tuitionClassId: 'seed-class-3',
          sessionDate: new Date().toISOString(),
          attendanceStatus: 'COMPLETED',
          topicsCovered: 'Unauthorized IDOR note attempt',
          notes: 'Should be rejected with 403.',
        })
        .expect(403);
    });

    it('IDOR: Rejects TUTOR1 patching foreign seed-note-4 with 403', async () => {
      const tutor1 = await loginAsTutor1(baseUrl);
      await api(baseUrl)
        .patch('/api/tutor/session-notes/seed-note-4')
        .set('Authorization', `Bearer ${tutor1.token}`)
        .send({ notes: 'Tampered foreign note' })
        .expect(403);
    });

    it('IDOR: Ignores ?tutorProfileId=seed-tutor-profile-2 query param for TUTOR1 across /api/tutor/* routes', async () => {
      const tutor1 = await loginAsTutor1(baseUrl);
      const auth = `Bearer ${tutor1.token}`;

      const classesRes = await api(baseUrl)
        .get('/api/tutor/classes?tutorProfileId=seed-tutor-profile-2')
        .set('Authorization', auth)
        .expect(200);
      const classIds = (classesRes.body as Array<{ id: string }>).map((c) => c.id);
      expect(classIds).not.toContain('seed-class-3');

      const schedRes = await api(baseUrl)
        .get('/api/tutor/schedules?tutorProfileId=seed-tutor-profile-2')
        .set('Authorization', auth)
        .expect(200);
      const schedIds = (schedRes.body as Array<{ id: string }>).map((s) => s.id);
      expect(schedIds).not.toContain('seed-sched-4');

      const notesRes = await api(baseUrl)
        .get('/api/tutor/session-notes?tutorProfileId=seed-tutor-profile-2')
        .set('Authorization', auth)
        .expect(200);
      const noteIds = (notesRes.body as Array<{ id: string }>).map((n) => n.id);
      expect(noteIds).not.toContain('seed-note-4');
    });

    it('Rejects ADMIN (tutorProfileId: null) calling POST/PATCH /api/tutor/session-notes with 403', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const auth = `Bearer ${admin.token}`;

      await api(baseUrl)
        .post('/api/tutor/session-notes')
        .set('Authorization', auth)
        .send({
          tuitionClassId: 'seed-class-1',
          sessionDate: new Date().toISOString(),
          attendanceStatus: 'COMPLETED',
          topicsCovered: 'Admin note write attempt',
          notes: 'Should be rejected with 403.',
        })
        .expect(403);

      await api(baseUrl)
        .patch('/api/tutor/session-notes/seed-note-1')
        .set('Authorization', auth)
        .send({ notes: 'Admin patch attempt' })
        .expect(403);
    });
  });

  describe('PUB / CNT: Unpublished Filtering & Contact Validation Boundaries', () => {
    it('Excludes unpublished ResearchArticle (isPublished: false) from /api/public/research and /research', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const slug = `tier2-hidden-art-${Date.now()}`;
      const title = `Hidden Draft Research ${Date.now()}`;
      const res = await api(baseUrl)
        .post('/api/admin/research')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug,
          title,
          category: 'Drafts',
          authors: 'Draft Author',
          abstract: 'Should not appear on public routes while unpublished.',
          publishedDate: '2026-11-01T00:00:00.000Z',
          externalLinks: [{ label: 'Draft Link', url: 'https://example.org/draft' }],
          isPublished: false,
        })
        .expect(201);
      cleanupIds.articleIds!.push(res.body.id);

      const pubJson = await api(baseUrl).get('/api/public/research').expect(200);
      expect((pubJson.body as Array<{ slug: string }>).some((a) => a.slug === slug)).toBe(false);

      const pubHtml = await api(baseUrl).get('/research').expect(200);
      expect(pubHtml.text).not.toContain(title);
    });

    it('Excludes unpublished AcademicProject (isPublished: false) from /api/public/projects and /projects', async () => {
      const pubJson = await api(baseUrl).get('/api/public/projects').expect(200);
      expect(
        (pubJson.body as Array<{ id: string }>).some((p) => p.id === tempProjectId),
      ).toBe(false);

      const pubHtml = await api(baseUrl).get('/projects').expect(200);
      expect(pubHtml.text).not.toContain('Tier 2 Media Security Target Project');
    });

    it('Excludes unpublished IslamicProgram (isPublished: false) from /api/public/islamic-programs and /islamic-teaching', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const slug = `tier2-hidden-prog-${Date.now()}`;
      const title = `Hidden Draft Islamic Program ${Date.now()}`;
      const res = await api(baseUrl)
        .post('/api/admin/islamic-programs')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          slug,
          title,
          region: 'ASIA',
          timezoneWindow: '18:00–21:00 PKT',
          ageGroup: 'Adults',
          languages: ['Urdu'],
          curriculumSummary: 'Draft hidden program.',
          isPublished: false,
        })
        .expect(201);
      cleanupIds.islamicProgramIds!.push(res.body.id);

      const pubJson = await api(baseUrl).get('/api/public/islamic-programs').expect(200);
      expect((pubJson.body as Array<{ slug: string }>).some((p) => p.slug === slug)).toBe(false);

      const pubHtml = await api(baseUrl).get('/islamic-teaching').expect(200);
      expect(pubHtml.text).not.toContain(title);
    });

    it('Returns empty array [] when public search query q matches nothing', async () => {
      const res = await api(baseUrl)
        .get('/api/public/research')
        .query({ q: 'nonexistent-search-xyz-9999' })
        .expect(200);
      expect(res.body).toEqual([]);
    });

    it('Rejects invalid tier enum on GET /api/public/projects?tier=INVALID_TIER with 400', async () => {
      await api(baseUrl)
        .get('/api/public/projects')
        .query({ tier: 'INVALID_TIER' })
        .expect(400);
    });

    it('Rejects invalid region enum on GET /api/public/islamic-programs?region=ANTARCTICA with 400', async () => {
      await api(baseUrl)
        .get('/api/public/islamic-programs')
        .query({ region: 'ANTARCTICA' })
        .expect(400);
    });

    it('Rejects CreateInquiryDto when fullName is shorter than 2 characters (400)', async () => {
      await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'A',
          phone: '+923001234567',
          country: 'Pakistan',
          serviceLine: 'GENERAL',
          message: 'Valid length inquiry message text here.',
        })
        .expect(400);
    });

    it('Rejects CreateInquiryDto when phone is shorter than 6 characters (400)', async () => {
      await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Ali Khan',
          phone: '12345',
          country: 'Pakistan',
          serviceLine: 'GENERAL',
          message: 'Valid length inquiry message text here.',
        })
        .expect(400);
    });

    it('Rejects CreateInquiryDto with invalid email format (400)', async () => {
      await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Ali Khan',
          phone: '+923001234567',
          email: 'bad-email-value',
          country: 'Pakistan',
          serviceLine: 'GENERAL',
          message: 'Valid length inquiry message text here.',
        })
        .expect(400);
    });

    it('Rejects CreateInquiryDto when message is shorter than 10 characters (400)', async () => {
      await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Ali Khan',
          phone: '+923001234567',
          country: 'Pakistan',
          serviceLine: 'GENERAL',
          message: 'Too short',
        })
        .expect(400);
    });

    it('Rejects CreateInquiryDto with invalid serviceLine or region enum (400)', async () => {
      await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Ali Khan',
          phone: '+923001234567',
          country: 'Pakistan',
          serviceLine: 'UNKNOWN_SERVICE',
          message: 'Valid length inquiry message text here.',
        })
        .expect(400);

      await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Ali Khan',
          phone: '+923001234567',
          country: 'Pakistan',
          region: 'MARS',
          serviceLine: 'GENERAL',
          message: 'Valid length inquiry message text here.',
        })
        .expect(400);
    });

    it('Rejects CreateInquiryDto containing unknown non-whitelisted property with 400', async () => {
      await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Ali Khan',
          phone: '+923001234567',
          country: 'Pakistan',
          serviceLine: 'GENERAL',
          message: 'Valid length inquiry message text here.',
          status: 'ARCHIVED',
        })
        .expect(400);
    });

    it('Caps unencoded WhatsApp message text at <= 1500 characters on max 2000-char inquiry message', async () => {
      const longMessage = 'M'.repeat(2000);
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Boundary Length Tester',
          phone: '+923001234567',
          country: 'Pakistan',
          region: 'ASIA',
          serviceLine: 'RESEARCH',
          referenceTitle: 'R'.repeat(180),
          message: longMessage,
        })
        .expect(201);

      cleanupIds.inquiryIds!.push(res.body.inquiry.id);
      const parsed = new URL(res.body.whatsappUrl as string);
      const decodedText = parsed.searchParams.get('text') || '';
      expect(decodedText.length).toBeLessThanOrEqual(1500);
    });
  });

  describe('ADM: Protocol XSS Blocking, Schedule Bounds, Duplicate Email & 404s', () => {
    it('Rejects javascript: and data: URLs in ResearchArticle.externalLinks with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const auth = `Bearer ${admin.token}`;

      await api(baseUrl)
        .post('/api/admin/research')
        .set('Authorization', auth)
        .send({
          slug: `bad-js-link-${Date.now()}`,
          title: 'XSS Link Test',
          category: 'Security',
          authors: 'Tester',
          abstract: 'Testing protocol check on externalLinks.',
          publishedDate: '2026-11-01T00:00:00.000Z',
          externalLinks: [{ label: 'Bad', url: 'javascript:alert(1)' }],
        })
        .expect(400);

      await api(baseUrl)
        .post('/api/admin/research')
        .set('Authorization', auth)
        .send({
          slug: `bad-data-link-${Date.now()}`,
          title: 'Data Link Test',
          category: 'Security',
          authors: 'Tester',
          abstract: 'Testing data URI rejection on externalLinks.',
          publishedDate: '2026-11-01T00:00:00.000Z',
          externalLinks: [{ label: 'Bad', url: 'data:text/html,<script>alert(1)</script>' }],
        })
        .expect(400);
    });

    it('Rejects javascript: and non-http(s) TuitionClass.meetingUrl with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const auth = `Bearer ${admin.token}`;

      await api(baseUrl)
        .post('/api/admin/classes')
        .set('Authorization', auth)
        .send({
          title: 'Bad Meeting URL Class',
          subject: 'Tajweed',
          region: 'EUROPE',
          tutorProfileId: 'seed-tutor-profile-1',
          meetingUrl: 'javascript:alert(1)',
        })
        .expect(400);

      await api(baseUrl)
        .post('/api/admin/classes')
        .set('Authorization', auth)
        .send({
          title: 'FTP Meeting URL Class',
          subject: 'Tajweed',
          region: 'EUROPE',
          tutorProfileId: 'seed-tutor-profile-1',
          meetingUrl: 'ftp://files.example.com/room',
        })
        .expect(400);
    });

    it('Rejects ClassSchedule dayOfWeek < 0 or > 6 with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const auth = `Bearer ${admin.token}`;

      await api(baseUrl)
        .post('/api/admin/classes/seed-class-1/schedules')
        .set('Authorization', auth)
        .send({
          dayOfWeek: -1,
          startTimeUtc: '17:00',
          durationMinutes: 60,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Europe/London',
          effectiveFrom: '2026-11-01T00:00:00.000Z',
        })
        .expect(400);

      await api(baseUrl)
        .post('/api/admin/classes/seed-class-1/schedules')
        .set('Authorization', auth)
        .send({
          dayOfWeek: 7,
          startTimeUtc: '17:00',
          durationMinutes: 60,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Europe/London',
          effectiveFrom: '2026-11-01T00:00:00.000Z',
        })
        .expect(400);
    });

    it('Rejects ClassSchedule durationMinutes < 15 or > 240 with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const auth = `Bearer ${admin.token}`;

      await api(baseUrl)
        .post('/api/admin/classes/seed-class-1/schedules')
        .set('Authorization', auth)
        .send({
          dayOfWeek: 1,
          startTimeUtc: '17:00',
          durationMinutes: 5,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Europe/London',
          effectiveFrom: '2026-11-01T00:00:00.000Z',
        })
        .expect(400);

      await api(baseUrl)
        .post('/api/admin/classes/seed-class-1/schedules')
        .set('Authorization', auth)
        .send({
          dayOfWeek: 1,
          startTimeUtc: '17:00',
          durationMinutes: 300,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Europe/London',
          effectiveFrom: '2026-11-01T00:00:00.000Z',
        })
        .expect(400);
    });

    it('Rejects ClassSchedule invalid startTimeUtc format with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post('/api/admin/classes/seed-class-1/schedules')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          dayOfWeek: 1,
          startTimeUtc: '25:99',
          durationMinutes: 60,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Europe/London',
          effectiveFrom: '2026-11-01T00:00:00.000Z',
        })
        .expect(400);
    });

    it('Rejects invalid AttendanceStatus on POST /api/tutor/session-notes with 400', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      await api(baseUrl)
        .post('/api/tutor/session-notes')
        .set('Authorization', `Bearer ${tutor.token}`)
        .send({
          tuitionClassId: 'seed-class-1',
          sessionDate: new Date().toISOString(),
          attendanceStatus: 'INVALID_STATUS',
          topicsCovered: 'Topic',
          notes: 'Notes',
        })
        .expect(400);
    });

    it('Rejects invalid InquiryStatus on PATCH /api/admin/inquiries/:id with 400', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .patch('/api/admin/inquiries/seed-inquiry-1')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ status: 'CLOSED_INVALID' })
        .expect(400);
    });

    it('Rejects duplicate tutor email creation with 409 Conflict', async () => {
      const admin = await loginAsAdmin(baseUrl);
      await api(baseUrl)
        .post('/api/admin/tutors')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          email: 'tutor1@genz.test',
          password: 'Tutor@123456',
          fullName: 'Duplicate Tutor',
          specialization: 'Tajweed',
          bio: 'Should fail on duplicate email.',
          languages: ['English'],
          timezone: 'UTC',
        })
        .expect(409);
    });

    it('Returns 404 for nonexistent IDs across Admin PATCH and DELETE endpoints', async () => {
      const admin = await loginAsAdmin(baseUrl);
      const auth = `Bearer ${admin.token}`;
      const missing = 'nonexistent-id-99999';

      await api(baseUrl).patch(`/api/admin/projects/${missing}`).set('Authorization', auth).send({ title: 'X' }).expect(404);
      await api(baseUrl).delete(`/api/admin/projects/${missing}`).set('Authorization', auth).expect(404);
      await api(baseUrl).patch(`/api/admin/research/${missing}`).set('Authorization', auth).send({ title: 'X' }).expect(404);
      await api(baseUrl).delete(`/api/admin/research/${missing}`).set('Authorization', auth).expect(404);
      await api(baseUrl).patch(`/api/admin/islamic-programs/${missing}`).set('Authorization', auth).send({ title: 'X' }).expect(404);
      await api(baseUrl).patch(`/api/admin/tutors/${missing}`).set('Authorization', auth).send({ specialization: 'X' }).expect(404);
      await api(baseUrl).patch(`/api/admin/students/${missing}`).set('Authorization', auth).send({ fullName: 'X' }).expect(404);
      await api(baseUrl).patch(`/api/admin/classes/${missing}`).set('Authorization', auth).send({ title: 'X' }).expect(404);
      await api(baseUrl).delete(`/api/admin/classes/${missing}`).set('Authorization', auth).expect(404);
      await api(baseUrl).patch(`/api/admin/inquiries/${missing}`).set('Authorization', auth).send({ status: 'CONTACTED' }).expect(404);
    });
  });
});
