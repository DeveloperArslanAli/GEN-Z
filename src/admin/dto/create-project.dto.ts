import { ProjectTier } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  parseOptionalInt,
  trimString,
  trimStringArray,
  trimToUndefined,
} from './dto-transforms';

export class CreateAcademicProjectDto {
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

  @IsEnum(ProjectTier)
  tier!: ProjectTier;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  domain!: string;

  @Transform(trimStringArray)
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  techStack!: string[];

  @Transform(trimString)
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  summary!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  deliverables!: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class UpdateAcademicProjectDto {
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
  @IsEnum(ProjectTier)
  tier?: ProjectTier;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  domain?: string;

  @Transform(trimStringArray)
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  techStack?: string[];

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  summary?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  deliverables?: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class UploadProjectMediaDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  caption?: string;

  @Transform(parseOptionalInt)
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
