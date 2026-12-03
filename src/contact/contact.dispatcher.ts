import { Inject, Injectable } from '@nestjs/common';
import {
  ChannelDispatchResult,
  INotificationChannel,
  InquiryPayload,
  NOTIFICATION_CHANNELS,
} from './channels/notification-channel.interface';

@Injectable()
export class ContactDispatcher {
  constructor(
    @Inject(NOTIFICATION_CHANNELS)
    private readonly channels: INotificationChannel[],
  ) {}

  async dispatch(payload: InquiryPayload): Promise<ChannelDispatchResult[]> {
    const results: ChannelDispatchResult[] = [];

    for (const channel of this.channels) {
      try {
        if (!channel.isEnabled()) {
          results.push({
            channel: channel.name,
            status: 'SKIPPED',
          });
          continue;
        }

        const result = await channel.dispatch(payload);
        results.push(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Channel dispatch failed';
        results.push({
          channel: channel.name,
          status: 'FAILED',
          error: message,
        });
      }
    }

    return results;
  }
}
