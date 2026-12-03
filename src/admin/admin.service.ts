import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttendanceStatus,
  ClassStatus,
  InquiryRegion,
  InquiryStatus,
  Prisma,
  ProjectTier,
  Region,
  Role,
  ServiceLine,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  AdminInquiryQueryDto,
  AdminMonitoringQueryDto,
} from './dto/admin-query.dto';
import {
  CreateClassDto,
  CreateScheduleDto,
  UpdateClassDto,
  UpdateInquiryStatusDto,
} from './dto/create-class.dto';
import {
  CreateIslamicProgramDto,
  UpdateIslamicProgramDto,
} from './dto/create-islamic-program.dto';
import {
  CreateAcademicProjectDto,
  UpdateAcademicProjectDto,
} from './dto/create-project.dto';
import {
  CreateResearchArticleDto,
  UpdateResearchArticleDto,
} from './dto/create-research.dto';
import { CreateStudentDto, UpdateStudentDto } from './dto/create-student.dto';
import { CreateTutorDto, UpdateTutorDto } from './dto/create-tutor.dto';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  [AttendanceStatus.COMPLETED]: 'Completed',
  [AttendanceStatus.STUDENT_ABSENT]: 'Student Absent',
  [AttendanceStatus.RESCHEDULED]: 'Rescheduled',
  [AttendanceStatus.MISSED]: 'Missed',
};

const ATTENDANCE_BADGES: Record<AttendanceStatus, string> = {
  [AttendanceStatus.COMPLETED]: 'badge--success',
  [AttendanceStatus.STUDENT_ABSENT]: 'badge--warning',
  [AttendanceStatus.RESCHEDULED]: 'badge--info',
  [AttendanceStatus.MISSED]: 'badge--danger',
};

const INQUIRY_STATUS_BADGES: Record<InquiryStatus, string> = {
  [InquiryStatus.NEW]: 'badge--info',
  [InquiryStatus.CONTACTED]: 'badge--warning',
  [InquiryStatus.ARCHIVED]: 'badge--success',
};

export function validateHttpUrl(rawUrl: string, fieldName: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException(
        `${fieldName} must use http or https protocol.`,
      );
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof BadRequestException) {
      throw err;
    }
    throw new BadRequestException(`Invalid ${fieldName} URL.`);
  }
}

export function validateExternalLinks(
  links: Array<{ label: string; url: string }>,
): Array<{ label: string; url: string }> {
  return links.map((link) => ({
    label: link.label.trim(),
    url: validateHttpUrl(link.url, 'externalLinks[].url'),
  }));
}

export function computeAdherenceRate(completed: number, total: number): number {
  if (total === 0) {
    return 0;
  }
  return Math.round((completed / total) * 1000) / 10;
}

function formatUtcDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatUtcDateTime(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function parseToRangeEnd(raw: string): Date {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T23:59:59.999Z`);
  }
  return new Date(trimmed);
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  // ─── Analytics ──────────────────────────────────────────────────────────────

  async getAnalytics() {
    const [
      researchCount,
      projectCount,
      mediaCount,
      activeTutors,
      activeStudents,
      inquiryRows,
      allNotes,
    ] = await this.prisma.$transaction([
      this.prisma.researchArticle.count({ where: { isPublished: true } }),
      this.prisma.academicProject.count({ where: { isPublished: true } }),
      this.prisma.projectMedia.count(),
      this.prisma.tutorProfile.count({ where: { isActive: true } }),
      this.prisma.student.count({ where: { isActive: true } }),
      this.prisma.contactInquiry.findMany({
        select: { serviceLine: true, region: true, status: true },
      }),
      this.prisma.sessionNote.findMany({
        select: { attendanceStatus: true },
      }),
    ]);

    const byServiceLine: Record<ServiceLine, number> = {
      [ServiceLine.RESEARCH]: 0,
      [ServiceLine.ACADEMIC_HELP]: 0,
      [ServiceLine.ISLAMIC_TEACHING]: 0,
      [ServiceLine.GENERAL]: 0,
    };
    const byRegion: Record<InquiryRegion, number> = {
      [InquiryRegion.EUROPE]: 0,
      [InquiryRegion.ASIA]: 0,
      [InquiryRegion.GULF]: 0,
      [InquiryRegion.OTHER]: 0,
    };
    const byStatus: Record<InquiryStatus, number> = {
      [InquiryStatus.NEW]: 0,
      [InquiryStatus.CONTACTED]: 0,
      [InquiryStatus.ARCHIVED]: 0,
    };
    const raw: Record<string, number> = {};

    for (const inq of inquiryRows) {
      byServiceLine[inq.serviceLine] = (byServiceLine[inq.serviceLine] ?? 0) + 1;
      byRegion[inq.region] = (byRegion[inq.region] ?? 0) + 1;
      byStatus[inq.status] = (byStatus[inq.status] ?? 0) + 1;
      const key = `${inq.serviceLine}:${inq.region}:${inq.status}`;
      raw[key] = (raw[key] ?? 0) + 1;
    }

    const totalNotes = allNotes.length;
    const completedCount = allNotes.filter(
      (n) => n.attendanceStatus === AttendanceStatus.COMPLETED,
    ).length;
    const adherenceRatePct = computeAdherenceRate(completedCount, totalNotes);

    return {
      researchArticles: researchCount,
      academicProjects: projectCount,
      projectMedia: mediaCount,
      activeTutors,
      activeStudents,
      totalInquiries: inquiryRows.length,
      adherenceRatePct,
      sessionNoteStats: {
        totalNotes,
        completedCount,
        adherenceRatePct,
      },
      inquiryBreakdown: {
        byServiceLine,
        byRegion,
        byStatus,
        raw,
      },
    };
  }

  // ─── Projects ───────────────────────────────────────────────────────────────

  async listProjects() {
    return this.prisma.academicProject.findMany({
      include: { media: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createProject(
    actor: AuthenticatedUser,
    dto: CreateAcademicProjectDto,
  ) {
    const existing = await this.prisma.academicProject.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) {
      throw new ConflictException(`Slug "${dto.slug}" is already in use.`);
    }
    const project = await this.prisma.academicProject.create({
      data: {
        title: dto.title,
        slug: dto.slug,
        tier: dto.tier,
        domain: dto.domain,
        techStack: dto.techStack,
        summary: dto.summary,
        deliverables: dto.deliverables,
        isPublished: dto.isPublished ?? true,
      },
      include: { media: { orderBy: { sortOrder: 'asc' } } },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_PROJECT',
      entityType: 'AcademicProject',
      entityId: project.id,
      summary: `Created academic project "${project.title}"`,
    });
    return project;
  }

  async updateProject(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateAcademicProjectDto,
  ) {
    const existing = await this.findProjectOrThrow(id);
    if (dto.slug !== undefined && dto.slug !== existing.slug) {
      const conflict = await this.prisma.academicProject.findUnique({
        where: { slug: dto.slug },
      });
      if (conflict) {
        throw new ConflictException(`Slug "${dto.slug}" is already in use.`);
      }
    }
    const updated = await this.prisma.academicProject.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.tier !== undefined && { tier: dto.tier }),
        ...(dto.domain !== undefined && { domain: dto.domain }),
        ...(dto.techStack !== undefined && { techStack: dto.techStack }),
        ...(dto.summary !== undefined && { summary: dto.summary }),
        ...(dto.deliverables !== undefined && {
          deliverables: dto.deliverables,
        }),
        ...(dto.isPublished !== undefined && { isPublished: dto.isPublished }),
      },
      include: { media: { orderBy: { sortOrder: 'asc' } } },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_PROJECT',
      entityType: 'AcademicProject',
      entityId: updated.id,
      summary: `Updated academic project "${updated.title}"`,
    });
    return updated;
  }

  async deleteProject(actor: AuthenticatedUser, id: string) {
    const project = await this.findProjectOrThrow(id);
    await this.prisma.academicProject.delete({ where: { id } });
    for (const media of project.media) {
      await this.storage.deleteFile(media.fileName);
    }
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_PROJECT',
      entityType: 'AcademicProject',
      entityId: id,
      summary: `Deleted academic project "${project.title}"`,
    });
    return { deleted: true };
  }

  async uploadProjectMedia(
    actor: AuthenticatedUser,
    projectId: string,
    file: Express.Multer.File,
    caption?: string,
    sortOrder?: number,
  ) {
    const validated = await this.storage.validateMagicAndSize(file);
    const project = await this.prisma.academicProject.findUnique({
      where: { id: projectId },
    });
    if (!project) {
      await this.storage.deleteFile(validated.fileName);
      throw new NotFoundException('Academic project not found.');
    }

    const resolvedSortOrder =
      sortOrder !== undefined
        ? sortOrder
        : await this.prisma.projectMedia.count({
            where: { academicProjectId: projectId },
          });

    let media;
    try {
      media = await this.prisma.projectMedia.create({
        data: {
          academicProjectId: projectId,
          mediaType: validated.mediaType,
          fileName: validated.fileName,
          originalName: validated.originalName,
          mimeType: validated.mimeType,
          sizeBytes: validated.sizeBytes,
          publicUrl: validated.publicUrl,
          caption: caption?.trim() || null,
          sortOrder: resolvedSortOrder,
        },
      });
    } catch (err) {
      await this.storage.deleteFile(validated.fileName);
      throw err;
    }

    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPLOAD_PROJECT_MEDIA',
      entityType: 'ProjectMedia',
      entityId: media.id,
      summary: `Uploaded ${validated.mediaType.toLowerCase()} "${validated.originalName}" to project "${project.title}"`,
    });
    return media;
  }

  async deleteProjectMedia(
    actor: AuthenticatedUser,
    projectId: string,
    mediaId: string,
  ) {
    await this.findProjectOrThrow(projectId);
    const media = await this.prisma.projectMedia.findFirst({
      where: { id: mediaId, academicProjectId: projectId },
    });
    if (!media) {
      throw new NotFoundException('Media not found.');
    }
    await this.prisma.projectMedia.delete({ where: { id: mediaId } });
    await this.storage.deleteFile(media.fileName);
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_PROJECT_MEDIA',
      entityType: 'ProjectMedia',
      entityId: mediaId,
      summary: `Deleted media "${media.originalName}" from project ${projectId}`,
    });
    return { deleted: true };
  }

  // ─── Research Articles ───────────────────────────────────────────────────────

  async listResearch() {
    return this.prisma.researchArticle.findMany({
      orderBy: { publishedDate: 'desc' },
    });
  }

  async createResearch(
    actor: AuthenticatedUser,
    dto: CreateResearchArticleDto,
  ) {
    const cleanLinks = validateExternalLinks(dto.externalLinks);
    const existing = await this.prisma.researchArticle.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) {
      throw new ConflictException(`Slug "${dto.slug}" is already in use.`);
    }
    const article = await this.prisma.researchArticle.create({
      data: {
        title: dto.title,
        slug: dto.slug,
        category: dto.category,
        authors: dto.authors,
        abstract: dto.abstract,
        publishedDate: new Date(dto.publishedDate),
        externalLinks: cleanLinks as Prisma.InputJsonValue,
        isPublished: dto.isPublished ?? true,
      },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_RESEARCH',
      entityType: 'ResearchArticle',
      entityId: article.id,
      summary: `Created research article "${article.title}"`,
    });
    return article;
  }

  async updateResearch(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateResearchArticleDto,
  ) {
    const existing = await this.findArticleOrThrow(id);
    if (dto.slug !== undefined && dto.slug !== existing.slug) {
      const conflict = await this.prisma.researchArticle.findUnique({
        where: { slug: dto.slug },
      });
      if (conflict) {
        throw new ConflictException(`Slug "${dto.slug}" is already in use.`);
      }
    }
    const cleanLinks =
      dto.externalLinks !== undefined
        ? validateExternalLinks(dto.externalLinks)
        : undefined;

    const updated = await this.prisma.researchArticle.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.authors !== undefined && { authors: dto.authors }),
        ...(dto.abstract !== undefined && { abstract: dto.abstract }),
        ...(dto.publishedDate !== undefined && {
          publishedDate: new Date(dto.publishedDate),
        }),
        ...(cleanLinks !== undefined && {
          externalLinks: cleanLinks as Prisma.InputJsonValue,
        }),
        ...(dto.isPublished !== undefined && { isPublished: dto.isPublished }),
      },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_RESEARCH',
      entityType: 'ResearchArticle',
      entityId: updated.id,
      summary: `Updated research article "${updated.title}"`,
    });
    return updated;
  }

  async deleteResearch(actor: AuthenticatedUser, id: string) {
    const article = await this.findArticleOrThrow(id);
    await this.prisma.researchArticle.delete({ where: { id } });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_RESEARCH',
      entityType: 'ResearchArticle',
      entityId: id,
      summary: `Deleted research article "${article.title}"`,
    });
    return { deleted: true };
  }

  // ─── Islamic Programs ────────────────────────────────────────────────────────

  async listIslamicPrograms() {
    return this.prisma.islamicProgram.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async createIslamicProgram(
    actor: AuthenticatedUser,
    dto: CreateIslamicProgramDto,
  ) {
    const existing = await this.prisma.islamicProgram.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) {
      throw new ConflictException(`Slug "${dto.slug}" is already in use.`);
    }
    const prog = await this.prisma.islamicProgram.create({
      data: {
        title: dto.title,
        slug: dto.slug,
        region: dto.region,
        timezoneWindow: dto.timezoneWindow,
        ageGroup: dto.ageGroup,
        languages: dto.languages,
        curriculumSummary: dto.curriculumSummary,
        trialCtaLabel: dto.trialCtaLabel ?? 'Book Free Trial',
        isPublished: dto.isPublished ?? true,
      },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_ISLAMIC_PROGRAM',
      entityType: 'IslamicProgram',
      entityId: prog.id,
      summary: `Created Islamic program "${prog.title}"`,
    });
    return prog;
  }

  async updateIslamicProgram(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateIslamicProgramDto,
  ) {
    const existing = await this.findProgramOrThrow(id);
    if (dto.slug !== undefined && dto.slug !== existing.slug) {
      const conflict = await this.prisma.islamicProgram.findUnique({
        where: { slug: dto.slug },
      });
      if (conflict) {
        throw new ConflictException(`Slug "${dto.slug}" is already in use.`);
      }
    }
    const updated = await this.prisma.islamicProgram.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.region !== undefined && { region: dto.region }),
        ...(dto.timezoneWindow !== undefined && {
          timezoneWindow: dto.timezoneWindow,
        }),
        ...(dto.ageGroup !== undefined && { ageGroup: dto.ageGroup }),
        ...(dto.languages !== undefined && { languages: dto.languages }),
        ...(dto.curriculumSummary !== undefined && {
          curriculumSummary: dto.curriculumSummary,
        }),
        ...(dto.trialCtaLabel !== undefined && {
          trialCtaLabel: dto.trialCtaLabel,
        }),
        ...(dto.isPublished !== undefined && { isPublished: dto.isPublished }),
      },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_ISLAMIC_PROGRAM',
      entityType: 'IslamicProgram',
      entityId: updated.id,
      summary: `Updated Islamic program "${updated.title}"`,
    });
    return updated;
  }

  // ─── Tutors ──────────────────────────────────────────────────────────────────

  async listTutors() {
    return this.prisma.tutorProfile.findMany({
      include: {
        user: { select: SAFE_USER_SELECT },
        _count: { select: { tuitionClasses: true, sessionNotes: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTutor(actor: AuthenticatedUser, dto: CreateTutorDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      throw new ConflictException(
        `Email "${normalizedEmail}" is already in use.`,
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const profile = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          fullName: dto.fullName,
          role: Role.TUTOR,
          isActive: true,
        },
      });
      return tx.tutorProfile.create({
        data: {
          userId: user.id,
          specialization: dto.specialization,
          bio: dto.bio,
          languages: dto.languages,
          timezone: dto.timezone,
          isActive: true,
        },
        include: {
          user: { select: SAFE_USER_SELECT },
        },
      });
    });

    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_TUTOR',
      entityType: 'TutorProfile',
      entityId: profile.id,
      summary: `Created tutor account "${normalizedEmail}"`,
    });

    return profile;
  }

  async updateTutor(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateTutorDto,
  ) {
    const existing = await this.prisma.tutorProfile.findUnique({
      where: { id },
      include: { user: { select: SAFE_USER_SELECT } },
    });
    if (!existing) {
      throw new NotFoundException('Tutor not found.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.fullName !== undefined || dto.isActive !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(dto.fullName !== undefined && { fullName: dto.fullName }),
            ...(dto.isActive !== undefined && { isActive: dto.isActive }),
          },
        });
      }

      return tx.tutorProfile.update({
        where: { id: existing.id },
        data: {
          ...(dto.specialization !== undefined && {
            specialization: dto.specialization,
          }),
          ...(dto.bio !== undefined && { bio: dto.bio }),
          ...(dto.languages !== undefined && { languages: dto.languages }),
          ...(dto.timezone !== undefined && { timezone: dto.timezone }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
        include: {
          user: { select: SAFE_USER_SELECT },
        },
      });
    });

    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_TUTOR',
      entityType: 'TutorProfile',
      entityId: updated.id,
      summary: `Updated tutor "${updated.user.email}"${dto.isActive !== undefined ? ` (isActive=${dto.isActive})` : ''}`,
    });

    return updated;
  }

  // ─── Students ────────────────────────────────────────────────────────────────

  async listStudents() {
    return this.prisma.student.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async createStudent(actor: AuthenticatedUser, dto: CreateStudentDto) {
    const student = await this.prisma.student.create({
      data: {
        fullName: dto.fullName,
        email: dto.email ?? null,
        guardianContact: dto.guardianContact ?? null,
        country: dto.country,
        region: dto.region,
        timezone: dto.timezone,
        programTrack: dto.programTrack,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_STUDENT',
      entityType: 'Student',
      entityId: student.id,
      summary: `Created student profile "${dto.fullName}"`,
    });
    return student;
  }

  async updateStudent(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateStudentDto,
  ) {
    const existing = await this.prisma.student.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Student not found.');
    }
    const updated = await this.prisma.student.update({
      where: { id },
      data: {
        ...(dto.fullName !== undefined && { fullName: dto.fullName }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.guardianContact !== undefined && {
          guardianContact: dto.guardianContact,
        }),
        ...(dto.country !== undefined && { country: dto.country }),
        ...(dto.region !== undefined && { region: dto.region }),
        ...(dto.timezone !== undefined && { timezone: dto.timezone }),
        ...(dto.programTrack !== undefined && {
          programTrack: dto.programTrack,
        }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_STUDENT',
      entityType: 'Student',
      entityId: id,
      summary: `Updated student "${updated.fullName}"`,
    });
    return updated;
  }

  // ─── Classes & Schedules ─────────────────────────────────────────────────────

  async listClasses() {
    return this.prisma.tuitionClass.findMany({
      include: {
        tutorProfile: {
          include: { user: { select: SAFE_USER_SELECT } },
        },
        enrollments: { include: { student: true } },
        schedules: {
          orderBy: [{ dayOfWeek: 'asc' }, { startTimeUtc: 'asc' }],
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createClass(actor: AuthenticatedUser, dto: CreateClassDto) {
    const meetingUrl = validateHttpUrl(dto.meetingUrl, 'meetingUrl');

    const tutorProfile = await this.prisma.tutorProfile.findUnique({
      where: { id: dto.tutorProfileId },
    });
    if (!tutorProfile) {
      throw new NotFoundException('Tutor profile not found.');
    }

    const uniqueStudentIds = dto.studentIds
      ? Array.from(new Set(dto.studentIds))
      : [];
    if (uniqueStudentIds.length > 0) {
      const foundStudents = await this.prisma.student.findMany({
        where: { id: { in: uniqueStudentIds } },
        select: { id: true },
      });
      if (foundStudents.length !== uniqueStudentIds.length) {
        throw new BadRequestException(
          'One or more specified studentIds do not exist.',
        );
      }
    }

    const cls = await this.prisma.$transaction(async (tx) => {
      const created = await tx.tuitionClass.create({
        data: {
          title: dto.title,
          subject: dto.subject,
          region: dto.region,
          tutorProfileId: dto.tutorProfileId,
          meetingUrl,
          status: dto.status ?? ClassStatus.ACTIVE,
        },
      });

      if (uniqueStudentIds.length > 0) {
        await tx.classEnrollment.createMany({
          data: uniqueStudentIds.map((studentId) => ({
            tuitionClassId: created.id,
            studentId,
            isActive: true,
          })),
          skipDuplicates: true,
        });
      }

      return tx.tuitionClass.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          tutorProfile: {
            include: { user: { select: SAFE_USER_SELECT } },
          },
          enrollments: { include: { student: true } },
          schedules: {
            orderBy: [{ dayOfWeek: 'asc' }, { startTimeUtc: 'asc' }],
          },
        },
      });
    });

    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_CLASS',
      entityType: 'TuitionClass',
      entityId: cls.id,
      summary: `Created class "${cls.title}" (${uniqueStudentIds.length} enrolled)`,
    });
    return cls;
  }

  async updateClass(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateClassDto,
  ) {
    const existing = await this.prisma.tuitionClass.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Class not found.');
    }

    const meetingUrl =
      dto.meetingUrl !== undefined
        ? validateHttpUrl(dto.meetingUrl, 'meetingUrl')
        : undefined;

    if (dto.tutorProfileId !== undefined) {
      const tutorProfile = await this.prisma.tutorProfile.findUnique({
        where: { id: dto.tutorProfileId },
      });
      if (!tutorProfile) {
        throw new NotFoundException('Tutor profile not found.');
      }
    }

    const uniqueStudentIds =
      dto.studentIds !== undefined
        ? Array.from(new Set(dto.studentIds))
        : undefined;

    if (uniqueStudentIds && uniqueStudentIds.length > 0) {
      const foundStudents = await this.prisma.student.findMany({
        where: { id: { in: uniqueStudentIds } },
        select: { id: true },
      });
      if (foundStudents.length !== uniqueStudentIds.length) {
        throw new BadRequestException(
          'One or more specified studentIds do not exist.',
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.tuitionClass.update({
        where: { id },
        data: {
          ...(dto.title !== undefined && { title: dto.title }),
          ...(dto.subject !== undefined && { subject: dto.subject }),
          ...(dto.region !== undefined && { region: dto.region }),
          ...(dto.tutorProfileId !== undefined && {
            tutorProfileId: dto.tutorProfileId,
          }),
          ...(meetingUrl !== undefined && { meetingUrl }),
          ...(dto.status !== undefined && { status: dto.status }),
        },
      });

      if (uniqueStudentIds !== undefined) {
        await tx.classEnrollment.deleteMany({ where: { tuitionClassId: id } });
        if (uniqueStudentIds.length > 0) {
          await tx.classEnrollment.createMany({
            data: uniqueStudentIds.map((studentId) => ({
              tuitionClassId: id,
              studentId,
              isActive: true,
            })),
            skipDuplicates: true,
          });
        }
      }

      return tx.tuitionClass.findUniqueOrThrow({
        where: { id },
        include: {
          tutorProfile: {
            include: { user: { select: SAFE_USER_SELECT } },
          },
          enrollments: { include: { student: true } },
          schedules: {
            orderBy: [{ dayOfWeek: 'asc' }, { startTimeUtc: 'asc' }],
          },
        },
      });
    });

    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_CLASS',
      entityType: 'TuitionClass',
      entityId: id,
      summary: `Updated class "${updated.title}"`,
    });
    return updated;
  }

  async deleteClass(actor: AuthenticatedUser, id: string) {
    const cls = await this.prisma.tuitionClass.findUnique({ where: { id } });
    if (!cls) {
      throw new NotFoundException('Class not found.');
    }
    await this.prisma.tuitionClass.delete({ where: { id } });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_CLASS',
      entityType: 'TuitionClass',
      entityId: id,
      summary: `Deleted class "${cls.title}"`,
    });
    return { deleted: true };
  }

  async createSchedule(
    actor: AuthenticatedUser,
    classId: string,
    dto: CreateScheduleDto,
  ) {
    const cls = await this.prisma.tuitionClass.findUnique({
      where: { id: classId },
    });
    if (!cls) {
      throw new NotFoundException('Class not found.');
    }
    const schedule = await this.prisma.classSchedule.create({
      data: {
        tuitionClassId: classId,
        dayOfWeek: dto.dayOfWeek,
        startTimeUtc: dto.startTimeUtc,
        durationMinutes: dto.durationMinutes,
        tutorTimezone: dto.tutorTimezone,
        studentTimezone: dto.studentTimezone,
        isRecurring: dto.isRecurring ?? true,
        effectiveFrom: new Date(dto.effectiveFrom),
      },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_SCHEDULE',
      entityType: 'ClassSchedule',
      entityId: schedule.id,
      summary: `Added schedule slot to class "${cls.title}" (day=${dto.dayOfWeek}, time=${dto.startTimeUtc})`,
    });
    return schedule;
  }

  // ─── Monitoring ──────────────────────────────────────────────────────────────

  async getMonitoring(query: AdminMonitoringQueryDto) {
    const tutors = await this.prisma.tutorProfile.findMany({
      where: query.tutorProfileId ? { id: query.tutorProfileId } : undefined,
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        tuitionClasses: {
          include: { schedules: { select: { id: true } } },
        },
      },
      orderBy: { user: { fullName: 'asc' } },
    });

    const tutorIds = tutors.map((t) => t.id);
    const tutorUserIds = tutors.map((t) => t.userId);

    const dateFilter =
      query.from || query.to
        ? {
            ...(query.from && { gte: new Date(query.from) }),
            ...(query.to && { lte: parseToRangeEnd(query.to) }),
          }
        : undefined;

    const sessionNotes =
      tutorIds.length === 0
        ? []
        : await this.prisma.sessionNote.findMany({
            where: {
              tutorProfileId: { in: tutorIds },
              ...(query.attendanceStatus && {
                attendanceStatus: query.attendanceStatus,
              }),
              ...(dateFilter && { sessionDate: dateFilter }),
            },
            include: {
              tutorProfile: {
                include: {
                  user: { select: { id: true, fullName: true, email: true } },
                },
              },
              tuitionClass: { select: { id: true, title: true } },
            },
            orderBy: { sessionDate: 'desc' },
          });

    const noteIds = sessionNotes.map((n) => n.id);

    let auditWhere: Prisma.AuditLogWhereInput | undefined;
    if (query.tutorProfileId) {
      const orClauses: Prisma.AuditLogWhereInput[] = [
        { entityType: 'TutorProfile', entityId: query.tutorProfileId },
      ];
      if (tutorUserIds.length > 0) {
        orClauses.push({ actorUserId: { in: tutorUserIds } });
      }
      if (noteIds.length > 0) {
        orClauses.push({
          entityType: 'SessionNote',
          entityId: { in: noteIds },
        });
      }
      auditWhere = {
        OR: orClauses,
        ...(dateFilter && { createdAt: dateFilter }),
      };
    } else if (dateFilter) {
      auditWhere = { createdAt: dateFilter };
    }

    const auditLogs = await this.prisma.auditLog.findMany({
      where: auditWhere,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const adherenceByTutor = tutors.map((tutor) => {
      const tutorNotes = sessionNotes.filter(
        (n) => n.tutorProfileId === tutor.id,
      );
      const totalNotes = tutorNotes.length;
      const completedCount = tutorNotes.filter(
        (n) => n.attendanceStatus === AttendanceStatus.COMPLETED,
      ).length;
      const studentAbsentCount = tutorNotes.filter(
        (n) => n.attendanceStatus === AttendanceStatus.STUDENT_ABSENT,
      ).length;
      const rescheduledCount = tutorNotes.filter(
        (n) => n.attendanceStatus === AttendanceStatus.RESCHEDULED,
      ).length;
      const missedCount = tutorNotes.filter(
        (n) => n.attendanceStatus === AttendanceStatus.MISSED,
      ).length;
      const assignedClassesCount = tutor.tuitionClasses.length;
      const expectedWeeklySlots = tutor.tuitionClasses.reduce(
        (sum, cls) => sum + cls.schedules.length,
        0,
      );
      const lastSessionDate =
        tutorNotes.length > 0 ? tutorNotes[0].sessionDate : null;

      return {
        tutorProfileId: tutor.id,
        tutorName: tutor.user.fullName,
        tutorEmail: tutor.user.email,
        isActive: tutor.isActive,
        assignedClassesCount,
        expectedWeeklySlots,
        totalNotes,
        completedCount,
        studentAbsentCount,
        rescheduledCount,
        missedCount,
        adherenceRatePct: computeAdherenceRate(completedCount, totalNotes),
        lastSessionDate,
      };
    });

    return { adherenceByTutor, sessionNotes, auditLogs };
  }

  // ─── Inquiries ───────────────────────────────────────────────────────────────

  async listInquiries(query: AdminInquiryQueryDto) {
    return this.prisma.contactInquiry.findMany({
      where: {
        ...(query.serviceLine && { serviceLine: query.serviceLine }),
        ...(query.region && { region: query.region }),
        ...(query.status && { status: query.status }),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateInquiryStatus(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateInquiryStatusDto,
  ) {
    const inquiry = await this.prisma.contactInquiry.findUnique({
      where: { id },
    });
    if (!inquiry) {
      throw new NotFoundException('Inquiry not found.');
    }
    const updated = await this.prisma.contactInquiry.update({
      where: { id },
      data: { status: dto.status },
    });
    await this.audit.log({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_INQUIRY_STATUS',
      entityType: 'ContactInquiry',
      entityId: id,
      summary: `Updated inquiry status to "${dto.status}" for "${inquiry.fullName}"`,
    });
    return updated;
  }

  // ─── SSR View Model ──────────────────────────────────────────────────────────

  async getAdminDashboardViewModel(currentUser: AuthenticatedUser) {
    const [
      analytics,
      projects,
      research,
      programs,
      tutors,
      students,
      classes,
      inquiries,
      monitoring,
    ] = await Promise.all([
      this.getAnalytics(),
      this.listProjects(),
      this.listResearch(),
      this.listIslamicPrograms(),
      this.listTutors(),
      this.listStudents(),
      this.listClasses(),
      this.listInquiries({}),
      this.getMonitoring({}),
    ]);

    return {
      pageTitle: 'Admin Portal – GENZ',
      activeNav: 'admin',
      currentUser,
      analytics,
      projects: projects.map((p) => ({
        ...p,
        techStackJoined: p.techStack.join(', '),
        tierLabel:
          p.tier === ProjectTier.FYP ? 'Final Year Project' : 'Semester Project',
        mediaCount: p.media.length,
        media: p.media.map((m) => ({
          ...m,
          isImage: m.mediaType === 'IMAGE',
          isVideo: m.mediaType === 'VIDEO',
        })),
      })),
      research: research.map((r) => ({
        ...r,
        publishedDateFormatted: formatUtcDate(r.publishedDate),
        publishedDateInput: r.publishedDate.toISOString().slice(0, 10),
        externalLinksList: Array.isArray(r.externalLinks)
          ? r.externalLinks
          : [],
        externalLinksJson: JSON.stringify(r.externalLinks ?? []),
      })),
      programs: programs.map((prog) => ({
        ...prog,
        languagesJoined: prog.languages.join(', '),
      })),
      tutors: tutors.map((t) => ({
        ...t,
        languagesJoined: t.languages.join(', '),
        classesCount: t._count.tuitionClasses,
        notesCount: t._count.sessionNotes,
      })),
      students,
      classes: classes.map((c) => ({
        ...c,
        tutorName: c.tutorProfile.user.fullName,
        enrolledStudentsCount: c.enrollments.length,
        enrolledStudentIdsJoined: c.enrollments
          .map((e) => e.studentId)
          .join(','),
        schedulesCount: c.schedules.length,
        schedulesFormatted: c.schedules.map((s) => ({
          ...s,
          dayName: DAY_NAMES[s.dayOfWeek] ?? `Day ${s.dayOfWeek}`,
        })),
      })),
      inquiries: inquiries.map((inq) => ({
        ...inq,
        createdAtFormatted: formatUtcDateTime(inq.createdAt),
        statusBadgeClass: INQUIRY_STATUS_BADGES[inq.status] ?? 'badge--info',
      })),
      monitoring: {
        adherenceByTutor: monitoring.adherenceByTutor.map((a) => ({
          ...a,
          lastSessionDateFormatted: a.lastSessionDate
            ? formatUtcDate(a.lastSessionDate)
            : 'No sessions yet',
        })),
        sessionNotes: monitoring.sessionNotes.map((n) => ({
          ...n,
          tutorName: n.tutorProfile.user.fullName,
          classTitle: n.tuitionClass.title,
          sessionDateFormatted: formatUtcDate(n.sessionDate),
          attendanceLabel:
            ATTENDANCE_LABELS[n.attendanceStatus] ?? n.attendanceStatus,
          attendanceBadgeClass:
            ATTENDANCE_BADGES[n.attendanceStatus] ?? 'badge--info',
        })),
        auditLogs: monitoring.auditLogs.map((log) => ({
          ...log,
          createdAtFormatted: formatUtcDateTime(log.createdAt),
        })),
      },
      enums: {
        projectTiers: Object.values(ProjectTier),
        regions: Object.values(Region),
        inquiryRegions: Object.values(InquiryRegion),
        serviceLines: Object.values(ServiceLine),
        inquiryStatuses: Object.values(InquiryStatus),
        classStatuses: Object.values(ClassStatus),
        attendanceStatuses: Object.values(AttendanceStatus).map((value) => ({
          value,
          label: ATTENDANCE_LABELS[value],
        })),
        daysOfWeek: DAY_NAMES.map((label, index) => ({
          value: index,
          label,
        })),
      },
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  private async findProjectOrThrow(id: string) {
    const project = await this.prisma.academicProject.findUnique({
      where: { id },
      include: { media: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!project) {
      throw new NotFoundException('Academic project not found.');
    }
    return project;
  }

  private async findArticleOrThrow(id: string) {
    const article = await this.prisma.researchArticle.findUnique({
      where: { id },
    });
    if (!article) {
      throw new NotFoundException('Research article not found.');
    }
    return article;
  }

  private async findProgramOrThrow(id: string) {
    const prog = await this.prisma.islamicProgram.findUnique({
      where: { id },
    });
    if (!prog) {
      throw new NotFoundException('Islamic program not found.');
    }
    return prog;
  }
}
