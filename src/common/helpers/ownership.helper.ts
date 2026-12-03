import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export function resolveEffectiveTutorProfileId(
  user: AuthenticatedUser,
  requestedTutorProfileId?: string,
): string | null {
  if (user.role === Role.TUTOR) {
    if (!user.tutorProfileId) {
      throw new ForbiddenException(
        'Tutor profile is not assigned to this account.',
      );
    }
    return user.tutorProfileId;
  }

  if (user.role === Role.ADMIN) {
    return requestedTutorProfileId?.trim() || user.tutorProfileId || null;
  }

  throw new ForbiddenException('Insufficient permissions.');
}

export function assertTutorOwnership(
  user: AuthenticatedUser,
  recordTutorProfileId: string,
): void {
  if (user.role === Role.TUTOR) {
    if (!user.tutorProfileId || user.tutorProfileId !== recordTutorProfileId) {
      throw new ForbiddenException(
        'You do not have permission to access this tutor resource.',
      );
    }
  }
}

export function assertCanAuthorSessionNote(
  user: AuthenticatedUser,
  classTutorProfileId: string,
): void {
  if (!user.tutorProfileId || user.tutorProfileId !== classTutorProfileId) {
    throw new ForbiddenException(
      'Session notes can only be authored or edited by the assigned tutor.',
    );
  }
}
