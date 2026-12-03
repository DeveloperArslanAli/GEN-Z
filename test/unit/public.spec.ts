import { MediaType, ProjectTier, Region } from '@prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { PublicController, asQueryString } from '../../src/public/public.controller';
import { PublicService } from '../../src/public/public.service';

function loadValidateEnv() {
  const prevDb = process.env.DATABASE_URL;
  const prevJwt = process.env.JWT_SECRET;
  const prevWa = process.env.WHATSAPP_BUSINESS_NUMBER;

  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL =
      'postgresql://postgres:postgres@127.0.0.1:5432/genz_db?schema=public';
  }
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = 'unit-test-jwt-secret';
  }
  if (!process.env.WHATSAPP_BUSINESS_NUMBER) {
    process.env.WHATSAPP_BUSINESS_NUMBER = '923001234567';
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../src/app.module') as typeof import('../../src/app.module');
    return mod.validateEnv;
  } finally {
    if (prevDb === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = prevDb;
    }
    if (prevJwt === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = prevJwt;
    }
    if (prevWa === undefined) {
      delete process.env.WHATSAPP_BUSINESS_NUMBER;
    } else {
      process.env.WHATSAPP_BUSINESS_NUMBER = prevWa;
    }
  }
}

describe('M3 Public Showcase & Env Validation Unit Tests', () => {
  describe('PublicService', () => {
    const createService = () => {
      const prismaMock = {
        researchArticle: {
          count: jest.fn(),
          findMany: jest.fn(),
        },
        academicProject: {
          count: jest.fn(),
          findMany: jest.fn(),
        },
        islamicProgram: {
          count: jest.fn(),
          findMany: jest.fn(),
        },
      };
      const service = new PublicService(prismaMock as unknown as PrismaService);
      return { service, prismaMock };
    };

    describe('sanitizeExternalLinks', () => {
      it('keeps http and https URLs and strips javascript:, data:, and invalid URLs', () => {
        const { service } = createService();
        const links = service.sanitizeExternalLinks([
          { label: 'IEEE Paper', url: 'https://ieeexplore.ieee.org/document/1' },
          { label: 'Preprint', url: 'http://arxiv.org/abs/2401.00001' },
          { label: 'XSS', url: 'javascript:alert(1)' },
          { label: 'Data URI', url: 'data:text/html,<script>alert(1)</script>' },
          { label: 'Malformed', url: 'not-a-valid-url' },
          { label: '', url: 'https://example.org/fallback-label' },
          null,
          'invalid-entry',
        ]);

        expect(links).toEqual([
          { label: 'IEEE Paper', url: 'https://ieeexplore.ieee.org/document/1' },
          { label: 'Preprint', url: 'http://arxiv.org/abs/2401.00001' },
          { label: 'example.org', url: 'https://example.org/fallback-label' },
        ]);
      });

      it('returns empty array for non-array JSON values', () => {
        const { service } = createService();
        expect(service.sanitizeExternalLinks(null)).toEqual([]);
        expect(service.sanitizeExternalLinks({ url: 'https://example.org' })).toEqual([]);
      });
    });

    describe('listResearchArticles', () => {
      it('filters by isPublished=true, category, and keyword q while sanitizing links', async () => {
        const { service, prismaMock } = createService();
        const publishedDate = new Date('2026-03-15T00:00:00.000Z');
        prismaMock.researchArticle.findMany.mockResolvedValue([
          {
            id: 'art-1',
            slug: 'edge-ai',
            title: 'Edge AI Diagnostics',
            category: 'AI & ML',
            authors: 'Dr. Sara',
            abstract: 'Diagnostic inference at the edge.',
            publishedDate,
            externalLinks: [
              { label: 'Bad', url: 'javascript:void(0)' },
              { label: 'DOI', url: 'https://doi.org/10.1000/xyz' },
            ],
            isPublished: true,
            createdAt: publishedDate,
            updatedAt: publishedDate,
          },
        ]);

        const result = await service.listResearchArticles('AI & ML', 'edge');

        expect(prismaMock.researchArticle.findMany).toHaveBeenCalledWith({
          where: {
            isPublished: true,
            category: { equals: 'AI & ML', mode: 'insensitive' },
            OR: [
              { title: { contains: 'edge', mode: 'insensitive' } },
              { abstract: { contains: 'edge', mode: 'insensitive' } },
              { authors: { contains: 'edge', mode: 'insensitive' } },
              { category: { contains: 'edge', mode: 'insensitive' } },
            ],
          },
          orderBy: { publishedDate: 'desc' },
        });

        expect(result).toHaveLength(1);
        expect(result[0].externalLinks).toEqual([
          { label: 'DOI', url: 'https://doi.org/10.1000/xyz' },
        ]);
        expect(result[0].publishedDateFormatted).toBe('Mar 15, 2026');
      });
    });

    describe('listAcademicProjects & formatProjectsForView', () => {
      it('filters published projects by tier and keyword across text and techStack', async () => {
        const { service, prismaMock } = createService();
        const now = new Date();
        prismaMock.academicProject.findMany.mockResolvedValue([
          {
            id: 'proj-1',
            slug: 'smart-grid',
            title: 'Smart Grid Load Forecaster',
            tier: ProjectTier.FYP,
            domain: 'Energy Systems',
            techStack: ['Python', 'TensorFlow', 'PostgreSQL'],
            summary: 'Forecasts peak grid demand.',
            deliverables: 'Source code, thesis report',
            isPublished: true,
            createdAt: now,
            updatedAt: now,
            media: [
              {
                id: 'm1',
                academicProjectId: 'proj-1',
                mediaType: MediaType.IMAGE,
                fileName: '00000000-0000-4000-8000-000000000101.png',
                originalName: 'arch.png',
                mimeType: 'image/png',
                sizeBytes: 847,
                publicUrl: '/uploads/projects/00000000-0000-4000-8000-000000000101.png',
                caption: 'Architecture',
                sortOrder: 0,
                createdAt: now,
              },
              {
                id: 'm2',
                academicProjectId: 'proj-1',
                mediaType: MediaType.VIDEO,
                fileName: '00000000-0000-4000-8000-000000000102.mp4',
                originalName: 'demo.mp4',
                mimeType: 'video/mp4',
                sizeBytes: 1046,
                publicUrl: '/uploads/projects/00000000-0000-4000-8000-000000000102.mp4',
                caption: 'Demo video',
                sortOrder: 1,
                createdAt: now,
              },
            ],
          },
          {
            id: 'proj-2',
            slug: 'clinic-queue',
            title: 'Clinic Queue Scheduler',
            tier: ProjectTier.SEMESTER_PROJECT,
            domain: 'Healthcare',
            techStack: ['Node.js', 'React'],
            summary: 'Manages patient appointments.',
            deliverables: 'Web app',
            isPublished: true,
            createdAt: now,
            updatedAt: now,
            media: [],
          },
        ]);

        const filtered = await service.listAcademicProjects(
          ProjectTier.FYP,
          'tensorflow',
        );

        expect(prismaMock.academicProject.findMany).toHaveBeenCalledWith({
          where: { isPublished: true, tier: ProjectTier.FYP },
          include: { media: { orderBy: { sortOrder: 'asc' } } },
          orderBy: { createdAt: 'desc' },
        });
        expect(filtered).toHaveLength(1);
        expect(filtered[0].slug).toBe('smart-grid');

        const formatted = service.formatProjectsForView(filtered);
        expect(formatted[0].tierLabel).toBe('Final Year Project (FYP)');
        expect(formatted[0].images).toHaveLength(1);
        expect(formatted[0].videos).toHaveLength(1);
        expect(formatted[0].hasMedia).toBe(true);
      });
    });

    describe('listIslamicPrograms', () => {
      it('queries only isPublished=true programs and applies optional region filter', async () => {
        const { service, prismaMock } = createService();
        prismaMock.islamicProgram.findMany.mockResolvedValue([]);

        await service.listIslamicPrograms(Region.GULF);

        expect(prismaMock.islamicProgram.findMany).toHaveBeenCalledWith({
          where: { isPublished: true, region: Region.GULF },
          orderBy: { createdAt: 'asc' },
        });
      });
    });
  });

  describe('PublicController & asQueryString', () => {
    const createController = () => {
      const publicServiceMock = {
        getHomeOverview: jest.fn(),
        listResearchArticles: jest.fn().mockResolvedValue([]),
        listResearchCategories: jest.fn().mockResolvedValue(['AI & ML']),
        listAcademicProjects: jest.fn().mockResolvedValue([]),
        formatProjectsForView: jest.fn().mockReturnValue([]),
        listIslamicPrograms: jest.fn().mockResolvedValue([
          { id: 'eu', region: Region.EUROPE, title: 'EU Track' },
          { id: 'as', region: Region.ASIA, title: 'AS Track' },
          { id: 'gf', region: Region.GULF, title: 'GF Track' },
        ]),
      };
      const controller = new PublicController(
        publicServiceMock as unknown as PublicService,
      );
      return { controller, publicServiceMock };
    };

    it('normalizes string, array, and non-string query parameters safely', () => {
      expect(asQueryString('  hello  ')).toBe('hello');
      expect(asQueryString(['  first  ', 'second'])).toBe('first');
      expect(asQueryString(undefined)).toBe('');
      expect(asQueryString({ nested: 'bad' })).toBe('');
    });

    it('orders regionPanels starting with activeRegion so visible CTA appears first in DOM', async () => {
      const { controller } = createController();

      const defaultView = await controller.getIslamicTeachingPage({});
      expect(defaultView.activeRegion).toBe(Region.EUROPE);
      expect(defaultView.regionPanels.map((p) => p.region)).toEqual([
        Region.EUROPE,
        Region.ASIA,
        Region.GULF,
      ]);
      expect(defaultView.regionPanels.map((p) => p.isActive)).toEqual([
        true,
        false,
        false,
      ]);

      const gulfView = await controller.getIslamicTeachingPage({
        region: 'gulf',
      });
      expect(gulfView.activeRegion).toBe(Region.GULF);
      expect(gulfView.regionPanels.map((p) => p.region)).toEqual([
        Region.GULF,
        Region.EUROPE,
        Region.ASIA,
      ]);
      expect(gulfView.regionPanels[0].programs).toHaveLength(1);
      expect(gulfView.regionPanels[0].isActive).toBe(true);

      const asiaView = await controller.getIslamicTeachingPage({
        region: ['ASIA', 'EUROPE'],
      });
      expect(asiaView.activeRegion).toBe(Region.ASIA);
      expect(asiaView.regionPanels.map((p) => p.region)).toEqual([
        Region.ASIA,
        Region.EUROPE,
        Region.GULF,
      ]);

      const fallbackView = await controller.getIslamicTeachingPage({
        region: 'MARS',
      });
      expect(fallbackView.activeRegion).toBe(Region.EUROPE);
    });

    it('handles duplicate array query params on /research and /projects without throwing', async () => {
      const { controller, publicServiceMock } = createController();

      const researchVm = await controller.getResearchPage({
        category: ['AI & ML', 'Systems'],
        q: ['  anomaly  ', 'other'],
      });
      expect(publicServiceMock.listResearchArticles).toHaveBeenCalledWith(
        'AI & ML',
        'anomaly',
      );
      expect(researchVm.selectedCategory).toBe('AI & ML');
      expect(researchVm.searchQuery).toBe('anomaly');

      const projectsVm = await controller.getProjectsPage({
        tier: ['fyp', 'SEMESTER_PROJECT'],
        q: ['  grid  ', 'clinic'],
      });
      expect(publicServiceMock.listAcademicProjects).toHaveBeenCalledWith(
        ProjectTier.FYP,
        'grid',
      );
      expect(projectsVm.selectedTier).toBe(ProjectTier.FYP);
      expect(projectsVm.isFypTier).toBe(true);
    });
  });

  describe('AppModule.validateEnv', () => {
    const validateEnv = loadValidateEnv();

    it('throws explicit errors when required env variables are missing or invalid', () => {
      expect(() =>
        validateEnv({
          JWT_SECRET: 'secret',
          WHATSAPP_BUSINESS_NUMBER: '923001234567',
        }),
      ).toThrow('Environment validation failed: DATABASE_URL is required.');

      expect(() =>
        validateEnv({
          DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/genz_db',
          JWT_SECRET: '   ',
          WHATSAPP_BUSINESS_NUMBER: '923001234567',
        }),
      ).toThrow('Environment validation failed: JWT_SECRET is required.');

      expect(() =>
        validateEnv({
          DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/genz_db',
          JWT_SECRET: 'secret',
          WHATSAPP_BUSINESS_NUMBER: '---',
        }),
      ).toThrow(
        'Environment validation failed: WHATSAPP_BUSINESS_NUMBER must contain at least one digit.',
      );

      const valid = {
        DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/genz_db',
        JWT_SECRET: 'secret',
        WHATSAPP_BUSINESS_NUMBER: '+92 300 1234567',
      };
      expect(validateEnv(valid)).toBe(valid);
    });
  });
});
