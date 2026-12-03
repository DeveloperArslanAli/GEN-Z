import { Injectable } from '@nestjs/common';
import { InquiryRegion, InquiryStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ChannelDispatchResult,
  InquiryPayload,
} from './channels/notification-channel.interface';
import { WhatsAppChannelService } from './channels/whatsapp-channel.service';
import { ContactDispatcher } from './contact.dispatcher';
import { CreateInquiryDto } from './dto/create-inquiry.dto';

export interface CreateInquiryResponse {
  inquiry: Awaited<ReturnType<PrismaService['contactInquiry']['create']>>;
  whatsappUrl: string;
  channelResults: ChannelDispatchResult[];
}

@Injectable()
export class ContactService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contactDispatcher: ContactDispatcher,
    private readonly whatsAppChannelService: WhatsAppChannelService,
  ) {}

  async createInquiry(dto: CreateInquiryDto): Promise<CreateInquiryResponse> {
    const region = dto.region ?? InquiryRegion.OTHER;

    const draftPayload: InquiryPayload = {
      inquiryId: 'pending',
      fullName: dto.fullName,
      phone: dto.phone,
      email: dto.email,
      country: dto.country,
      region,
      serviceLine: dto.serviceLine,
      referenceTitle: dto.referenceTitle,
      message: dto.message,
    };

    const initialWhatsappUrl =
      this.whatsAppChannelService.buildWhatsAppUrl(draftPayload);

    // Persistence-first: commit ContactInquiry in PostgreSQL BEFORE channel dispatch.
    const created = await this.prisma.contactInquiry.create({
      data: {
        fullName: dto.fullName,
        phone: dto.phone,
        email: dto.email ?? null,
        country: dto.country,
        region,
        serviceLine: dto.serviceLine,
        referenceTitle: dto.referenceTitle ?? null,
        message: dto.message,
        status: InquiryStatus.NEW,
        whatsappUrl: initialWhatsappUrl,
      },
    });

    const dispatchPayload: InquiryPayload = {
      ...draftPayload,
      inquiryId: created.id,
    };

    const channelResults =
      await this.contactDispatcher.dispatch(dispatchPayload);

    const whatsappResult = channelResults.find(
      (item) => item.channel === 'whatsapp' && item.redirectUrl,
    );
    const whatsappUrl = whatsappResult?.redirectUrl ?? initialWhatsappUrl;

    const updated = await this.prisma.contactInquiry.update({
      where: { id: created.id },
      data: {
        whatsappUrl,
        channelSummary: channelResults as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      inquiry: updated,
      whatsappUrl,
      channelResults,
    };
  }
}
