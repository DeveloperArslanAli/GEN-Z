import { InquiryRegion, ServiceLine } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimToUndefined = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class CreateInquiryDto {
  @Transform(trimString)
  @IsString()
  @Length(2, 120)
  fullName!: string;

  @Transform(trimString)
  @IsString()
  @Length(6, 30)
  phone!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @Transform(trimString)
  @IsString()
  @Length(2, 80)
  country!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsEnum(InquiryRegion)
  region?: InquiryRegion;

  @Transform(trimString)
  @IsEnum(ServiceLine)
  serviceLine!: ServiceLine;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  referenceTitle?: string;

  @Transform(trimString)
  @IsString()
  @Length(10, 2000)
  message!: string;
}
