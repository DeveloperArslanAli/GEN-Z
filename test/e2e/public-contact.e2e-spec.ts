import 'dotenv/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { InquiryRegion, ProjectTier, Region, ServiceLine } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('M3 Public Services & WhatsApp Contact Flow (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const createdInquiryIds: string[] = [];
  const createdArticleIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdProgramIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      if (createdInquiryIds.length > 0) {
        await prisma.contactInquiry.deleteMany({
          where: { id: { in: createdInquiryIds } },
        });
      }
      if (createdArticleIds.length > 0) {
        await prisma.researchArticle.deleteMany({
          where: { id: { in: createdArticleIds } },
        });
      }
      if (createdProjectIds.length > 0) {
        await prisma.academicProject.deleteMany({
          where: { id: { in: createdProjectIds } },
        });
      }
      if (createdProgramIds.length > 0) {
        await prisma.islamicProgram.deleteMany({
          where: { id: { in: createdProgramIds } },
        });
      }
    }
    if (app) {
      await app.close();
    }
  });

  describe('Public SSR Pages', () => {
    it('GET / renders 200 HTML with 6-chapter storytelling sections and active home nav', async () => {
      const res = await request(app.getHttpServer()).get('/').expect(200);
      expect(res.text).toContain('Three Specialized Service Pillars');
      expect(res.text).toContain('How GENZ Works');
      expect(res.text).toContain('International Regional Reach');
      expect(res.text).toContain('/js/storytelling.js');
      expect(res.text).toContain('href="/" aria-current="page"');
    });

    it('GET /research renders seeded published articles, externalLinks, and deep-link to /contact', async () => {
      const res = await request(app.getHttpServer())
        .get('/research')
        .expect(200);
      expect(res.text).toContain('Federated Edge Anomaly Detection');
      expect(res.text).toContain('https://ieeexplore.ieee.org/');
      expect(res.text).toContain('target="_blank"');
      expect(res.text).toContain('rel="noopener noreferrer"');
      expect(res.text).toContain('/contact?serviceLine=RESEARCH&amp;referenceTitle=');
      expect(res.text).toContain('href="/research" aria-current="page"');
    });

    it('GET /projects renders seeded FYP & SEMESTER_PROJECT entries with /uploads/projects/* media', async () => {
      const res = await request(app.getHttpServer())
        .get('/projects')
        .expect(200);
      expect(res.text).toContain('Smart Grid Load Forecaster &amp; Outage Simulator');
      expect(res.text).toContain('University Clinic Queue &amp; Appointment Scheduler');
      expect(res.text).toContain('/uploads/projects/00000000-0000-4000-8000-000000000101.png');
      expect(res.text).toContain('/uploads/projects/00000000-0000-4000-8000-000000000102.mp4');
      expect(res.text).toContain('<video controls preload="metadata" width="100%">');
      expect(res.text).toContain('href="/projects" aria-current="page"');
    });

    it('GET /islamic-teaching renders accessible EUROPE, ASIA, GULF tabs and orders active region panel first', async () => {
      const asiaRes = await request(app.getHttpServer())
        .get('/islamic-teaching?region=ASIA')
        .expect(200);
      expect(asiaRes.text).toContain('role="tablist"');
      expect(asiaRes.text).toContain('id="tab-ASIA"');
      expect(asiaRes.text).toContain('aria-selected="true"');
      expect(asiaRes.text).toContain('Asia-Pacific Structured Hifz, Arabic &amp; Fiqh Track');
      expect(asiaRes.text).toContain('href="/islamic-teaching" aria-current="page"');

      const gulfRes = await request(app.getHttpServer())
        .get('/islamic-teaching?region=GULF')
        .expect(200);
      const gulfPanelIdx = gulfRes.text.indexOf('id="panel-GULF"');
      const europePanelIdx = gulfRes.text.indexOf('id="panel-EUROPE"');
      const asiaPanelIdx = gulfRes.text.indexOf('id="panel-ASIA"');
      expect(gulfPanelIdx).toBeGreaterThan(-1);
      expect(europePanelIdx).toBeGreaterThan(-1);
      expect(asiaPanelIdx).toBeGreaterThan(-1);
      expect(gulfPanelIdx).toBeLessThan(europePanelIdx);
      expect(gulfPanelIdx).toBeLessThan(asiaPanelIdx);
    });

    it('GET /research and GET /projects support SSR category, tier, and q filters and preserve & in deep-links', async () => {
      const researchFilter = await request(app.getHttpServer())
        .get('/research?category=&q=Anomaly')
        .expect(200);
      expect(researchFilter.text).toContain('Federated Edge Anomaly Detection');

      const researchEmpty = await request(app.getHttpServer())
        .get('/research?category=NonExistentCategory&q=NoSuchMatch')
        .expect(200);
      expect(researchEmpty.text).toContain('No Matching Research Articles');

      const projectsFilter = await request(app.getHttpServer())
        .get('/projects?tier=SEMESTER_PROJECT&q=Clinic')
        .expect(200);
      expect(projectsFilter.text).toContain('University Clinic Queue &amp; Appointment Scheduler');
      expect(projectsFilter.text).not.toContain('Smart Grid Load Forecaster &amp; Outage Simulator');

      const fypFilter = await request(app.getHttpServer())
        .get('/projects?tier=FYP&q=Smart%20Grid')
        .expect(200);
      expect(fypFilter.text).toContain(
        '/contact?serviceLine=ACADEMIC_HELP&amp;referenceTitle=Smart%20Grid%20Load%20Forecaster%20%26%20Outage%20Simulator',
      );

      const contactWithAmp = await request(app.getHttpServer())
        .get(
          '/contact?serviceLine=ACADEMIC_HELP&referenceTitle=Smart%20Grid%20Load%20Forecaster%20%26%20Outage%20Simulator',
        )
        .expect(200);
      expect(contactWithAmp.text).toContain(
        'value="Smart Grid Load Forecaster &amp; Outage Simulator"',
      );
    });

    it('GET /contact pre-fills canonical query params and fallback aliases', async () => {
      const canonical = await request(app.getHttpServer())
        .get(
          '/contact?serviceLine=ISLAMIC_TEACHING&region=GULF&referenceTitle=Gulf%20Track',
        )
        .expect(200);
      expect(canonical.text).toContain('<option value="ISLAMIC_TEACHING" selected>');
      expect(canonical.text).toContain('<option value="GULF" selected>');
      expect(canonical.text).toContain('value="Gulf Track"');
      expect(canonical.text).toContain('/js/contact.js');
      expect(canonical.text).toContain('href="/contact" aria-current="page"');

      const fallback = await request(app.getHttpServer())
        .get('/contact?service=RESEARCH&ref=Benchmark%20Study')
        .expect(200);
      expect(fallback.text).toContain('<option value="RESEARCH" selected>');
      expect(fallback.text).toContain('value="Benchmark Study"');
    });
  });

  describe('Public JSON APIs & Visibility Enforcement', () => {
    it('excludes isPublished=false records and sanitizes non-http externalLinks', async () => {
      const hiddenArticle = await prisma.researchArticle.create({
        data: {
          slug: `hidden-article-${Date.now()}`,
          title: 'Unpublished Draft Article',
          category: 'Cloud Security',
          authors: 'Draft Author',
          abstract: 'Should never appear on public routes.',
          publishedDate: new Date(),
          externalLinks: [{ label: 'Bad', url: 'javascript:alert(1)' }],
          isPublished: false,
        },
      });
      createdArticleIds.push(hiddenArticle.id);

      const safeCheckArticle = await prisma.researchArticle.create({
        data: {
          slug: `safe-links-article-${Date.now()}`,
          title: 'Sanitized Links Verification Paper',
          category: 'Cloud Security',
          authors: 'Security Team',
          abstract: 'Verifies unsafe URL schemes are filtered out.',
          publishedDate: new Date(),
          externalLinks: [
            { label: 'Unsafe', url: 'javascript:alert(1)' },
            { label: 'Valid', url: 'https://example.org/paper' },
          ],
          isPublished: true,
        },
      });
      createdArticleIds.push(safeCheckArticle.id);

      const hiddenProject = await prisma.academicProject.create({
        data: {
          slug: `hidden-proj-${Date.now()}`,
          title: 'Unpublished Secret Project',
          tier: ProjectTier.FYP,
          domain: 'Systems',
          techStack: ['Rust'],
          summary: 'Hidden project',
          deliverables: 'None',
          isPublished: false,
        },
      });
      createdProjectIds.push(hiddenProject.id);

      const hiddenProgram = await prisma.islamicProgram.create({
        data: {
          slug: `hidden-prog-${Date.now()}`,
          title: 'Unpublished Islamic Track',
          region: Region.EUROPE,
          timezoneWindow: '18:00 GMT',
          ageGroup: 'Adults',
          languages: ['English'],
          curriculumSummary: 'Hidden track',
          isPublished: false,
        },
      });
      createdProgramIds.push(hiddenProgram.id);

      const researchRes = await request(app.getHttpServer())
        .get('/api/public/research?category=Cloud%20Security')
        .expect(200);
      const titles = (researchRes.body as Array<{ title: string }>).map(
        (a) => a.title,
      );
      expect(titles).not.toContain('Unpublished Draft Article');
      const checked = (
        researchRes.body as Array<{
          title: string;
          externalLinks: Array<{ url: string }>;
        }>
      ).find((a) => a.title === 'Sanitized Links Verification Paper');
      expect(checked).toBeDefined();
      expect(checked!.externalLinks).toEqual([
        { label: 'Valid', url: 'https://example.org/paper' },
      ]);

      const projRes = await request(app.getHttpServer())
        .get('/api/public/projects?tier=FYP')
        .expect(200);
      const projTitles = (projRes.body as Array<{ title: string }>).map(
        (p) => p.title,
      );
      expect(projTitles).not.toContain('Unpublished Secret Project');
      expect(projTitles).toContain('Smart Grid Load Forecaster & Outage Simulator');

      const progRes = await request(app.getHttpServer())
        .get('/api/public/islamic-programs?region=EUROPE')
        .expect(200);
      const progTitles = (progRes.body as Array<{ title: string }>).map(
        (p) => p.title,
      );
      expect(progTitles).not.toContain('Unpublished Islamic Track');
      expect(progTitles).toContain(
        'European Evening Quran, Tajweed & Islamic Studies',
      );
    });

    it('handles empty query params gracefully and returns 400 on invalid enums', async () => {
      await request(app.getHttpServer())
        .get('/api/public/projects?tier=&q=')
        .expect(200);
      await request(app.getHttpServer())
        .get('/api/public/islamic-programs?region=')
        .expect(200);

      await request(app.getHttpServer())
        .get('/api/public/projects?tier=INVALID_TIER')
        .expect(400);
      await request(app.getHttpServer())
        .get('/api/public/islamic-programs?region=MARS')
        .expect(400);

      const techSearchRes = await request(app.getHttpServer())
        .get('/api/public/projects?q=TensorFlow')
        .expect(200);
      const techProjTitles = (techSearchRes.body as Array<{ title: string }>).map(
        (p) => p.title,
      );
      expect(techProjTitles).toContain(
        'Smart Grid Load Forecaster & Outage Simulator',
      );

      const researchSearchRes = await request(app.getHttpServer())
        .get('/api/public/research?q=Anomaly')
        .expect(200);
      const searchArtTitles = (
        researchSearchRes.body as Array<{ title: string }>
      ).map((a) => a.title);
      expect(searchArtTitles).toContain(
        'Federated Edge Anomaly Detection for Industrial Telemetry',
      );
    });
  });

  describe('POST /api/public/inquiries', () => {
    it('returns 400 on invalid payloads or unknown fields', async () => {
      await request(app.getHttpServer())
        .post('/api/public/inquiries')
        .send({
          fullName: 'A',
          phone: '123',
          country: 'UK',
          serviceLine: ServiceLine.GENERAL,
          message: 'short',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/public/inquiries')
        .send({
          fullName: 'Amina Khan',
          phone: '+447700900123',
          country: 'United Kingdom',
          serviceLine: ServiceLine.GENERAL,
          message: 'Valid length inquiry message for testing.',
          unexpectedField: 'forbidden',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/public/inquiries')
        .send({
          fullName: 'Amina Khan',
          phone: '+447700900123',
          email: 'bad-email-format',
          country: 'United Kingdom',
          serviceLine: ServiceLine.GENERAL,
          message: 'Valid length inquiry message for testing.',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/public/inquiries')
        .send({
          fullName: 'Amina Khan',
          phone: '+447700900123',
          country: 'United Kingdom',
          serviceLine: 'INVALID_LINE',
          message: 'Valid length inquiry message for testing.',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/public/inquiries')
        .send({
          fullName: 'Amina Khan',
          phone: '+447700900123',
          country: 'United Kingdom',
          region: 'MARS',
          serviceLine: ServiceLine.GENERAL,
          message: 'Valid length inquiry message for testing.',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/public/inquiries')
        .send({
          fullName: 'Amina Khan',
          phone: '+447700900123',
          country: 'United Kingdom',
          serviceLine: ServiceLine.GENERAL,
          message: '            ',
        })
        .expect(400);
    });

    it('persists inquiry in PostgreSQL and returns 201 with wa.me URL and channelResults', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/public/inquiries')
        .send({
          fullName: 'Tariq Mahmood',
          phone: '+44 7700 900999',
          email: '',
          country: 'United Kingdom',
          region: InquiryRegion.EUROPE,
          serviceLine: ServiceLine.ISLAMIC_TEACHING,
          referenceTitle: 'European Evening Quran, Tajweed & Islamic Studies',
          message:
            'Interested in booking a free trial for two children in London.',
        })
        .expect(201);

      expect(res.body.inquiry).toBeDefined();
      expect(res.body.inquiry.id).toBeTruthy();
      createdInquiryIds.push(res.body.inquiry.id);

      expect(res.body.inquiry.status).toBe('NEW');
      expect(res.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/\d+\?text=.+/);
      expect(res.body.channelResults).toEqual([
        {
          channel: 'whatsapp',
          status: 'READY',
          redirectUrl: res.body.whatsappUrl,
        },
        {
          channel: 'email',
          status: 'SKIPPED',
        },
      ]);

      const persisted = await prisma.contactInquiry.findUnique({
        where: { id: res.body.inquiry.id },
      });
      expect(persisted).not.toBeNull();
      expect(persisted!.fullName).toBe('Tariq Mahmood');
      expect(persisted!.whatsappUrl).toBe(res.body.whatsappUrl);
      expect(Array.isArray(persisted!.channelSummary)).toBe(true);
    });
  });
});
