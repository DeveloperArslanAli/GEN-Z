import { Region } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trimString, trimToUndefined } from './dto-transforms';

export class CreateStudentDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsEmail()
  email?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  guardianContact?: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  country!: string;

  @IsEnum(Region)
  region!: Region;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  timezone!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  programTrack!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateStudentDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsEmail()
  email?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  guardianContact?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  country?: string;

  @IsOptional()
  @IsEnum(Region)
  region?: Region;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  timezone?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  programTrack?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
