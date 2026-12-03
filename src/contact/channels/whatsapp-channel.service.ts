import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChannelDispatchResult,
  INotificationChannel,
  InquiryPayload,
} from './notification-channel.interface';

const MAX_WHATSAPP_TEXT_LENGTH = 1500;

@Injectable()
export class WhatsAppChannelService implements INotificationChannel {
  readonly name = 'whatsapp';

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    return true;
  }

  getNormalizedBusinessDigits(): string {
    const raw = String(
      this.configService.get<string>('WHATSAPP_BUSINESS_NUMBER') ?? '',
    );
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      throw new Error(
        'WHATSAPP_BUSINESS_NUMBER must contain at least one digit.',
      );
    }
    return digits;
  }

  formatInquiryText(payload: InquiryPayload): string {
    const lines = [
      'GENZ Company Inquiry',
      `Inquiry ID: ${payload.inquiryId}`,
      `Name: ${payload.fullName}`,
      `Phone: ${payload.phone}`,
      `Email: ${payload.email || 'N/A'}`,
      `Country: ${payload.country}`,
      `Region: ${payload.region || 'OTHER'}`,
      `Service: ${payload.serviceLine}`,
      `Reference: ${payload.referenceTitle || 'General Inquiry'}`,
      `Message: ${payload.message}`,
    ];

    const fullText = lines.join('\n');
    if (fullText.length <= MAX_WHATSAPP_TEXT_LENGTH) {
      return fullText;
    }

    let end = MAX_WHATSAPP_TEXT_LENGTH - 3;
    if (end > 0) {
      const lastCode = fullText.charCodeAt(end - 1);
      if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
        end -= 1;
      }
    }

    return `${fullText.slice(0, end)}...`;
  }

  buildWhatsAppUrl(payload: InquiryPayload): string {
    const digits = this.getNormalizedBusinessDigits();
    const text = this.formatInquiryText(payload);
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  async dispatch(payload: InquiryPayload): Promise<ChannelDispatchResult> {
    const redirectUrl = this.buildWhatsAppUrl(payload);
    return {
      channel: this.name,
      status: 'READY',
      redirectUrl,
    };
  }
}
