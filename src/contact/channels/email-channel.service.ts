import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChannelDispatchResult,
  INotificationChannel,
  InquiryPayload,
} from './notification-channel.interface';

@Injectable()
export class EmailChannelService implements INotificationChannel {
  readonly name = 'email';
  private readonly logger = new Logger(EmailChannelService.name);

  constructor(private readonly configService: ConfigService) {}

  isEnabled(): boolean {
    const raw = String(this.configService.get<string>('EMAIL_ENABLED') ?? 'false');
    return raw.trim().toLowerCase() === 'true';
  }

  async dispatch(payload: InquiryPayload): Promise<ChannelDispatchResult> {
    if (!this.isEnabled()) {
      return {
        channel: this.name,
        status: 'SKIPPED',
      };
    }

    const fromAddress =
      this.configService.get<string>('EMAIL_FROM') || 'no-reply@genz.example';
    this.logger.log(
      `Email channel prepared notification from ${fromAddress} for inquiry ${payload.inquiryId} (${payload.serviceLine})`,
    );

    return {
      channel: this.name,
      status: 'SENT',
    };
  }
}
