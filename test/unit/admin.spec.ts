import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import {
  AttendanceStatus,
  ClassStatus,
  InquiryRegion,
  InquiryStatus,
  MediaType,
  ProjectTier,
  Region,
  Role,
  ServiceLine,
} from '@prisma/client';
import {
  AdminService,
  computeAdherenceRate,
  validateExternalLinks,
  validateHttpUrl,
} from '../../src/admin/admin.service';
import {
  AdminInquiryQueryDto,
  AdminMonitoringQueryDto,
} from '../../src/admin/dto/admin-query.dto';
import {
  CreateClassDto,
  CreateScheduleDto,
  UpdateClassDto,
  UpdateInquiryStatusDto,
} from '../../src/admin/dto/create-class.dto';
import { UpdateIslamicProgramDto } from '../../src/admin/dto/create-islamic-program.dto';
import {
  UpdateAcademicProjectDto,
  UploadProjectMediaDto,
} from '../../src/admin/dto/create-project.dto';
import {
  CreateResearchArticleDto,
  UpdateResearchArticleDto,
} from '../../src/admin/dto/create-research.dto';
import {
  CreateStudentDto,
  UpdateStudentDto,
} from '../../src/admin/dto/create-student.dto';
import {
  CreateTutorDto,
  UpdateTutorDto,
} from '../../src/admin/dto/create-tutor.dto';
import { AuditService } from '../../src/audit/audit.service';
import { AuthenticatedUser } from '../../src/common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../src/prisma/prisma.service';
import { StorageService } from '../../src/storage/storage.service';

