import { AttendanceStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsSessionDateString } from './create-session-note.dto';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimNullableString = ({ value }: { value: unknown }): unknown => {
  if (value === undefined || value === null) {
    return value;
  }
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export class UpdateSessionNoteDto {
  @Transform(trimString)
  @IsOptional()
  @IsSessionDateString()
  sessionDate?: string;

  @IsOptional()
  @IsEnum(AttendanceStatus)
  attendanceStatus?: AttendanceStatus;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @Length(2, 500)
  topicsCovered?: string;

  @Transform(trimNullableString)
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  homework?: string | null;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @Length(2, 2000)
  notes?: string;
}
