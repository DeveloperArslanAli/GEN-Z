import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { trimString, trimToUndefined } from './dto-transforms';

export class ExternalLinkDto {
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label!: string;

  @Transform(trimString)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(1000)
  url!: string;
}

export class CreateResearchArticleDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  title!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  slug!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  category!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  authors!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  abstract!: string;

  @Transform(trimString)
  @IsDateString({ strict: true })
  publishedDate!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExternalLinkDto)
  externalLinks!: ExternalLinkDto[];

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class UpdateResearchArticleDto {
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  slug?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  category?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  authors?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  abstract?: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsDateString({ strict: true })
  publishedDate?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExternalLinkDto)
  externalLinks?: ExternalLinkDto[];

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}