describe('M5 AdminModule Unit Tests', () => {
  const adminActor: AuthenticatedUser = {
    id: 'user-admin-1',
    email: 'admin@genz.test',
    fullName: 'GENZ Admin',
    role: Role.ADMIN,
    tutorProfileId: null,
  };

  describe('Helpers: computeAdherenceRate, validateHttpUrl, validateExternalLinks', () => {
    it('computes rounded adherence percentage and handles zero total notes', () => {
      expect(computeAdherenceRate(0, 0)).toBe(0);
      expect(computeAdherenceRate(0, 3)).toBe(0);
      expect(computeAdherenceRate(2, 3)).toBe(66.7);
      expect(computeAdherenceRate(4, 4)).toBe(100);
    });

    it('accepts only http/https URLs and rejects unsafe schemes', () => {
      expect(validateHttpUrl('https://meet.google.com/abc', 'meetingUrl')).toBe(
        'https://meet.google.com/abc',
      );
      expect(() =>
        validateHttpUrl('javascript:alert(1)', 'meetingUrl'),
      ).toThrow(BadRequestException);
      expect(() =>
        validateHttpUrl('data:text/html,xss', 'meetingUrl'),
      ).toThrow(BadRequestException);
      expect(() =>
        validateExternalLinks([
          { label: 'Bad', url: 'ftp://example.org/file' },
        ]),
      ).toThrow(BadRequestException);
    });
  });

  describe('Admin DTO ValidationPipe Boundaries', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    it('validates CreateTutorDto languages array and normalizes email', async () => {
      const valid = await pipe.transform(
        {
          email: '  NewTutor@GENZ.Test ',
          password: 'Password@123',
          fullName: 'Ustadh Zayd',
          specialization: 'Tajweed',
          bio: 'Experienced Tajweed teacher.',
          languages: ['English', 'Arabic'],
          timezone: 'Europe/London',
        },
        { type: 'body', metatype: CreateTutorDto },
      );

      expect(valid.email).toBe('newtutor@genz.test');
      expect(valid.languages).toEqual(['English', 'Arabic']);

      await expect(
        pipe.transform(
          {
            email: 'bad@genz.test',
            password: 'Password@123',
            fullName: 'Ustadh Zayd',
            specialization: 'Tajweed',
            bio: 'Experienced Tajweed teacher.',
            languages: [],
            timezone: 'Europe/London',
          },
          { type: 'body', metatype: CreateTutorDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts isActive on CreateStudentDto and trims empty optional email', async () => {
      const valid = await pipe.transform(
        {
          fullName: 'Layla Student',
          email: '   ',
          country: 'United Kingdom',
          region: Region.EUROPE,
          timezone: 'Europe/London',
          programTrack: 'Tajweed',
          isActive: true,
        },
        { type: 'body', metatype: CreateStudentDto },
      );

      expect(valid.email).toBeUndefined();
      expect(valid.isActive).toBe(true);
    });

    it('validates CreateClassDto studentIds and rejects unsafe meetingUrl', async () => {
      const valid = await pipe.transform(
        {
          title: 'Arabic Grammar',
          subject: 'Arabic',
          region: Region.GULF,
          tutorProfileId: 'seed-tutor-profile-1',
          meetingUrl: 'https://meet.google.com/genz-arabic',
          studentIds: ['seed-student-3'],
          status: ClassStatus.ACTIVE,
        },
        { type: 'body', metatype: CreateClassDto },
      );
      expect(valid.studentIds).toEqual(['seed-student-3']);

      await expect(
        pipe.transform(
          {
            title: 'Bad URL Class',
            subject: 'Arabic',
            region: Region.GULF,
            tutorProfileId: 'seed-tutor-profile-1',
            meetingUrl: 'javascript:alert(1)',
          },
          { type: 'body', metatype: CreateClassDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces CreateScheduleDto bounds (dayOfWeek 0..6, durationMinutes 15..240, valid HH:mm, ISO date)', async () => {
      const valid = await pipe.transform(
        {
          dayOfWeek: 6,
          startTimeUtc: '23:59',
          durationMinutes: 240,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Europe/London',
          effectiveFrom: '2026-11-01T00:00:00.000Z',
        },
        { type: 'body', metatype: CreateScheduleDto },
      );
      expect(valid.durationMinutes).toBe(240);

      for (const badPayload of [
        {
          dayOfWeek: -1,
          startTimeUtc: '17:00',
          durationMinutes: 60,
          tutorTimezone: 'UTC',
          studentTimezone: 'UTC',
          effectiveFrom: '2026-11-01',
        },
        {
          dayOfWeek: 7,
          startTimeUtc: '17:00',
          durationMinutes: 60,
          tutorTimezone: 'UTC',
          studentTimezone: 'UTC',
          effectiveFrom: '2026-11-01',
        },
        {
          dayOfWeek: 1,
          startTimeUtc: '17:00',
          durationMinutes: 5,
          tutorTimezone: 'UTC',
          studentTimezone: 'UTC',
          effectiveFrom: '2026-11-01',
        },
        {
          dayOfWeek: 1,
          startTimeUtc: '17:00',
          durationMinutes: 300,
          tutorTimezone: 'UTC',
          studentTimezone: 'UTC',
          effectiveFrom: '2026-11-01',
        },
        {
          dayOfWeek: 1,
          startTimeUtc: '25:99',
          durationMinutes: 60,
          tutorTimezone: 'UTC',
          studentTimezone: 'UTC',
          effectiveFrom: '2026-11-01',
        },
        {
          dayOfWeek: 1,
          startTimeUtc: '17:00',
          durationMinutes: 60,
          tutorTimezone: 'UTC',
          studentTimezone: 'UTC',
          effectiveFrom: 'not-a-date',
        },
      ]) {
        await expect(
          pipe.transform(badPayload, {
            type: 'body',
            metatype: CreateScheduleDto,
          }),
        ).rejects.toThrow(BadRequestException);
      }
    });

    it('validates nested ExternalLinkDto and publishedDate on CreateResearchArticleDto', async () => {
      const valid = await pipe.transform(
        {
          slug: 'valid-research',
          title: 'Formal Verification',
          category: 'Distributed Systems',
          authors: 'GENZ Lab',
          abstract: 'Detailed formal analysis of consensus safety.',
          publishedDate: '2026-10-15T00:00:00.000Z',
          externalLinks: [{ label: 'PDF', url: 'https://arxiv.org/abs/1' }],
        },
        { type: 'body', metatype: CreateResearchArticleDto },
      );
      expect(valid.externalLinks).toHaveLength(1);

      await expect(
        pipe.transform(
          {
            slug: 'bad-research',
            title: 'XSS Link',
            category: 'Security',
            authors: 'Tester',
            abstract: 'Testing nested external link validation.',
            publishedDate: '2026-10-15',
            externalLinks: [{ label: 'XSS', url: 'javascript:alert(1)' }],
          },
          { type: 'body', metatype: CreateResearchArticleDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('validates UpdateInquiryStatusDto, UploadProjectMediaDto, and single-char Update*Dto fields', async () => {
      await expect(
        pipe.transform(
          { status: 'CLOSED_INVALID' },
          { type: 'body', metatype: UpdateInquiryStatusDto },
        ),
      ).rejects.toThrow(BadRequestException);

      const okStatus = await pipe.transform(
        { status: InquiryStatus.ARCHIVED },
        { type: 'body', metatype: UpdateInquiryStatusDto },
      );
      expect(okStatus.status).toBe(InquiryStatus.ARCHIVED);

      const mediaMeta = await pipe.transform(
        { caption: '  Preview  ', sortOrder: '2' },
        { type: 'body', metatype: UploadProjectMediaDto },
      );
      expect(mediaMeta).toEqual({ caption: 'Preview', sortOrder: 2 });

      await expect(
        pipe.transform(
          { title: 'X' },
          { type: 'body', metatype: UpdateAcademicProjectDto },
        ),
      ).resolves.toMatchObject({ title: 'X' });
      await expect(
        pipe.transform(
          { title: 'X' },
          { type: 'body', metatype: UpdateResearchArticleDto },
        ),
      ).resolves.toMatchObject({ title: 'X' });
      await expect(
        pipe.transform(
          { title: 'X' },
          { type: 'body', metatype: UpdateIslamicProgramDto },
        ),
      ).resolves.toMatchObject({ title: 'X' });
      await expect(
        pipe.transform(
          { specialization: 'X' },
          { type: 'body', metatype: UpdateTutorDto },
        ),
      ).resolves.toMatchObject({ specialization: 'X' });
      await expect(
        pipe.transform(
          { fullName: 'X' },
          { type: 'body', metatype: UpdateStudentDto },
        ),
      ).resolves.toMatchObject({ fullName: 'X' });
      await expect(
        pipe.transform(
          { title: 'X' },
          { type: 'body', metatype: UpdateClassDto },
        ),
      ).resolves.toMatchObject({ title: 'X' });
    });

    it('validates AdminMonitoringQueryDto and AdminInquiryQueryDto enums and dates', async () => {
      const monQuery = await pipe.transform(
        {
          tutorProfileId: 'seed-tutor-profile-1',
          attendanceStatus: AttendanceStatus.STUDENT_ABSENT,
          from: '2026-01-01',
          to: '2026-12-31',
        },
        { type: 'query', metatype: AdminMonitoringQueryDto },
      );
      expect(monQuery.attendanceStatus).toBe(AttendanceStatus.STUDENT_ABSENT);

      await expect(
        pipe.transform(
          { attendanceStatus: 'ABSENT' },
          { type: 'query', metatype: AdminMonitoringQueryDto },
        ),
      ).rejects.toThrow(BadRequestException);

      const inqQuery = await pipe.transform(
        {
          serviceLine: ServiceLine.ISLAMIC_TEACHING,
          region: InquiryRegion.GULF,
          status: InquiryStatus.NEW,
        },
        { type: 'query', metatype: AdminInquiryQueryDto },
      );
      expect(inqQuery.serviceLine).toBe(ServiceLine.ISLAMIC_TEACHING);
    });
  });

  describe('AdminService Behavior', () => {
    let service: AdminService;
    let prismaMock: {
      $transaction: jest.Mock;
      user: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
      tutorProfile: {
        findMany: jest.Mock;
        findUnique: jest.Mock;
        create: jest.Mock;
        update: jest.Mock;
        count: jest.Mock;
      };
      student: {
        findMany: jest.Mock;
        findUnique: jest.Mock;
        create: jest.Mock;
        update: jest.Mock;
        count: jest.Mock;
      };
      tuitionClass: {
        findMany: jest.Mock;
        findUnique: jest.Mock;
        findUniqueOrThrow: jest.Mock;
        create: jest.Mock;
        update: jest.Mock;
        delete: jest.Mock;
      };
      classEnrollment: { createMany: jest.Mock; deleteMany: jest.Mock };
      academicProject: {
        findUnique: jest.Mock;
        delete: jest.Mock;
        count: jest.Mock;
      };
      projectMedia: {
        count: jest.Mock;
        create: jest.Mock;
        findFirst: jest.Mock;
        delete: jest.Mock;
      };
      researchArticle: { count: jest.Mock };
      contactInquiry: { findMany: jest.Mock };
      sessionNote: { findMany: jest.Mock };
      auditLog: { findMany: jest.Mock };
    };
    let auditMock: { log: jest.Mock };
    let storageMock: {
      validateMagicAndSize: jest.Mock;
      deleteFile: jest.Mock;
    };

    beforeEach(() => {
      prismaMock = {
        $transaction: jest.fn((arg: unknown) => {
          if (typeof arg === 'function') {
            return (arg as (tx: unknown) => unknown)(prismaMock);
          }
          return Promise.all(arg as Array<Promise<unknown>>);
        }),
        user: {
          findUnique: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
        },
        tutorProfile: {
          findMany: jest.fn(),
          findUnique: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
          count: jest.fn(),
        },
        student: {
          findMany: jest.fn(),
          findUnique: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
          count: jest.fn(),
        },
        tuitionClass: {
          findMany: jest.fn(),
          findUnique: jest.fn(),
          findUniqueOrThrow: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
          delete: jest.fn(),
        },
        classEnrollment: {
          createMany: jest.fn(),
          deleteMany: jest.fn(),
        },
        academicProject: {
          findUnique: jest.fn(),
          delete: jest.fn(),
          count: jest.fn(),
        },
        projectMedia: {
          count: jest.fn(),
          create: jest.fn(),
          findFirst: jest.fn(),
          delete: jest.fn(),
        },
        researchArticle: { count: jest.fn() },
        contactInquiry: { findMany: jest.fn() },
        sessionNote: { findMany: jest.fn() },
        auditLog: { findMany: jest.fn() },
      };

      auditMock = { log: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
      storageMock = {
        validateMagicAndSize: jest.fn(),
        deleteFile: jest.fn().mockResolvedValue(undefined),
      };

      service = new AdminService(
        prismaMock as unknown as PrismaService,
        auditMock as unknown as AuditService,
        storageMock as unknown as StorageService,
      );
    });

    it('uploadProjectMedia validates magic/size and cleans up file if project is 404', async () => {
      storageMock.validateMagicAndSize.mockResolvedValue({
        mediaType: MediaType.IMAGE,
        fileName: '11111111-1111-4111-8111-111111111111.png',
        originalName: 'demo.png',
        mimeType: 'image/png',
        sizeBytes: 128,
        publicUrl:
          '/uploads/projects/11111111-1111-4111-8111-111111111111.png',
      });
      prismaMock.academicProject.findUnique.mockResolvedValue(null);

      await expect(
        service.uploadProjectMedia(
          adminActor,
          'missing-project',
          {} as Express.Multer.File,
          'Caption',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(storageMock.validateMagicAndSize).toHaveBeenCalledTimes(1);
      expect(storageMock.deleteFile).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111.png',
      );
    });

    it('deleteProject deletes DB record and unlinks attached media files on disk', async () => {
      prismaMock.academicProject.findUnique.mockResolvedValue({
        id: 'proj-1',
        title: 'Demo',
        media: [{ fileName: 'a.png' }, { fileName: 'b.mp4' }],
      });
      prismaMock.academicProject.delete.mockResolvedValue({ id: 'proj-1' });

      const res = await service.deleteProject(adminActor, 'proj-1');
      expect(res).toEqual({ deleted: true });
      expect(prismaMock.academicProject.delete).toHaveBeenCalledWith({
        where: { id: 'proj-1' },
      });
      expect(storageMock.deleteFile).toHaveBeenCalledWith('a.png');
      expect(storageMock.deleteFile).toHaveBeenCalledWith('b.mp4');
    });

    it('createTutor throws 409 Conflict on duplicate email and returns TutorProfile without passwordHash', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce({ id: 'existing-user' });
      await expect(
        service.createTutor(adminActor, {
          email: 'tutor1@genz.test',
          password: 'Password@123',
          fullName: 'Duplicate',
          specialization: 'Tajweed',
          bio: 'Bio',
          languages: ['English'],
          timezone: 'UTC',
        }),
      ).rejects.toThrow(ConflictException);

      prismaMock.user.findUnique.mockResolvedValueOnce(null);
      prismaMock.user.create.mockResolvedValue({
        id: 'user-2',
        email: 'new@genz.test',
        fullName: 'New Tutor',
        role: Role.TUTOR,
        isActive: true,
      });
      prismaMock.tutorProfile.create.mockResolvedValue({
        id: 'profile-2',
        userId: 'user-2',
        specialization: 'Hifz',
        bio: 'Bio',
        languages: ['English', 'Arabic'],
        timezone: 'Asia/Karachi',
        isActive: true,
        user: {
          id: 'user-2',
          email: 'new@genz.test',
          fullName: 'New Tutor',
          role: Role.TUTOR,
          isActive: true,
        },
      });

      const created = await service.createTutor(adminActor, {
        email: '  NEW@genz.test ',
        password: 'Password@123',
        fullName: 'New Tutor',
        specialization: 'Hifz',
        bio: 'Bio',
        languages: ['English', 'Arabic'],
        timezone: 'Asia/Karachi',
      });

      expect(created.id).toBe('profile-2');
      expect(JSON.stringify(created)).not.toContain('passwordHash');
      expect(auditMock.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CREATE_TUTOR',
          entityType: 'TutorProfile',
          entityId: 'profile-2',
        }),
      );
    });

    it('updateTutor updates User and TutorProfile atomically by tutorProfileId', async () => {
      prismaMock.tutorProfile.findUnique.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-1',
        user: { email: 'tutor1@genz.test' },
      });
      prismaMock.user.update.mockResolvedValue({ id: 'user-1', isActive: false });
      prismaMock.tutorProfile.update.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-1',
        isActive: false,
        user: {
          id: 'user-1',
          email: 'tutor1@genz.test',
          fullName: 'Tutor 1',
          role: Role.TUTOR,
          isActive: false,
        },
      });

      const updated = await service.updateTutor(adminActor, 'profile-1', {
        isActive: false,
      });
      expect(updated.isActive).toBe(false);
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { isActive: false },
      });
      expect(prismaMock.tutorProfile.update).toHaveBeenCalled();
    });

    it('getAnalytics exposes top-level adherenceRatePct and structured inquiryBreakdown', async () => {
      prismaMock.researchArticle.count.mockResolvedValue(4);
      prismaMock.academicProject.count.mockResolvedValue(4);
      prismaMock.projectMedia.count.mockResolvedValue(6);
      prismaMock.tutorProfile.count.mockResolvedValue(2);
      prismaMock.student.count.mockResolvedValue(4);
      prismaMock.contactInquiry.findMany.mockResolvedValue([
        {
          serviceLine: ServiceLine.RESEARCH,
          region: InquiryRegion.EUROPE,
          status: InquiryStatus.NEW,
        },
        {
          serviceLine: ServiceLine.ISLAMIC_TEACHING,
          region: InquiryRegion.GULF,
          status: InquiryStatus.CONTACTED,
        },
      ]);
      prismaMock.sessionNote.findMany.mockResolvedValue([
        { attendanceStatus: AttendanceStatus.COMPLETED },
        { attendanceStatus: AttendanceStatus.MISSED },
      ]);

      const analytics = await service.getAnalytics();
      expect(analytics.adherenceRatePct).toBe(50);
      expect(analytics.researchArticles).toBe(4);
      expect(analytics.academicProjects).toBe(4);
      expect(analytics.totalInquiries).toBe(2);
      expect(analytics.inquiryBreakdown.byServiceLine.RESEARCH).toBe(1);
      expect(analytics.inquiryBreakdown.byServiceLine.ISLAMIC_TEACHING).toBe(1);
    });

    it('getMonitoring computes adherenceByTutor with per-status breakdown', async () => {
      const now = new Date('2026-11-28T17:00:00.000Z');
      prismaMock.tutorProfile.findMany.mockResolvedValue([
        {
          id: 'seed-tutor-profile-1',
          userId: 'user-tutor-1',
          isActive: true,
          user: {
            id: 'user-tutor-1',
            fullName: 'Dr. Tariq Mahmood',
            email: 'tutor1@genz.test',
          },
          tuitionClasses: [
            { id: 'c1', schedules: [{ id: 's1' }, { id: 's2' }] },
          ],
        },
      ]);
      prismaMock.sessionNote.findMany.mockResolvedValue([
        {
          id: 'n1',
          tutorProfileId: 'seed-tutor-profile-1',
          attendanceStatus: AttendanceStatus.COMPLETED,
          sessionDate: now,
          tutorProfile: { user: { fullName: 'Dr. Tariq Mahmood', email: 'tutor1@genz.test' } },
          tuitionClass: { id: 'c1', title: 'Tajweed' },
        },
        {
          id: 'n2',
          tutorProfileId: 'seed-tutor-profile-1',
          attendanceStatus: AttendanceStatus.STUDENT_ABSENT,
          sessionDate: now,
          tutorProfile: { user: { fullName: 'Dr. Tariq Mahmood', email: 'tutor1@genz.test' } },
          tuitionClass: { id: 'c1', title: 'Tajweed' },
        },
      ]);
      prismaMock.auditLog.findMany.mockResolvedValue([]);

      const mon = await service.getMonitoring({});
      expect(mon.adherenceByTutor).toHaveLength(1);
      expect(mon.adherenceByTutor[0]).toMatchObject({
        tutorProfileId: 'seed-tutor-profile-1',
        tutorName: 'Dr. Tariq Mahmood',
        assignedClassesCount: 1,
        expectedWeeklySlots: 2,
        totalNotes: 2,
        completedCount: 1,
        studentAbsentCount: 1,
        rescheduledCount: 0,
        missedCount: 0,
        adherenceRatePct: 50,
      });
    });
  });
});
