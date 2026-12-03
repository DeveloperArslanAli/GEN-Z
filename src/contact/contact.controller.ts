import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Render,
} from '@nestjs/common';
import { InquiryRegion, ServiceLine } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ContactService } from './contact.service';
import { CreateInquiryDto } from './dto/create-inquiry.dto';

const VALID_SERVICE_LINES = new Set<string>(Object.values(ServiceLine));
const VALID_INQUIRY_REGIONS = new Set<string>(Object.values(InquiryRegion));

export function asQueryString(value: unknown): string {
  if (Array.isArray(value)) {
    const first = value.find((item): item is string => typeof item === 'string');
    return first ? first.trim() : '';
  }
  return typeof value === 'string' ? value.trim() : '';
}

@Public()
@Controller()
export class ContactController {
  constructor(private readonly contactService: ContactService) {}

  @Get('contact')
  @Render('public/contact')
  getContactPage(
    @Query() query: Record<string, unknown>,
    @CurrentUser() currentUser?: AuthenticatedUser,
  ) {
    const rawService = asQueryString(
      query.serviceLine ?? query.service,
    ).toUpperCase();
    const serviceLine = VALID_SERVICE_LINES.has(rawService) ? rawService : '';

    const rawRegion = asQueryString(query.region).toUpperCase();
    const region = VALID_INQUIRY_REGIONS.has(rawRegion) ? rawRegion : '';

    const referenceTitle = asQueryString(
      query.referenceTitle ?? query.ref,
    ).slice(0, 200);

    return {
      pageTitle: 'Contact GENZ',
      activeNav: 'contact',
      currentUser: currentUser ?? null,
      prefill: {
        serviceLine,
        region,
        referenceTitle,
      },
      serviceLineOptions: [
        {
          value: ServiceLine.RESEARCH,
          label: 'Research & Articles Publishing',
          selected: serviceLine === ServiceLine.RESEARCH,
        },
        {
          value: ServiceLine.ACADEMIC_HELP,
          label: 'Academic Help (Semester Projects & FYPs)',
          selected: serviceLine === ServiceLine.ACADEMIC_HELP,
        },
        {
          value: ServiceLine.ISLAMIC_TEACHING,
          label: 'Online Islamic Teaching Abroad',
          selected: serviceLine === ServiceLine.ISLAMIC_TEACHING,
        },
        {
          value: ServiceLine.GENERAL,
          label: 'General Inquiry',
          selected: serviceLine === ServiceLine.GENERAL,
        },
      ],
      regionOptions: [
        {
          value: InquiryRegion.EUROPE,
          label: 'Europe',
          selected: region === InquiryRegion.EUROPE,
        },
        {
          value: InquiryRegion.ASIA,
          label: 'Asia',
          selected: region === InquiryRegion.ASIA,
        },
        {
          value: InquiryRegion.GULF,
          label: 'Gulf (GCC)',
          selected: region === InquiryRegion.GULF,
        },
        {
          value: InquiryRegion.OTHER,
          label: 'Other Region',
          selected: region === InquiryRegion.OTHER,
        },
      ],
    };
  }

  @Post('api/public/inquiries')
  @HttpCode(HttpStatus.CREATED)
  async createInquiry(@Body() dto: CreateInquiryDto) {
    return this.contactService.createInquiry(dto);
  }
}
