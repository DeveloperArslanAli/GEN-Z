import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttendanceStatus, ClassStatus, Prisma, Role } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import {
  assertCanAuthorSessionNote,
  assertTutorOwnership,
  resolveEffectiveTutorProfileId,
} from '../common/helpers/ownership.helper';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateSessionNoteDto,
  parseSessionDateStrict,
} from './dto/create-session-note.dto';
import { SessionNotesQueryDto } from './dto/tutor-query.dto';
import { UpdateSessionNoteDto } from './dto/update-session-note.dto';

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

const ATTENDANCE_BADGE_CLASSES: Record<AttendanceStatus, string> = {
  [AttendanceStatus.COMPLETED]: 'badge--success',
  [AttendanceStatus.STUDENT_ABSENT]: 'badge--warning',
  [AttendanceStatus.RESCHEDULED]: 'badge--info',
  [AttendanceStatus.MISSED]: 'badge--danger',
};

const CLASS_STATUS_BADGE_CLASSES: Record<ClassStatus, string> = {
  [ClassStatus.ACTIVE]: 'badge--success',
  [ClassStatus.PAUSED]: 'badge--warning',
  [ClassStatus.COMPLETED]: 'badge--info',
};

export function sanitizeMeetingUrl(
  rawUrl: string | null | undefined,
): string | null {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatDayName(dayOfWeek: number): string {
  return DAY_NAMES[dayOfWeek] ?? `Day ${dayOfWeek}`;
}

export function formatUtcDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class TutorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getDashboard(
    user: AuthenticatedUser,
    requestedTutorProfileId?: string,
  ) {
    const effectiveTutorProfileId = resolveEffectiveTutorProfileId(
      user,
      requestedTutorProfileId,
    );

    const tutorProfile = effectiveTutorProfileId
      ? await this.prisma.tutorProfile.findUnique({
          where: { id: effectiveTutorProfileId },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                isActive: true,
              },
            },
          },
        })
      : null;

    if (effectiveTutorProfileId && !tutorProfile) {
      throw new NotFoundException('Tutor profile not found.');
    }

    const activeTutorFilter: Prisma.TutorProfileWhereInput = {
      isActive: true,
      user: { isActive: true },
    };

    const classWhere: Prisma.TuitionClassWhereInput = effectiveTutorProfileId
      ? { tutorProfileId: effectiveTutorProfileId }
      : { tutorProfile: activeTutorFilter };

    const scheduleWhere: Prisma.ClassScheduleWhereInput = effectiveTutorProfileId
      ? { tuitionClass: { tutorProfileId: effectiveTutorProfileId } }
      : { tuitionClass: { tutorProfile: activeTutorFilter } };

    const noteWhere: Prisma.SessionNoteWhereInput = effectiveTutorProfileId
      ? { tutorProfileId: effectiveTutorProfileId }
      : { tutorProfile: activeTutorFilter };

    const [rawClasses, rawSchedules, sessionNotesCount] = await Promise.all([
      this.prisma.tuitionClass.findMany({
        where: classWhere,
        include: {
          tutorProfile: {
            select: {
              id: true,
              specialization: true,
              timezone: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                },
              },
            },
          },
          schedules: {
            orderBy: [{ dayOfWeek: 'asc' }, { startTimeUtc: 'asc' }],
          },
          enrollments: {
            where: {
              isActive: true,
              student: { isActive: true },
            },
            select: {
              studentId: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.classSchedule.findMany({
        where: scheduleWhere,
        include: {
          tuitionClass: {
            select: {
              id: true,
              title: true,
              subject: true,
              region: true,
              meetingUrl: true,
              status: true,
              tutorProfileId: true,
            },
          },
        },
        orderBy: [{ dayOfWeek: 'asc' }, { startTimeUtc: 'asc' }],
      }),
      this.prisma.sessionNote.count({ where: noteWhere }),
    ]);

    const distinctStudentIds = new Set<string>();
    const classes = rawClasses.map((item) => {
      for (const enrollment of item.enrollments) {
        distinctStudentIds.add(enrollment.studentId);
      }
      return {
        id: item.id,
        title: item.title,
        subject: item.subject,
        region: item.region,
        tutorProfileId: item.tutorProfileId,
        meetingUrl: sanitizeMeetingUrl(item.meetingUrl),
        status: item.status,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        tutorProfile: item.tutorProfile,
        schedules: item.schedules,
        enrolledStudentsCount: item.enrollments.length,
      };
    });

    const upcomingSchedules = rawSchedules.map((schedule) => ({
      ...schedule,
      tuitionClass: {
        ...schedule.tuitionClass,
        meetingUrl: sanitizeMeetingUrl(schedule.tuitionClass.meetingUrl),
      },
    }));

    return {
      tutorProfile,
      stats: {
        assignedClassesCount: classes.length,
        weeklySlotsCount: upcomingSchedules.length,
        enrolledStudentsCount: distinctStudentIds.size,
        sessionNotesCount,
      },
      classes,
      upcomingSchedules,
    };
  }

  async listClasses(
    user: AuthenticatedUser,
    requestedTutorProfileId?: string,
  ) {
    const effectiveTutorProfileId = resolveEffectiveTutorProfileId(
      user,
      requestedTutorProfileId,
    );

    const where: Prisma.TuitionClassWhereInput = effectiveTutorProfileId
      ? { tutorProfileId: effectiveTutorProfileId }
      : {
          tutorProfile: {
            isActive: true,
            user: { isActive: true },
          },
        };

    const rawClasses = await this.prisma.tuitionClass.findMany({
      where,
      include: {
        tutorProfile: {
          select: {
            id: true,
            specialization: true,
            timezone: true,
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
            },
          },
        },
        schedules: {
          orderBy: [{ dayOfWeek: 'asc' }, { startTimeUtc: 'asc' }],
        },
        enrollments: {
          where: {
            isActive: true,
            student: { isActive: true },
          },
          select: {
            studentId: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return rawClasses.map((item) => ({
      id: item.id,
      title: item.title,
      subject: item.subject,
      region: item.region,
      tutorProfileId: item.tutorProfileId,
      meetingUrl: sanitizeMeetingUrl(item.meetingUrl),
      status: item.status,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      tutorProfile: item.tutorProfile,
      schedules: item.schedules,
      enrolledStudentsCount: item.enrollments.length,
    }));
  }

  async listClassStudents(user: AuthenticatedUser, classId: string) {
    resolveEffectiveTutorProfileId(user);

    const tuitionClass = await this.prisma.tuitionClass.findUnique({
      where: { id: classId },
      select: {
        id: true,
        tutorProfileId: true,
      },
    });

    if (!tuitionClass) {
      throw new NotFoundException('Tuition class not found.');
    }

    assertTutorOwnership(user, tuitionClass.tutorProfileId);

    const enrollments = await this.prisma.classEnrollment.findMany({
      where: {
        tuitionClassId: classId,
        isActive: true,
        student: { isActive: true },
      },
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            email: true,
            guardianContact: true,
            country: true,
            region: true,
            timezone: true,
            programTrack: true,
            isActive: true,
          },
        },
      },
      orderBy: { enrolledAt: 'asc' },
    });

    return enrollments.map((enrollment) => enrollment.student);
  }

  async listSchedules(
    user: AuthenticatedUser,
    requestedTutorProfileId?: string,
  ) {
    const effectiveTutorProfileId = resolveEffectiveTutorProfileId(
      user,
      requestedTutorProfileId,
    );

    const where: Prisma.ClassScheduleWhereInput = effectiveTutorProfileId
      ? { tuitionClass: { tutorProfileId: effectiveTutorProfileId } }
      : {
          tuitionClass: {
            tutorProfile: {
              isActive: true,
              user: { isActive: true },
            },
          },
        };

    const schedules = await this.prisma.classSchedule.findMany({
      where,
      include: {
        tuitionClass: {
          select: {
            id: true,
            title: true,
            subject: true,
            region: true,
            meetingUrl: true,
            status: true,
            tutorProfileId: true,
          },
        },
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTimeUtc: 'asc' }],
    });

    return schedules.map((schedule) => ({
      ...schedule,
      tuitionClass: {
        ...schedule.tuitionClass,
        meetingUrl: sanitizeMeetingUrl(schedule.tuitionClass.meetingUrl),
      },
    }));
  }

  async listSessionNotes(user: AuthenticatedUser, query: SessionNotesQueryDto) {
    const effectiveTutorProfileId = resolveEffectiveTutorProfileId(
      user,
      query.tutorProfileId,
    );

    const where: Prisma.SessionNoteWhereInput = effectiveTutorProfileId
      ? { tutorProfileId: effectiveTutorProfileId }
      : {
          tutorProfile: {
            isActive: true,
            user: { isActive: true },
          },
        };

    if (query.classId) {
      where.tuitionClassId = query.classId;
    }

    return this.prisma.sessionNote.findMany({
      where,
      include: {
        tuitionClass: {
          select: {
            id: true,
            title: true,
            subject: true,
            region: true,
            tutorProfileId: true,
          },
        },
        tutorProfile: {
          select: {
            id: true,
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: [{ sessionDate: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createSessionNote(user: AuthenticatedUser, dto: CreateSessionNoteDto) {
    if (!user.tutorProfileId) {
      throw new ForbiddenException(
        'Session notes can only be authored by an active tutor with an assigned profile.',
      );
    }

    const tuitionClass = await this.prisma.tuitionClass.findUnique({
      where: { id: dto.tuitionClassId },
      select: {
        id: true,
        title: true,
        tutorProfileId: true,
      },
    });

    if (!tuitionClass) {
      throw new NotFoundException('Tuition class not found.');
    }

    assertCanAuthorSessionNote(user, tuitionClass.tutorProfileId);

    const parsedDate = parseSessionDateStrict(dto.sessionDate);
    if (!parsedDate) {
      throw new BadRequestException('Invalid sessionDate format.');
    }

    const created = await this.prisma.sessionNote.create({
      data: {
        tuitionClassId: tuitionClass.id,
        tutorProfileId: user.tutorProfileId,
        sessionDate: parsedDate,
        attendanceStatus: dto.attendanceStatus,
        topicsCovered: dto.topicsCovered,
        homework: dto.homework ?? null,
        notes: dto.notes,
      },
      include: {
        tuitionClass: {
          select: {
            id: true,
            title: true,
            subject: true,
            region: true,
            tutorProfileId: true,
          },
        },
      },
    });

    await this.auditService.log({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'CREATE_SESSION_NOTE',
      entityType: 'SessionNote',
      entityId: created.id,
      summary: `Created session note for class ${tuitionClass.title} (${created.attendanceStatus})`,
      metadata: {
        tuitionClassId: created.tuitionClassId,
        tutorProfileId: created.tutorProfileId,
        attendanceStatus: created.attendanceStatus,
        sessionDate: created.sessionDate.toISOString(),
      },
    });

    return created;
  }

  async updateSessionNote(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateSessionNoteDto,
  ) {
    if (!user.tutorProfileId) {
      throw new ForbiddenException(
        'Session notes can only be edited by an active tutor with an assigned profile.',
      );
    }

    const existing = await this.prisma.sessionNote.findUnique({
      where: { id },
      include: {
        tuitionClass: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException('Session note not found.');
    }

    assertCanAuthorSessionNote(user, existing.tutorProfileId);

    const data: Prisma.SessionNoteUpdateInput = {};
    const updatedFields: string[] = [];

    if (dto.sessionDate !== undefined) {
      const parsedDate = parseSessionDateStrict(dto.sessionDate);
      if (!parsedDate) {
        throw new BadRequestException('Invalid sessionDate format.');
      }
      data.sessionDate = parsedDate;
      updatedFields.push('sessionDate');
    }

    if (dto.attendanceStatus !== undefined) {
      data.attendanceStatus = dto.attendanceStatus;
      updatedFields.push('attendanceStatus');
    }

    if (dto.topicsCovered !== undefined) {
      data.topicsCovered = dto.topicsCovered;
      updatedFields.push('topicsCovered');
    }

    if (dto.homework !== undefined) {
      data.homework = dto.homework;
      updatedFields.push('homework');
    }

    if (dto.notes !== undefined) {
      data.notes = dto.notes;
      updatedFields.push('notes');
    }

    const updated = await this.prisma.sessionNote.update({
      where: { id },
      data,
      include: {
        tuitionClass: {
          select: {
            id: true,
            title: true,
            subject: true,
            region: true,
            tutorProfileId: true,
          },
        },
      },
    });

    await this.auditService.log({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'UPDATE_SESSION_NOTE',
      entityType: 'SessionNote',
      entityId: updated.id,
      summary: `Updated session note for class ${existing.tuitionClass.title} (${updated.attendanceStatus})`,
      metadata: {
        tuitionClassId: updated.tuitionClassId,
        tutorProfileId: updated.tutorProfileId,
        attendanceStatus: updated.attendanceStatus,
        updatedFields,
      },
    });

    return updated;
  }

  async getSsrDashboardViewModel(
    user: AuthenticatedUser,
    requestedTutorProfileId?: string,
  ) {
    const cleanRequestedId =
      user.role === Role.ADMIN ? requestedTutorProfileId?.trim() || undefined : undefined;

    const [dashboard, rawNotes, rawTutors] = await Promise.all([
      this.getDashboard(user, cleanRequestedId),
      this.listSessionNotes(user, { tutorProfileId: cleanRequestedId }),
      user.role === Role.ADMIN
        ? this.prisma.tutorProfile.findMany({
            where: {
              isActive: true,
              user: { isActive: true },
            },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                },
              },
            },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    const classes = dashboard.classes.map((cls) => ({
      ...cls,
      statusBadgeClass:
        CLASS_STATUS_BADGE_CLASSES[cls.status] ?? 'badge--info',
      tutorName: cls.tutorProfile?.user?.fullName ?? 'Assigned Tutor',
      tutorTimezone: cls.tutorProfile?.timezone ?? 'UTC',
      schedulesCount: cls.schedules.length,
      schedules: cls.schedules.map((sched) => ({
        ...sched,
        dayName: formatDayName(sched.dayOfWeek),
      })),
    }));

    const upcomingSchedules = dashboard.upcomingSchedules.map((sched) => ({
      ...sched,
      dayName: formatDayName(sched.dayOfWeek),
    }));

    const sessionNotes = rawNotes.map((note) => ({
      id: note.id,
      tuitionClassId: note.tuitionClassId,
      tutorProfileId: note.tutorProfileId,
      classTitle: note.tuitionClass.title,
      classSubject: note.tuitionClass.subject,
      tutorName: note.tutorProfile?.user?.fullName ?? 'Tutor',
      sessionDateFormatted: formatUtcDate(note.sessionDate),
      sessionDateInput: formatDateInputValue(note.sessionDate),
      attendanceStatus: note.attendanceStatus,
      attendanceLabel:
        ATTENDANCE_LABELS[note.attendanceStatus] ?? note.attendanceStatus,
      attendanceBadgeClass:
        ATTENDANCE_BADGE_CLASSES[note.attendanceStatus] ?? 'badge--info',
      topicsCovered: note.topicsCovered,
      homework: note.homework ?? '',
      notes: note.notes,
      canEdit: Boolean(
        user.tutorProfileId && user.tutorProfileId === note.tutorProfileId,
      ),
    }));

    const attendanceStatuses = Object.values(AttendanceStatus).map((value) => ({
      value,
      label: ATTENDANCE_LABELS[value],
    }));

    const tutors = rawTutors.map((t) => ({
      id: t.id,
      fullName: t.user.fullName,
      specialization: t.specialization,
      selected: t.id === (cleanRequestedId ?? ''),
    }));

    return {
      pageTitle: 'Tutor Tuition Portal',
      activeNav: 'tutor',
      currentUser: user,
      tutorProfile: dashboard.tutorProfile,
      stats: dashboard.stats,
      classes,
      upcomingSchedules,
      sessionNotes,
      attendanceStatuses,
      canAuthorNotes: Boolean(user.tutorProfileId),
      isAdminInspector: user.role === Role.ADMIN,
      selectedTutorProfileId: cleanRequestedId ?? '',
      tutors,
      defaultSessionDate: formatDateInputValue(new Date()),
    };
  }
}
