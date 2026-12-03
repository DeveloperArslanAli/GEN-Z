import {
  cleanupCreatedRecords,
  createTestDb,
  disconnectTestDb,
  TestDbContext,
} from './helpers/db';
import { getEnvConfig } from './helpers/env';
import { api, getBaseUrl, loginAsAdmin, loginAsTutor1 } from './helpers/http';

describe('Tier 1 — Public Service Pillars (PUB-01..05) & WhatsApp Contact Flow (CNT-01..04)', () => {
  let db: TestDbContext;
  let baseUrl: string;
  let expectedWhatsappDigits: string;
  let suiteStartedAt: Date;
  const createdInquiryIds: string[] = [];

  beforeAll(() => {
    baseUrl = getBaseUrl();
    db = createTestDb();
    expectedWhatsappDigits = getEnvConfig().whatsappBusinessNumber.replace(/\D/g, '');
    suiteStartedAt = new Date();
  });

  afterAll(async () => {
    await cleanupCreatedRecords(db.prisma, {
      createdAfter: suiteStartedAt,
      inquiryIds: createdInquiryIds,
    });
    await disconnectTestDb(db);
  });

  describe('PUB-01: Storytelling Landing Page (GET /)', () => {
    it('GET / renders 200 HTML with GENZ narrative, 3 service pillars, data-reveal chapters, and self-hosted assets only', async () => {
      const res = await api(baseUrl).get('/').expect(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('/css/tokens.css');
      expect(res.text).toContain('/css/base.css');
      expect(res.text).toContain('/css/animations.css');
      expect(res.text).toContain('data-reveal');
      expect(res.text).toContain('/research');
      expect(res.text).toContain('/projects');
      expect(res.text).toContain('/islamic-teaching');
      expect(res.text).toContain('/contact');
      expect(res.text).not.toMatch(/fonts\.googleapis\.com|stitch\.withgoogle/i);
    });
  });

  describe('PUB-02: Research & Articles Pages & API', () => {
    it('GET /research renders seeded articles, externalLinks, and /contact deep links', async () => {
      const res = await api(baseUrl).get('/research').expect(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('Federated');
      expect(res.text).toContain('target="_blank"');
      expect(res.text).toContain('/contact?serviceLine=RESEARCH');
    });

    it('GET /api/public/research returns >= 4 published articles with externalLinks[]', async () => {
      const res = await api(baseUrl).get('/api/public/research').expect(200);
      expect(Array.isArray(res.body)).toBe(true);
      const articles = res.body as Array<{
        slug: string;
        title: string;
        category: string;
        externalLinks: Array<{ label: string; url: string }>;
        isPublished: boolean;
      }>;
      expect(articles.length).toBeGreaterThanOrEqual(4);
      for (const art of articles) {
        expect(art.isPublished).toBe(true);
        expect(Array.isArray(art.externalLinks)).toBe(true);
        expect(art.externalLinks.length).toBeGreaterThanOrEqual(1);
        for (const link of art.externalLinks) {
          expect(link.url).toMatch(/^https?:\/\//);
        }
      }
    });

    it('GET /api/public/research filters by category and keyword q', async () => {
      const byCat = await api(baseUrl)
        .get('/api/public/research')
        .query({ category: 'AI & Edge Computing' })
        .expect(200);
      expect((byCat.body as Array<{ slug: string }>).length).toBeGreaterThanOrEqual(1);
      for (const a of byCat.body as Array<{ category: string }>) {
        expect(a.category).toBe('AI & Edge Computing');
      }

      const byQ = await api(baseUrl)
        .get('/api/public/research')
        .query({ q: 'Diacritization' })
        .expect(200);
      expect(
        (byQ.body as Array<{ slug: string }>).some(
          (a) => a.slug === 'arabic-nlp-diacritization-benchmark',
        ),
      ).toBe(true);
    });
  });

  describe('PUB-03: Academic Help Projects Showcase & Media', () => {
    it('GET /projects renders seeded FYP & Semester projects with local <img> and <video controls>', async () => {
      const res = await api(baseUrl).get('/projects').expect(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('Smart Grid');
      expect(res.text).toContain('<video');
      expect(res.text).toContain('controls');
      expect(res.text).toContain('/uploads/projects/00000000-0000-4000-8000-000000000101.png');
      expect(res.text).toContain('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4');
      expect(res.text).toContain('/contact?serviceLine=ACADEMIC_HELP');
    });

    it('GET /api/public/projects returns >= 4 published projects including media[]', async () => {
      const res = await api(baseUrl).get('/api/public/projects').expect(200);
      const projects = res.body as Array<{
        slug: string;
        tier: string;
        isPublished: boolean;
        media: Array<{ publicUrl: string; mediaType: string }>;
      }>;
      expect(projects.length).toBeGreaterThanOrEqual(4);
      const fypWithVideo = projects.find((p) => p.slug === 'fyp-smart-grid-load-forecaster');
      expect(fypWithVideo).toBeDefined();
      expect(fypWithVideo!.media.some((m) => m.mediaType === 'VIDEO')).toBe(true);
      expect(fypWithVideo!.media.some((m) => m.mediaType === 'IMAGE')).toBe(true);
    });

    it('GET /api/public/projects filters accurately by tier (FYP / SEMESTER_PROJECT) and q', async () => {
      const fypRes = await api(baseUrl)
        .get('/api/public/projects')
        .query({ tier: 'FYP' })
        .expect(200);
      expect((fypRes.body as Array<{ tier: string }>).length).toBeGreaterThanOrEqual(2);
      for (const p of fypRes.body as Array<{ tier: string }>) {
        expect(p.tier).toBe('FYP');
      }

      const semRes = await api(baseUrl)
        .get('/api/public/projects')
        .query({ tier: 'SEMESTER_PROJECT' })
        .expect(200);
      expect((semRes.body as Array<{ tier: string }>).length).toBeGreaterThanOrEqual(2);
      for (const p of semRes.body as Array<{ tier: string }>) {
        expect(p.tier).toBe('SEMESTER_PROJECT');
      }

      const qRes = await api(baseUrl)
        .get('/api/public/projects')
        .query({ q: 'Telemedicine' })
        .expect(200);
      expect(
        (qRes.body as Array<{ slug: string }>).some(
          (p) => p.slug === 'fyp-telemedicine-triage-platform',
        ),
      ).toBe(true);
    });
  });

  describe('PUB-04: Online Islamic Teaching Abroad', () => {
    it('GET /islamic-teaching renders EUROPE, ASIA, and GULF tracks with tablist and /contact trial CTA', async () => {
      const res = await api(baseUrl).get('/islamic-teaching').expect(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('role="tablist"');
      expect(res.text).toContain('EUROPE');
      expect(res.text).toContain('ASIA');
      expect(res.text).toContain('GULF');
      expect(res.text).toContain('/contact?serviceLine=ISLAMIC_TEACHING');
    });

    it('GET /islamic-teaching?region=GULF filters SSR Islamic programs cleanly', async () => {
      const res = await api(baseUrl)
        .get('/islamic-teaching')
        .query({ region: 'GULF' })
        .expect(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('GULF');
    });

    it('GET /api/public/islamic-programs returns 3 regional programs and filters by region', async () => {
      const allRes = await api(baseUrl).get('/api/public/islamic-programs').expect(200);
      expect((allRes.body as Array<{ region: string }>).length).toBeGreaterThanOrEqual(3);

      for (const region of ['EUROPE', 'ASIA', 'GULF'] as const) {
        const regRes = await api(baseUrl)
          .get('/api/public/islamic-programs')
          .query({ region })
          .expect(200);
        expect((regRes.body as Array<{ region: string }>).length).toBeGreaterThanOrEqual(1);
        for (const prog of regRes.body as Array<{ region: string; isPublished: boolean }>) {
          expect(prog.region).toBe(region);
          expect(prog.isPublished).toBe(true);
        }
      }
    });
  });

  describe('PUB-05: Responsive Navigation & Auth Links in SSR', () => {
    it('Navbar renders sticky header, all public links, active aria-current="page", mobile drawer toggle, and Portal Login when unauthenticated', async () => {
      const res = await api(baseUrl).get('/research').expect(200);
      expect(res.text).toContain('class="site-header"');
      expect(res.text).toContain('id="mobile-nav-toggle"');
      expect(res.text).toContain('id="mobile-nav-drawer"');
      expect(res.text).toContain('aria-current="page"');
      expect(res.text).toContain('Portal Login');
      expect(res.text).toContain('href="/login"');
    });

    it('Navbar shows role-aware Tutor Portal / Admin Portal link and Logout button when authenticated', async () => {
      const tutor = await loginAsTutor1(baseUrl);
      const tutorHtml = await api(baseUrl)
        .get('/')
        .set('Cookie', [tutor.cookie])
        .expect(200);
      expect(tutorHtml.text).toContain('Tutor Portal');
      expect(tutorHtml.text).toContain('data-logout-btn');

      const admin = await loginAsAdmin(baseUrl);
      const adminHtml = await api(baseUrl)
        .get('/')
        .set('Cookie', [admin.cookie])
        .expect(200);
      expect(adminHtml.text).toContain('Admin Portal');
      expect(adminHtml.text).toContain('data-logout-btn');
    });
  });

  describe('CNT-01..04: Contact Pre-Fill, Inquiry PG Persistence, INotificationChannel & wa.me URL', () => {
    it('GET /contact pre-fills serviceLine, region, and referenceTitle including encoded special characters', async () => {
      const res = await api(baseUrl)
        .get('/contact')
        .query({
          serviceLine: 'ACADEMIC_HELP',
          region: 'EUROPE',
          referenceTitle: 'AI & Grid #1',
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('AI &amp; Grid #1');
      expect(res.text).toContain('ACADEMIC_HELP');
    });

    it('POST /api/public/inquiries for RESEARCH persists ContactInquiry in PostgreSQL and returns wa.me URL', async () => {
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Dr. Nadia Siddiqui',
          phone: '+447700900111',
          email: 'nadia.siddiqui@example.org',
          country: 'United Kingdom',
          region: 'EUROPE',
          serviceLine: 'RESEARCH',
          referenceTitle: 'Federated Anomaly Detection in Edge IoT Networks',
          message: 'Interested in collaborating on edge AI benchmarking and manuscript review.',
        })
        .expect(201);

      expect(res.body.inquiry).toMatchObject({
        fullName: 'Dr. Nadia Siddiqui',
        serviceLine: 'RESEARCH',
        region: 'EUROPE',
        status: 'NEW',
      });
      createdInquiryIds.push(res.body.inquiry.id);

      expect(res.body.whatsappUrl).toMatch(
        new RegExp(`^https:\\/\\/wa\\.me\\/${expectedWhatsappDigits}\\?text=.+`),
      );
      const dbRow = await db.prisma.contactInquiry.findUnique({
        where: { id: res.body.inquiry.id },
      });
      expect(dbRow).not.toBeNull();
      expect(dbRow!.status).toBe('NEW');
      expect(dbRow!.whatsappUrl).toBe(res.body.whatsappUrl);
    });

    it('POST /api/public/inquiries for ACADEMIC_HELP persists inquiry and channelSummary', async () => {
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Bilal Ahmed',
          phone: '+923001112233',
          country: 'Pakistan',
          region: 'ASIA',
          serviceLine: 'ACADEMIC_HELP',
          referenceTitle: 'Smart Grid Load Forecaster',
          message: 'Looking for FYP architecture mentoring on time-series forecasting.',
        })
        .expect(201);

      createdInquiryIds.push(res.body.inquiry.id);
      expect(res.body.inquiry.serviceLine).toBe('ACADEMIC_HELP');

      const dbRow = await db.prisma.contactInquiry.findUnique({
        where: { id: res.body.inquiry.id },
      });
      expect(dbRow).not.toBeNull();
      expect(Array.isArray(dbRow!.channelSummary)).toBe(true);
    });

    it('POST /api/public/inquiries for ISLAMIC_TEACHING creates EUROPE inquiry with region in wa.me text', async () => {
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Sara Al-Hassan',
          phone: '+4915123456789',
          country: 'Germany',
          region: 'EUROPE',
          serviceLine: 'ISLAMIC_TEACHING',
          referenceTitle: 'Europe & UK Tajweed Track',
          message: 'Booking a free trial Quran Tajweed session for two children in Berlin.',
        })
        .expect(201);

      createdInquiryIds.push(res.body.inquiry.id);
      const parsed = new URL(res.body.whatsappUrl as string);
      const decodedText = parsed.searchParams.get('text') || '';
      expect(decodedText).toContain('Sara Al-Hassan');
      expect(decodedText).toContain('EUROPE');
      expect(decodedText).toContain('ISLAMIC_TEACHING');
    });

    it('POST /api/public/inquiries for GENERAL without optional fields defaults region to OTHER', async () => {
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Omar Farooq',
          phone: '+971501234567',
          country: 'UAE',
          serviceLine: 'GENERAL',
          message: 'General company consultation regarding upcoming academic partnership.',
        })
        .expect(201);

      createdInquiryIds.push(res.body.inquiry.id);
      expect(res.body.inquiry.region).toBe('OTHER');
      expect(res.body.inquiry.email).toBeNull();
    });

    it('INotificationChannel returns whatsapp READY with redirectUrl and email SKIPPED when EMAIL_ENABLED=false', async () => {
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Zainab Khan',
          phone: '+447911123456',
          country: 'United Kingdom',
          region: 'EUROPE',
          serviceLine: 'RESEARCH',
          message: 'Checking notification channel dispatch results for inquiry submission.',
        })
        .expect(201);

      createdInquiryIds.push(res.body.inquiry.id);
      const results = res.body.channelResults as Array<{
        channel: string;
        status: string;
        redirectUrl?: string;
      }>;
      expect(Array.isArray(results)).toBe(true);
      expect(results).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            channel: 'whatsapp',
            status: 'READY',
            redirectUrl: res.body.whatsappUrl,
          }),
          expect.objectContaining({
            channel: 'email',
            status: 'SKIPPED',
          }),
        ]),
      );
    });

    it('PUB-02/03: Deep links on /research and /projects encode special characters with urlEncode', async () => {
      const researchHtml = await api(baseUrl).get('/research').expect(200);
      expect(researchHtml.text).toMatch(/\/contact\?serviceLine=RESEARCH&(?:amp;)?referenceTitle=/);

      const projectsHtml = await api(baseUrl).get('/projects').expect(200);
      expect(projectsHtml.text).toMatch(/\/contact\?serviceLine=ACADEMIC_HELP&(?:amp;)?referenceTitle=/);
    });

    it('CNT-04: Pre-filled wa.me URL properly encodes &, #, +, and spaces inside inquiry fields', async () => {
      const specialTitle = 'R&D Smart Grid #2 + IoT';
      const specialMsg = 'Need support with C++ & Python #benchmark + deployment testing.';
      const res = await api(baseUrl)
        .post('/api/public/inquiries')
        .send({
          fullName: 'Hassan & Co',
          phone: '+923009998877',
          country: 'Pakistan',
          region: 'ASIA',
          serviceLine: 'ACADEMIC_HELP',
          referenceTitle: specialTitle,
          message: specialMsg,
        })
        .expect(201);

      createdInquiryIds.push(res.body.inquiry.id);
      const url = new URL(res.body.whatsappUrl as string);
      expect(url.origin).toBe('https://wa.me');
      expect(url.pathname).toBe(`/${expectedWhatsappDigits}`);
      const decoded = url.searchParams.get('text') || '';
      expect(decoded).toContain(specialTitle);
      expect(decoded).toContain(specialMsg);
      expect(decoded).toContain('Hassan & Co');
    });
  });
});
