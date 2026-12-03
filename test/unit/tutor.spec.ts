import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { AttendanceStatus, ClassStatus, Region, Role } from '@prisma/client';
import { AuditService } from '../../src/audit/audit.service';
import { AuthenticatedUser } from '../../src/common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  CreateSessionNoteDto,
  parseSessionDateStrict,
} from '../../src/tutor/dto/create-session-note.dto';
import { UpdateSessionNoteDto } from '../../src/tutor/dto/update-session-note.dto';
import { sanitizeMeetingUrl, TutorService } from '../../src/tutor/tutor.service';

describe('M4 TutorModule Unit Tests', () => {
  const tutor1: AuthenticatedUser = {
    id: 'user-tutor-1',
    email: 'tutor1@genz.test',
    fullName: 'Ustadh Ahmad',
    role: Role.TUTOR,
    tutorProfileId: 'seed-tutor-profile-1',
  };

  const tutorNoProfile: AuthenticatedUser = {
    id: 'user-tutor-0',
    email: 'noprofile@genz.test',
    fullName: 'No Profile Tutor',
    role: Role.TUTOR,
    tutorProfileId: null,
  };

  const adminUser: AuthenticatedUser = {
    id: 'user-admin-1',
    email: 'admin@genz.test',
    fullName: 'GENZ Admin',
    role: Role.ADMIN,
    tutorProfileId: null,
  };

  describe('sanitizeMeetingUrl', () => {
    it('allows only http and https URLs and rejects unsafe protocols', () => {
      expect(sanitizeMeetingUrl('https://meet.google.com/genz-tajweed-eu')).toBe(
        'https://meet.google.com/genz-tajweed-eu',
      );
      expect(sanitizeMeetingUrl('  http://localhost:8080/room  ')).toBe(
        'http://localhost:8080/room',
      );
      expect(sanitizeMeetingUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizeMeetingUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(sanitizeMeetingUrl('vbscript:msgbox(1)')).toBeNull();
      expect(sanitizeMeetingUrl('ftp://files.example.com/room')).toBeNull();
      expect(sanitizeMeetingUrl('not a valid url')).toBeNull();
      expect(sanitizeMeetingUrl('')).toBeNull();
      expect(sanitizeMeetingUrl(null)).toBeNull();
    });
  });

  describe('parseSessionDateStrict & SessionNote DTO ValidationPipe', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    it('accepts YYYY-MM-DD, YYYY-MM-DDTHH:mm, and full ISO-8601 dates and rejects invalid dates', () => {
      expect(parseSessionDateStrict('2026-11-28')?.toISOString()).toBe(
        '2026-11-28T00:00:00.000Z',
      );
      expect(parseSessionDateStrict('2026-11-28T17:00')?.toISOString()).toBe(
        '2026-11-28T17:00:00.000Z',
      );
      expect(
        parseSessionDateStrict('2026-11-28T17:00:00.000Z')?.toISOString(),
      ).toBe('2026-11-28T17:00:00.000Z');
      expect(parseSessionDateStrict('2026-02-30')).toBeNull();
      expect(parseSessionDateStrict('2026-13-01')).toBeNull();
      expect(parseSessionDateStrict('not-a-date')).toBeNull();
    });

    it('validates CreateSessionNoteDto and rejects non-whitelisted properties', async () => {
      const valid = await pipe.transform(
        {
          tuitionClassId: 'seed-class-1',
          sessionDate: '2026-11-28T17:00',
          attendanceStatus: AttendanceStatus.COMPLETED,
          topicsCovered: 'Madd rules and Surah Al-Mulk',
          homework: 'Revise verses 1-10',
          notes: 'Strong progress across both students.',
        },
        { type: 'body', metatype: CreateSessionNoteDto },
      );

      expect(valid).toMatchObject({
        tuitionClassId: 'seed-class-1',
        sessionDate: '2026-11-28T17:00',
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Madd rules and Surah Al-Mulk',
        homework: 'Revise verses 1-10',
        notes: 'Strong progress across both students.',
      });

      await expect(
        pipe.transform(
          {
            tuitionClassId: 'seed-class-1',
            tutorProfileId: 'seed-tutor-profile-2',
            sessionDate: '2026-11-28',
            attendanceStatus: AttendanceStatus.COMPLETED,
            topicsCovered: 'Madd rules',
            notes: 'Attempting profile override',
          },
          { type: 'body', metatype: CreateSessionNoteDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            tuitionClassId: 'seed-class-1',
            sessionDate: '2026-02-30',
            attendanceStatus: 'INVALID_STATUS',
            topicsCovered: 'A',
            notes: 'B',
          },
          { type: 'body', metatype: CreateSessionNoteDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('validates UpdateSessionNoteDto, handles homework clearing, and blocks tuitionClassId/tutorProfileId tampering', async () => {
      const partial = await pipe.transform(
        {
          attendanceStatus: AttendanceStatus.RESCHEDULED,
          homework: '   ',
          notes: 'Rescheduled at guardian request.',
        },
        { type: 'body', metatype: UpdateSessionNoteDto },
      );

      expect(partial).toEqual({
        attendanceStatus: AttendanceStatus.RESCHEDULED,
        homework: null,
        notes: 'Rescheduled at guardian request.',
      });

      await expect(
        pipe.transform(
          {
            tutorProfileId: 'seed-tutor-profile-2',
            notes: 'Tampered',
          },
          { type: 'body', metatype: UpdateSessionNoteDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            tuitionClassId: 'seed-class-3',
            notes: 'Tampered class',
          },
          { type: 'body', metatype: UpdateSessionNoteDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('TutorService', () => {
    let tutorService: TutorService;
    let prismaMock: {
      tutorProfile: { findUnique: jest.Mock; findMany: jest.Mock };
      tuitionClass: { findMany: jest.Mock; findUnique: jest.Mock };
      classSchedule: { findMany: jest.Mock };
      classEnrollment: { findMany: jest.Mock };
      sessionNote: {
        count: jest.Mock;
        findMany: jest.Mock;
        findUnique: jest.Mock;
        create: jest.Mock;
        update: jest.Mock;
      };
    };
    let auditMock: { log: jest.Mock };

    beforeEach(() => {
      prismaMock = {
        tutorProfile: {
          findUnique: jest.fn(),
          findMany: jest.fn(),
        },
        tuitionClass: {
          findMany: jest.fn(),
          findUnique: jest.fn(),
        },
        classSchedule: {
          findMany: jest.fn(),
        },
        classEnrollment: {
          findMany: jest.fn(),
        },
        sessionNote: {
          count: jest.fn(),
          findMany: jest.fn(),
          findUnique: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
        },
      };
      auditMock = {
        log: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      };

      tutorService = new TutorService(
        prismaMock as unknown as PrismaService,
        auditMock as unknown as AuditService,
      );
    });

    it('getDashboard scopes TUTOR strictly (ignoring spoofed tutorProfileId), deduplicates enrolled students, and sanitizes meetingUrl', async () => {
      prismaMock.tutorProfile.findUnique.mockResolvedValue({
        id: 'seed-tutor-profile-1',
        timezone: 'Asia/Karachi',
        specialization: 'Tajweed',
        user: {
          id: 'user-tutor-1',
          fullName: 'Ustadh Ahmad',
          email: 'tutor1@genz.test',
          isActive: true,
        },
      });
      prismaMock.tuitionClass.findMany.mockResolvedValue([
        {
          id: 'seed-class-1',
          title: 'Tajweed Foundations',
          subject: 'Tajweed',
          region: Region.EUROPE,
          tutorProfileId: 'seed-tutor-profile-1',
          meetingUrl: 'https://meet.google.com/genz-tajweed-eu',
          status: ClassStatus.ACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
          tutorProfile: {
            id: 'seed-tutor-profile-1',
            specialization: 'Tajweed',
            timezone: 'Asia/Karachi',
            user: { id: 'user-tutor-1', fullName: 'Ustadh Ahmad', email: 'tutor1@genz.test' },
          },
          schedules: [],
          enrollments: [{ studentId: 's1' }, { studentId: 's2' }],
        },
        {
          id: 'seed-class-2',
          title: 'Hifz Track',
          subject: 'Hifz',
          region: Region.GULF,
          tutorProfileId: 'seed-tutor-profile-1',
          meetingUrl: 'javascript:alert(1)',
          status: ClassStatus.ACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
          tutorProfile: {
            id: 'seed-tutor-profile-1',
            specialization: 'Tajweed',
            timezone: 'Asia/Karachi',
            user: { id: 'user-tutor-1', fullName: 'Ustadh Ahmad', email: 'tutor1@genz.test' },
          },
          schedules: [],
          enrollments: [{ studentId: 's2' }],
        },
      ]);
      prismaMock.classSchedule.findMany.mockResolvedValue([
        {
          id: 'sched-1',
          dayOfWeek: 1,
          startTimeUtc: '17:00',
          durationMinutes: 60,
          tutorTimezone: 'Asia/Karachi',
          studentTimezone: 'Europe/London',
          tuitionClass: {
            id: 'seed-class-1',
            title: 'Tajweed Foundations',
            subject: 'Tajweed',
            region: Region.EUROPE,
            meetingUrl: 'javascript:alert(1)',
            status: ClassStatus.ACTIVE,
            tutorProfileId: 'seed-tutor-profile-1',
          },
        },
      ]);
      prismaMock.sessionNote.count.mockResolvedValue(3);

      const res = await tutorService.getDashboard(
        tutor1,
        'seed-tutor-profile-2',
      );

      expect(prismaMock.tutorProfile.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'seed-tutor-profile-1' },
        }),
      );
      expect(res.stats).toEqual({
        assignedClassesCount: 2,
        weeklySlotsCount: 1,
        enrolledStudentsCount: 2,
        sessionNotesCount: 3,
      });
      expect(res.classes[0].meetingUrl).toBe(
        'https://meet.google.com/genz-tajweed-eu',
      );
      expect(res.classes[1].meetingUrl).toBeNull();
      expect(res.upcomingSchedules[0].tuitionClass.meetingUrl).toBeNull();
    });

    it('getDashboard throws 403 for TUTOR without profile and aggregates active tutors for ADMIN', async () => {
      await expect(tutorService.getDashboard(tutorNoProfile)).rejects.toThrow(
        ForbiddenException,
      );

      prismaMock.tuitionClass.findMany.mockResolvedValue([]);
      prismaMock.classSchedule.findMany.mockResolvedValue([]);
      prismaMock.sessionNote.count.mockResolvedValue(4);

      const adminRes = await tutorService.getDashboard(adminUser);
      expect(adminRes.tutorProfile).toBeNull();
      expect(adminRes.stats.sessionNotesCount).toBe(4);
      expect(prismaMock.tuitionClass.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tutorProfile: { isActive: true, user: { isActive: true } },
          },
        }),
      );

      prismaMock.tutorProfile.findUnique.mockResolvedValue(null);
      await expect(
        tutorService.getDashboard(adminUser, 'missing-profile'),
      ).rejects.toThrow(NotFoundException);
    });

    it('listClassStudents enforces profile presence, 404, and anti-IDOR 403', async () => {
      await expect(
        tutorService.listClassStudents(tutorNoProfile, 'seed-class-1'),
      ).rejects.toThrow(ForbiddenException);

      prismaMock.tuitionClass.findUnique.mockResolvedValueOnce(null);
      await expect(
        tutorService.listClassStudents(tutor1, 'missing-class'),
      ).rejects.toThrow(NotFoundException);

      prismaMock.tuitionClass.findUnique.mockResolvedValueOnce({
        id: 'seed-class-3',
        tutorProfileId: 'seed-tutor-profile-2',
      });
      await expect(
        tutorService.listClassStudents(tutor1, 'seed-class-3'),
      ).rejects.toThrow(ForbiddenException);

      prismaMock.tuitionClass.findUnique.mockResolvedValueOnce({
        id: 'seed-class-3',
        tutorProfileId: 'seed-tutor-profile-2',
      });
      prismaMock.classEnrollment.findMany.mockResolvedValueOnce([
        {
          student: {
            id: 'seed-student-4',
            fullName: 'Amina',
            email: null,
            guardianContact: '+60123456',
            country: 'Malaysia',
            region: Region.ASIA,
            timezone: 'Asia/Kuala_Lumpur',
            programTrack: 'Arabic',
            isActive: true,
          },
        },
      ]);
      const students = await tutorService.listClassStudents(
        adminUser,
        'seed-class-3',
      );
      expect(students).toHaveLength(1);
      expect(students[0].id).toBe('seed-student-4');
    });

    it('listSessionNotes strictly scopes by tutorProfileId for TUTOR and supports classId filter', async () => {
      prismaMock.sessionNote.findMany.mockResolvedValue([]);
      await tutorService.listSessionNotes(tutor1, {
        tutorProfileId: 'seed-tutor-profile-2',
        classId: 'seed-class-3',
      });

      expect(prismaMock.sessionNote.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tutorProfileId: 'seed-tutor-profile-1',
            tuitionClassId: 'seed-class-3',
          },
          orderBy: [{ sessionDate: 'desc' }, { createdAt: 'desc' }],
        }),
      );
    });

    it('createSessionNote enforces 403 for ADMIN/profile-less TUTOR and foreign class, persists note, and logs CREATE_SESSION_NOTE', async () => {
      const dto: CreateSessionNoteDto = {
        tuitionClassId: 'seed-class-1',
        sessionDate: '2026-11-28T17:00',
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Madd rules',
        homework: 'Practice Qalqalah',
        notes: 'Completed review.',
      };

      await expect(tutorService.createSessionNote(adminUser, dto)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        tutorService.createSessionNote(tutorNoProfile, dto),
      ).rejects.toThrow(ForbiddenException);

      prismaMock.tuitionClass.findUnique.mockResolvedValueOnce(null);
      await expect(tutorService.createSessionNote(tutor1, dto)).rejects.toThrow(
        NotFoundException,
      );

      prismaMock.tuitionClass.findUnique.mockResolvedValueOnce({
        id: 'seed-class-3',
        title: 'Foreign Class',
        tutorProfileId: 'seed-tutor-profile-2',
      });
      await expect(
        tutorService.createSessionNote(tutor1, {
          ...dto,
          tuitionClassId: 'seed-class-3',
        }),
      ).rejects.toThrow(ForbiddenException);

      prismaMock.tuitionClass.findUnique.mockResolvedValueOnce({
        id: 'seed-class-1',
        title: 'Tajweed Foundations',
        tutorProfileId: 'seed-tutor-profile-1',
      });
      prismaMock.sessionNote.create.mockResolvedValueOnce({
        id: 'note-new-1',
        tuitionClassId: 'seed-class-1',
        tutorProfileId: 'seed-tutor-profile-1',
        sessionDate: new Date('2026-11-28T17:00:00.000Z'),
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Madd rules',
        homework: 'Practice Qalqalah',
        notes: 'Completed review.',
        tuitionClass: {
          id: 'seed-class-1',
          title: 'Tajweed Foundations',
          subject: 'Tajweed',
          region: Region.EUROPE,
          tutorProfileId: 'seed-tutor-profile-1',
        },
      });

      const created = await tutorService.createSessionNote(tutor1, dto);
      expect(created.id).toBe('note-new-1');
      expect(auditMock.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: tutor1.id,
          actorEmail: tutor1.email,
          actorRole: Role.TUTOR,
          action: 'CREATE_SESSION_NOTE',
          entityType: 'SessionNote',
          entityId: 'note-new-1',
        }),
      );
    });

    it('updateSessionNote enforces 403 for ADMIN/foreign note, updates note, and logs UPDATE_SESSION_NOTE', async () => {
      const dto: UpdateSessionNoteDto = {
        attendanceStatus: AttendanceStatus.RESCHEDULED,
        notes: 'Rescheduled due to exam.',
      };

      await expect(
        tutorService.updateSessionNote(adminUser, 'seed-note-1', dto),
      ).rejects.toThrow(ForbiddenException);

      prismaMock.sessionNote.findUnique.mockResolvedValueOnce(null);
      await expect(
        tutorService.updateSessionNote(tutor1, 'missing-note', dto),
      ).rejects.toThrow(NotFoundException);

      prismaMock.sessionNote.findUnique.mockResolvedValueOnce({
        id: 'seed-note-4',
        tuitionClassId: 'seed-class-3',
        tutorProfileId: 'seed-tutor-profile-2',
        tuitionClass: { id: 'seed-class-3', title: 'Foreign Class' },
      });
      await expect(
        tutorService.updateSessionNote(tutor1, 'seed-note-4', dto),
      ).rejects.toThrow(ForbiddenException);

      prismaMock.sessionNote.findUnique.mockResolvedValueOnce({
        id: 'seed-note-1',
        tuitionClassId: 'seed-class-1',
        tutorProfileId: 'seed-tutor-profile-1',
        tuitionClass: { id: 'seed-class-1', title: 'Tajweed Foundations' },
      });
      prismaMock.sessionNote.update.mockResolvedValueOnce({
        id: 'seed-note-1',
        tuitionClassId: 'seed-class-1',
        tutorProfileId: 'seed-tutor-profile-1',
        sessionDate: new Date('2026-11-28T00:00:00.000Z'),
        attendanceStatus: AttendanceStatus.RESCHEDULED,
        topicsCovered: 'Madd rules',
        homework: null,
        notes: 'Rescheduled due to exam.',
      });

      const updated = await tutorService.updateSessionNote(
        tutor1,
        'seed-note-1',
        dto,
      );
      expect(updated.attendanceStatus).toBe(AttendanceStatus.RESCHEDULED);
      expect(auditMock.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: tutor1.id,
          actorEmail: tutor1.email,
          actorRole: Role.TUTOR,
          action: 'UPDATE_SESSION_NOTE',
          entityType: 'SessionNote',
          entityId: 'seed-note-1',
          metadata: expect.objectContaining({
            updatedFields: ['attendanceStatus', 'notes'],
          }),
        }),
      );
    });
  });
});
