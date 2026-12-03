import { ClassStatus, InquiryStatus, Region } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { trimString, trimStringArray, trimToUndefined } from './dto-transforms';

export class CreateClassDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  subject!: string;

  @IsEnum(Region)
  region!: Region;

  @Transform(trimString)
  @IsString()
  @MinLength(1)
  tutorProfileId!: string;

  @Transform(trimString)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(1000)
  meetingUrl!: string;

  @IsOptional()
  @IsEnum(ClassStatus)
  status?: ClassStatus;

  @Transform(trimStringArray)
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  studentIds?: string[];
}

export class UpdateClassDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  subject?: string;

  @IsOptional()
  @IsEnum(Region)
  region?: Region;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(1)
  tutorProfileId?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(1000)
  meetingUrl?: string;

  @IsOptional()
  @IsEnum(ClassStatus)
  status?: ClassStatus;

  @Transform(trimStringArray)
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  studentIds?: string[];
}

export class CreateScheduleDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @Transform(trimString)
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'startTimeUtc must match HH:mm (00:00-23:59)',
  })
  startTimeUtc!: string;

  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes!: number;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  tutorTimezone!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  studentTimezone!: string;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @Transform(trimString)
  @IsDateString({ strict: true })
  effectiveFrom!: string;
}

export class UpdateInquiryStatusDto {
  @IsEnum(InquiryStatus)
  status!: InquiryStatus;
}
