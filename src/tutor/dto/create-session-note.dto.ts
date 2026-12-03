import { AttendanceStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';

const SESSION_DATE_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/i;

export function parseSessionDateStrict(raw: string): Date | null {
  const trimmed = raw.trim();
  const match = SESSION_DATE_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  // Validate calendar day (e.g. reject 2026-02-30)
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return null;
  }

  // Date-only (YYYY-MM-DD) or local datetime (YYYY-MM-DDTHH:mm) -> normalize as UTC
  if (match[4] === undefined) {
    return calendarCheck;
  }

  const hasZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed);
  const isoCandidate = hasZone ? trimmed : `${trimmed}${match[6] === undefined ? ':00' : ''}Z`;
  const parsed = new Date(isoCandidate);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}

export function IsSessionDateString(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSessionDateString',
      target: object.constructor,
      propertyName,
      options: {
        message:
          'sessionDate must be a valid YYYY-MM-DD, YYYY-MM-DDTHH:mm, or ISO-8601 date string.',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') {
            return false;
          }
          return parseSessionDateStrict(value) !== null;
        },
      },
    });
  };
}

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimToUndefined = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class CreateSessionNoteDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  tuitionClassId!: string;

  @Transform(trimString)
  @IsSessionDateString()
  sessionDate!: string;

  @IsEnum(AttendanceStatus)
  attendanceStatus!: AttendanceStatus;

  @Transform(trimString)
  @IsString()
  @Length(2, 500)
  topicsCovered!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  homework?: string;

  @Transform(trimString)
  @IsString()
  @Length(2, 2000)
  notes!: string;
}
