import { Module } from '@nestjs/common';
import { EmailChannelService } from './channels/email-channel.service';
import { NOTIFICATION_CHANNELS } from './channels/notification-channel.interface';
import { WhatsAppChannelService } from './channels/whatsapp-channel.service';
import { ContactController } from './contact.controller';
import { ContactDispatcher } from './contact.dispatcher';
import { ContactService } from './contact.service';

@Module({
  controllers: [ContactController],
  providers: [
    WhatsAppChannelService,
    EmailChannelService,
    {
      provide: NOTIFICATION_CHANNELS,
      useFactory: (
        whatsappChannel: WhatsAppChannelService,
        emailChannel: EmailChannelService,
      ) => [whatsappChannel, emailChannel],
      inject: [WhatsAppChannelService, EmailChannelService],
    },
    ContactDispatcher,
    ContactService,
  ],
  exports: [
    ContactService,
    ContactDispatcher,
    WhatsAppChannelService,
    EmailChannelService,
    NOTIFICATION_CHANNELS,
  ],
})
export class ContactModule {}
