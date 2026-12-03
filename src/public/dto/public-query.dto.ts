import { ProjectTier, Region } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

const trimToUndefined = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class ResearchQueryDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class ProjectsQueryDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsEnum(ProjectTier)
  tier?: ProjectTier;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class IslamicProgramsQueryDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsEnum(Region)
  region?: Region;
}
