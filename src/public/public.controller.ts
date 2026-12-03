import { Controller, Get, Query, Render } from '@nestjs/common';
import { ProjectTier, Region } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import {
  IslamicProgramsQueryDto,
  ProjectsQueryDto,
  ResearchQueryDto,
} from './dto/public-query.dto';
import { PublicService } from './public.service';

const VALID_PROJECT_TIERS = new Set<string>(Object.values(ProjectTier));
const VALID_REGIONS = new Set<string>(Object.values(Region));

const REGION_PANEL_META: Record<
  Region,
  { panelTitle: string; emptyHeading: string; emptyBody: string }
> = {
  [Region.EUROPE]: {
    panelTitle: 'Europe (EUROPE)',
    emptyHeading: 'No Published Europe Programs',
    emptyBody:
      'Contact us directly to arrange a custom European timezone trial session.',
  },
  [Region.ASIA]: {
    panelTitle: 'Asia-Pacific (ASIA)',
    emptyHeading: 'No Published Asia Programs',
    emptyBody:
      'Contact us directly to arrange a custom Asia-Pacific timezone trial session.',
  },
  [Region.GULF]: {
    panelTitle: 'Gulf GCC (GULF)',
    emptyHeading: 'No Published Gulf Programs',
    emptyBody:
      'Contact us directly to arrange a custom Gulf timezone trial session.',
  },
};

export function asQueryString(value: unknown): string {
  if (Array.isArray(value)) {
    const first = value.find((item): item is string => typeof item === 'string');
    return first ? first.trim() : '';
  }
  return typeof value === 'string' ? value.trim() : '';
}

@Public()
@Controller()
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Get()
  @Render('public/home')
  async getHomePage(@CurrentUser() currentUser?: AuthenticatedUser) {
    const stats = await this.publicService.getHomeOverview();
    return {
      pageTitle: 'Research, Academic Help & Online Islamic Teaching',
      activeNav: 'home',
      currentUser: currentUser ?? null,
      stats,
    };
  }

  @Get('research')
  @Render('public/research')
  async getResearchPage(
    @Query() query: Record<string, unknown>,
    @CurrentUser() currentUser?: AuthenticatedUser,
  ) {
    const selectedCategory = asQueryString(query.category);
    const searchQuery = asQueryString(query.q);

    const [articles, categories] = await Promise.all([
      this.publicService.listResearchArticles(
        selectedCategory || undefined,
        searchQuery || undefined,
      ),
      this.publicService.listResearchCategories(),
    ]);

    return {
      pageTitle: 'Research & Articles Publishing',
      activeNav: 'research',
      currentUser: currentUser ?? null,
      articles,
      categories: categories.map((cat) => ({
        name: cat,
        active: cat.toLowerCase() === selectedCategory.toLowerCase(),
      })),
      selectedCategory,
      searchQuery,
      hasFilters: Boolean(selectedCategory || searchQuery),
      isEmpty: articles.length === 0,
    };
  }

  @Get('projects')
  @Render('public/projects')
  async getProjectsPage(
    @Query() query: Record<string, unknown>,
    @CurrentUser() currentUser?: AuthenticatedUser,
  ) {
    const rawTier = asQueryString(query.tier).toUpperCase();
    const selectedTier = VALID_PROJECT_TIERS.has(rawTier)
      ? (rawTier as ProjectTier)
      : undefined;
    const searchQuery = asQueryString(query.q);

    const rawProjects = await this.publicService.listAcademicProjects(
      selectedTier,
      searchQuery || undefined,
    );
    const projects = this.publicService.formatProjectsForView(rawProjects);

    return {
      pageTitle: 'Academic Help — Semester Projects & FYPs',
      activeNav: 'projects',
      currentUser: currentUser ?? null,
      projects,
      selectedTier: selectedTier ?? '',
      isAllTier: !selectedTier,
      isSemesterTier: selectedTier === ProjectTier.SEMESTER_PROJECT,
      isFypTier: selectedTier === ProjectTier.FYP,
      searchQuery,
      hasFilters: Boolean(selectedTier || searchQuery),
      isEmpty: projects.length === 0,
    };
  }

  @Get('islamic-teaching')
  @Render('public/islamic-teaching')
  async getIslamicTeachingPage(
    @Query() query: Record<string, unknown>,
    @CurrentUser() currentUser?: AuthenticatedUser,
  ) {
    const rawRegion = asQueryString(query.region).toUpperCase();
    const activeRegion: Region = VALID_REGIONS.has(rawRegion)
      ? (rawRegion as Region)
      : Region.EUROPE;

    const programs = await this.publicService.listIslamicPrograms();

    const programsByRegion: Record<Region, typeof programs> = {
      [Region.EUROPE]: programs.filter((p) => p.region === Region.EUROPE),
      [Region.ASIA]: programs.filter((p) => p.region === Region.ASIA),
      [Region.GULF]: programs.filter((p) => p.region === Region.GULF),
    };

    const defaultOrder: Region[] = [Region.EUROPE, Region.ASIA, Region.GULF];
    const orderedRegions: Region[] = [
      activeRegion,
      ...defaultOrder.filter((region) => region !== activeRegion),
    ];

    const regionPanels = orderedRegions.map((region) => ({
      region,
      panelTitle: REGION_PANEL_META[region].panelTitle,
      emptyHeading: REGION_PANEL_META[region].emptyHeading,
      emptyBody: REGION_PANEL_META[region].emptyBody,
      programs: programsByRegion[region],
      isActive: region === activeRegion,
    }));

    return {
      pageTitle: 'International Online Islamic Teaching',
      activeNav: 'islamic',
      currentUser: currentUser ?? null,
      programs,
      europePrograms: programsByRegion[Region.EUROPE],
      asiaPrograms: programsByRegion[Region.ASIA],
      gulfPrograms: programsByRegion[Region.GULF],
      regionPanels,
      activeRegion,
      isEuropeActive: activeRegion === Region.EUROPE,
      isAsiaActive: activeRegion === Region.ASIA,
      isGulfActive: activeRegion === Region.GULF,
    };
  }

  @Get('api/public/research')
  async getResearchApi(@Query() query: ResearchQueryDto) {
    return this.publicService.listResearchArticles(query.category, query.q);
  }

  @Get('api/public/projects')
  async getProjectsApi(@Query() query: ProjectsQueryDto) {
    return this.publicService.listAcademicProjects(query.tier, query.q);
  }

  @Get('api/public/islamic-programs')
  async getIslamicProgramsApi(@Query() query: IslamicProgramsQueryDto) {
    return this.publicService.listIslamicPrograms(query.region);
  }
}
