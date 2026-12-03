import {
  AttendanceStatus,
  InquiryRegion,
  InquiryStatus,
  ServiceLine,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { trimToUndefined } from './dto-transforms';

export class AdminInquiryQueryDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsEnum(ServiceLine)
  serviceLine?: ServiceLine;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsEnum(InquiryRegion)
  region?: InquiryRegion;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsEnum(InquiryStatus)
  status?: InquiryStatus;
}

export class AdminMonitoringQueryDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  tutorProfileId?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsEnum(AttendanceStatus)
  attendanceStatus?: AttendanceStatus;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}
