import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { getEnvConfig } from './env';

export interface TestDbContext {
  prisma: PrismaClient;
  pool: Pool;
}

export function createTestDb(connectionString?: string): TestDbContext {
  const conn = connectionString || getEnvConfig().databaseUrl;
  const pool = new Pool({ connectionString: conn });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });
  return { prisma, pool };
}

export async function disconnectTestDb(db: TestDbContext): Promise<void> {
  await db.prisma.$disconnect();
  await db.pool.end();
}

export interface CleanupIds {
  auditLogIds?: string[];
  auditEntityIds?: string[];
  mediaIds?: string[];
  scheduleIds?: string[];
  createdAfter?: Date;
  sessionNoteIds?: string[];
  classIds?: string[];
  studentIds?: string[];
  tutorProfileIds?: string[];
  userIds?: string[];
  projectIds?: string[];
  articleIds?: string[];
  islamicProgramIds?: string[];
  inquiryIds?: string[];
}

function excludeSeed(ids: string[] | undefined): string[] {
  return (ids || []).filter((id) => Boolean(id) && !id.startsWith('seed-'));
}

export async function cleanupCreatedRecords(
  prisma: PrismaClient,
  ids: CleanupIds,
): Promise<void> {
  const sessionNoteIds = excludeSeed(ids.sessionNoteIds);
  const classIds = excludeSeed(ids.classIds);
  const studentIds = excludeSeed(ids.studentIds);
  const tutorProfileIds = excludeSeed(ids.tutorProfileIds);
  const userIds = excludeSeed(ids.userIds);
  const projectIds = excludeSeed(ids.projectIds);
  const articleIds = excludeSeed(ids.articleIds);
  const islamicProgramIds = excludeSeed(ids.islamicProgramIds);
  const inquiryIds = excludeSeed(ids.inquiryIds);
  const auditLogIds = excludeSeed(ids.auditLogIds);
  const auditEntityIds = excludeSeed(ids.auditEntityIds);
  const mediaIds = excludeSeed(ids.mediaIds);
  const scheduleIds = excludeSeed(ids.scheduleIds);

  const allEntityIds = [
    ...auditEntityIds,
    ...mediaIds,
    ...scheduleIds,
    ...sessionNoteIds,
    ...classIds,
    ...studentIds,
    ...tutorProfileIds,
    ...userIds,
    ...projectIds,
    ...articleIds,
    ...islamicProgramIds,
    ...inquiryIds,
  ];

  if (auditLogIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: { id: { in: auditLogIds } },
    });
  }

  if (allEntityIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        entityId: { in: allEntityIds },
        NOT: { id: { startsWith: 'seed-' } },
      },
    });
  }

  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        actorUserId: { in: userIds },
        NOT: { id: { startsWith: 'seed-' } },
      },
    });
  }

  if (ids.createdAfter) {
    await prisma.auditLog.deleteMany({
      where: {
        createdAt: { gte: ids.createdAfter },
        NOT: { id: { startsWith: 'seed-' } },
      },
    });
  }

  if (sessionNoteIds.length > 0) {
    await prisma.sessionNote.deleteMany({
      where: { id: { in: sessionNoteIds } },
    });
  }

  if (classIds.length > 0) {
    await prisma.sessionNote.deleteMany({
      where: { tuitionClassId: { in: classIds } },
    });
    await prisma.tuitionClass.deleteMany({
      where: { id: { in: classIds } },
    });
  }

  if (studentIds.length > 0) {
    await prisma.student.deleteMany({
      where: { id: { in: studentIds } },
    });
  }

  if (tutorProfileIds.length > 0) {
    await prisma.sessionNote.deleteMany({
      where: { tutorProfileId: { in: tutorProfileIds } },
    });
    await prisma.tuitionClass.deleteMany({
      where: { tutorProfileId: { in: tutorProfileIds } },
    });
    await prisma.tutorProfile.deleteMany({
      where: { id: { in: tutorProfileIds } },
    });
  }

  if (userIds.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
  }

  if (projectIds.length > 0) {
    await prisma.academicProject.deleteMany({
      where: { id: { in: projectIds } },
    });
  }

  if (articleIds.length > 0) {
    await prisma.researchArticle.deleteMany({
      where: { id: { in: articleIds } },
    });
  }

  if (islamicProgramIds.length > 0) {
    await prisma.islamicProgram.deleteMany({
      where: { id: { in: islamicProgramIds } },
    });
  }

  if (inquiryIds.length > 0) {
    await prisma.contactInquiry.deleteMany({
      where: { id: { in: inquiryIds } },
    });
  }
}
