import { Region } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trimString, trimStringArray, trimToUndefined } from './dto-transforms';

export class CreateIslamicProgramDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  slug!: string;

  @IsEnum(Region)
  region!: Region;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  timezoneWindow!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  ageGroup!: string;

  @Transform(trimStringArray)
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  languages!: string[];

  @Transform(trimString)
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  curriculumSummary!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  trialCtaLabel?: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class UpdateIslamicProgramDto {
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
  @MaxLength(120)
  slug?: string;

  @IsOptional()
  @IsEnum(Region)
  region?: Region;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  timezoneWindow?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  ageGroup?: string;

  @Transform(trimStringArray)
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  languages?: string[];

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  curriculumSummary?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  trialCtaLabel?: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}
