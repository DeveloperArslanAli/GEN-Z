import { Injectable } from '@nestjs/common';
import {
  AcademicProject,
  IslamicProgram,
  MediaType,
  Prisma,
  ProjectMedia,
  ProjectTier,
  Region,
  ResearchArticle,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface SafeExternalLink {
  label: string;
  url: string;
}

export interface ResearchArticleView extends Omit<ResearchArticle, 'externalLinks'> {
  externalLinks: SafeExternalLink[];
  publishedDateFormatted: string;
}

export interface AcademicProjectWithMedia extends AcademicProject {
  media: ProjectMedia[];
}

export interface AcademicProjectView extends AcademicProjectWithMedia {
  tierLabel: string;
  images: ProjectMedia[];
  videos: ProjectMedia[];
  hasMedia: boolean;
}

@Injectable()
export class PublicService {
  constructor(private readonly prisma: PrismaService) {}

  async getHomeOverview() {
    const [researchCount, projectsCount, programsCount] = await Promise.all([
      this.prisma.researchArticle.count({ where: { isPublished: true } }),
      this.prisma.academicProject.count({ where: { isPublished: true } }),
      this.prisma.islamicProgram.count({ where: { isPublished: true } }),
    ]);

    return {
      researchCount,
      projectsCount,
      programsCount,
    };
  }

  sanitizeExternalLinks(raw: Prisma.JsonValue): SafeExternalLink[] {
    if (!Array.isArray(raw)) {
      return [];
    }

    const sanitized: SafeExternalLink[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        continue;
      }
      const record = item as Record<string, unknown>;
      const urlValue = typeof record.url === 'string' ? record.url.trim() : '';
      if (!urlValue) {
        continue;
      }

      try {
        const parsed = new URL(urlValue);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          continue;
        }
        const label =
          typeof record.label === 'string' && record.label.trim()
            ? record.label.trim()
            : parsed.hostname;
        sanitized.push({
          label,
          url: parsed.toString(),
        });
      } catch {
        continue;
      }
    }

    return sanitized;
  }

  formatPublishedDate(date: Date): string {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }

  async listResearchArticles(
    category?: string,
    q?: string,
  ): Promise<ResearchArticleView[]> {
    const where: Prisma.ResearchArticleWhereInput = {
      isPublished: true,
    };

    if (category) {
      where.category = { equals: category, mode: 'insensitive' };
    }

    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { abstract: { contains: q, mode: 'insensitive' } },
        { authors: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
      ];
    }

    const articles = await this.prisma.researchArticle.findMany({
      where,
      orderBy: { publishedDate: 'desc' },
    });

    return articles.map((article) => ({
      ...article,
      externalLinks: this.sanitizeExternalLinks(article.externalLinks),
      publishedDateFormatted: this.formatPublishedDate(article.publishedDate),
    }));
  }

  async listResearchCategories(): Promise<string[]> {
    const rows = await this.prisma.researchArticle.findMany({
      where: { isPublished: true },
      select: { category: true },
      distinct: ['category'],
      orderBy: { category: 'asc' },
    });

    return rows.map((row) => row.category);
  }

  async listAcademicProjects(
    tier?: ProjectTier,
    q?: string,
  ): Promise<AcademicProjectWithMedia[]> {
    const where: Prisma.AcademicProjectWhereInput = {
      isPublished: true,
    };

    if (tier) {
      where.tier = tier;
    }

    const projects = await this.prisma.academicProject.findMany({
      where,
      include: {
        media: {
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!q) {
      return projects;
    }

    const needle = q.toLowerCase();
    return projects.filter((project) => {
      const inText =
        project.title.toLowerCase().includes(needle) ||
        project.domain.toLowerCase().includes(needle) ||
        project.summary.toLowerCase().includes(needle) ||
        project.deliverables.toLowerCase().includes(needle);
      const inTech = project.techStack.some((tech) =>
        tech.toLowerCase().includes(needle),
      );
      return inText || inTech;
    });
  }

  formatProjectsForView(
    projects: AcademicProjectWithMedia[],
  ): AcademicProjectView[] {
    return projects.map((project) => {
      const images = project.media.filter(
        (m) => m.mediaType === MediaType.IMAGE,
      );
      const videos = project.media.filter(
        (m) => m.mediaType === MediaType.VIDEO,
      );

      return {
        ...project,
        tierLabel:
          project.tier === ProjectTier.FYP
            ? 'Final Year Project (FYP)'
            : 'Semester Project',
        images,
        videos,
        hasMedia: project.media.length > 0,
      };
    });
  }

  async listIslamicPrograms(region?: Region): Promise<IslamicProgram[]> {
    const where: Prisma.IslamicProgramWhereInput = {
      isPublished: true,
    };

    if (region) {
      where.region = region;
    }

    return this.prisma.islamicProgram.findMany({
      where,
      orderBy: { createdAt: 'asc' },
    });
  }
}
