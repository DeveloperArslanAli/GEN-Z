import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InquiryRegion, InquiryStatus, ServiceLine } from '@prisma/client';
import { EmailChannelService } from '../../src/contact/channels/email-channel.service';
import {
  ChannelDispatchResult,
  INotificationChannel,
  InquiryPayload,
} from '../../src/contact/channels/notification-channel.interface';
import { WhatsAppChannelService } from '../../src/contact/channels/whatsapp-channel.service';
import { ContactController } from '../../src/contact/contact.controller';
import { ContactDispatcher } from '../../src/contact/contact.dispatcher';
import { ContactService } from '../../src/contact/contact.service';
import { CreateInquiryDto } from '../../src/contact/dto/create-inquiry.dto';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('M3 Contact, Notification Channels & Inquiry Unit Tests', () => {
  describe('WhatsAppChannelService', () => {
    it('strips non-digits from WHATSAPP_BUSINESS_NUMBER and generates encoded wa.me URL', async () => {
      const config = new ConfigService({
        WHATSAPP_BUSINESS_NUMBER: '+92 (300) 123-4567',
      });
      const service = new WhatsAppChannelService(config);

      expect(service.isEnabled()).toBe(true);
      expect(service.getNormalizedBusinessDigits()).toBe('923001234567');

      const payload: InquiryPayload = {
        inquiryId: 'inq-101',
        fullName: 'Amina Khan',
        phone: '+44 7700 900123',
        email: 'amina@example.com',
        country: 'United Kingdom',
        region: 'EUROPE',
        serviceLine: 'ISLAMIC_TEACHING',
        referenceTitle: 'Quran & Tajweed — UK & EU Track',
        message: 'Looking for evening slots at 18:00 GMT.',
      };

      const result = await service.dispatch(payload);
      expect(result.channel).toBe('whatsapp');
      expect(result.status).toBe('READY');
      expect(result.redirectUrl).toMatch(
        /^https:\/\/wa\.me\/923001234567\?text=.+/,
      );

      const url = new URL(result.redirectUrl!);
      const decodedText = url.searchParams.get('text') ?? '';
      expect(decodedText).toContain('Inquiry ID: inq-101');
      expect(decodedText).toContain('Name: Amina Khan');
      expect(decodedText).toContain('Service: ISLAMIC_TEACHING');
      expect(decodedText).toContain('Reference: Quran & Tajweed — UK & EU Track');
    });

    it('caps raw formatted inquiry text to <= 1500 characters before URL encoding', () => {
      const config = new ConfigService({
        WHATSAPP_BUSINESS_NUMBER: '923001234567',
      });
      const service = new WhatsAppChannelService(config);

      const payload: InquiryPayload = {
        inquiryId: 'inq-long',
        fullName: 'Zainab Ali',
        phone: '+971501234567',
        country: 'UAE',
        region: 'GULF',
        serviceLine: 'ACADEMIC_HELP',
        referenceTitle: 'Smart Grid Load Forecaster',
        message: 'A'.repeat(2000),
      };

      const formatted = service.formatInquiryText(payload);
      expect(formatted.length).toBeLessThanOrEqual(1500);
      expect(formatted.endsWith('...')).toBe(true);
      expect(formatted).toContain('Inquiry ID: inq-long');
      expect(formatted).toContain('Name: Zainab Ali');

      const url = service.buildWhatsAppUrl(payload);
      expect(url.startsWith('https://wa.me/923001234567?text=')).toBe(true);
    });

    it('truncates long multi-code-unit emoji payloads on a valid UTF-16 surrogate boundary without throwing URIError', () => {
      const config = new ConfigService({
        WHATSAPP_BUSINESS_NUMBER: '923001234567',
      });
      const service = new WhatsAppChannelService(config);

      const emojiMessages = [
        '🚀'.repeat(900),
        'x' + '🚀'.repeat(900),
        '🕌'.repeat(900),
      ];

      for (const message of emojiMessages) {
        const payload: InquiryPayload = {
          inquiryId: 'inq-emoji',
          fullName: 'Amina Khan',
          phone: '+44 7700 900123',
          country: 'United Kingdom',
          serviceLine: 'ISLAMIC_TEACHING',
          message,
        };

        let url = '';
        expect(() => {
          url = service.buildWhatsAppUrl(payload);
        }).not.toThrow();

        expect(url).toMatch(/^https:\/\/wa\.me\/923001234567\?text=.+/);
        const encodedText = url.split('?text=')[1];
        const decodedText = decodeURIComponent(encodedText);
        expect(decodedText.length).toBeLessThanOrEqual(1500);
        expect(decodedText.endsWith('...')).toBe(true);
        expect(() => encodeURIComponent(decodedText)).not.toThrow();
      }
    });

    it('throws when WHATSAPP_BUSINESS_NUMBER contains no digits', () => {
      const config = new ConfigService({
        WHATSAPP_BUSINESS_NUMBER: '---',
      });
      const service = new WhatsAppChannelService(config);
      expect(() => service.getNormalizedBusinessDigits()).toThrow(
        'WHATSAPP_BUSINESS_NUMBER must contain at least one digit.',
      );
    });
  });

  describe('EmailChannelService', () => {
    const samplePayload: InquiryPayload = {
      inquiryId: 'inq-email-1',
      fullName: 'Omar Raza',
      phone: '+923001112233',
      country: 'Pakistan',
      serviceLine: 'RESEARCH',
      message: 'Need assistance scoping a benchmark paper.',
    };

    it('returns SKIPPED when EMAIL_ENABLED is false', async () => {
      const config = new ConfigService({
        EMAIL_ENABLED: 'false',
        EMAIL_FROM: 'no-reply@genz.example',
      });
      const service = new EmailChannelService(config);

      expect(service.isEnabled()).toBe(false);
      await expect(service.dispatch(samplePayload)).resolves.toEqual({
        channel: 'email',
        status: 'SKIPPED',
      });
    });

    it('returns SENT when EMAIL_ENABLED is true', async () => {
      const config = new ConfigService({
        EMAIL_ENABLED: 'true',
        EMAIL_FROM: 'outreach@genz.example',
      });
      const service = new EmailChannelService(config);

      expect(service.isEnabled()).toBe(true);
      await expect(service.dispatch(samplePayload)).resolves.toEqual({
        channel: 'email',
        status: 'SENT',
      });
    });
  });

  describe('ContactDispatcher', () => {
    const payload: InquiryPayload = {
      inquiryId: 'inq-disp-1',
      fullName: 'Test User',
      phone: '+447700900111',
      country: 'UK',
      serviceLine: 'GENERAL',
      message: 'General inquiry message body for testing.',
    };

    it('isolates failing channels so subsequent enabled channels still succeed', async () => {
      const failingChannel: INotificationChannel = {
        name: 'broken-channel',
        isEnabled: () => true,
        dispatch: async () => {
          throw new Error('SMTP socket timeout');
        },
      };
      const disabledChannel: INotificationChannel = {
        name: 'email',
        isEnabled: () => false,
        dispatch: async (): Promise<ChannelDispatchResult> => ({
          channel: 'email',
          status: 'SENT',
        }),
      };
      const workingChannel: INotificationChannel = {
        name: 'whatsapp',
        isEnabled: () => true,
        dispatch: async (): Promise<ChannelDispatchResult> => ({
          channel: 'whatsapp',
          status: 'READY',
          redirectUrl: 'https://wa.me/923001234567?text=ok',
        }),
      };

      const dispatcher = new ContactDispatcher([
        failingChannel,
        disabledChannel,
        workingChannel,
      ]);
      const results = await dispatcher.dispatch(payload);

      expect(results).toEqual([
        {
          channel: 'broken-channel',
          status: 'FAILED',
          error: 'SMTP socket timeout',
        },
        {
          channel: 'email',
          status: 'SKIPPED',
        },
        {
          channel: 'whatsapp',
          status: 'READY',
          redirectUrl: 'https://wa.me/923001234567?text=ok',
        },
      ]);
    });
  });

  describe('ContactService', () => {
    it('persists ContactInquiry in PostgreSQL BEFORE invoking ContactDispatcher.dispatch and updates channelSummary', async () => {
      const callOrder: string[] = [];
      const createdRecord = {
        id: 'cuid-inquiry-1',
        fullName: 'Bilal Ahmed',
        phone: '+971501234567',
        email: null,
        country: 'UAE',
        region: InquiryRegion.OTHER,
        serviceLine: ServiceLine.ACADEMIC_HELP,
        referenceTitle: 'Telemedicine Triage Platform',
        message: 'Interested in full-stack FYP guidance.',
        status: InquiryStatus.NEW,
        whatsappUrl: 'https://wa.me/923001234567?text=initial',
        channelSummary: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const prismaMock = {
        contactInquiry: {
          create: jest.fn(async (args) => {
            callOrder.push('prisma.create');
            return { ...createdRecord, ...args.data };
          }),
          update: jest.fn(async (args) => {
            callOrder.push('prisma.update');
            return { ...createdRecord, ...args.data };
          }),
        },
      };

      const config = new ConfigService({
        WHATSAPP_BUSINESS_NUMBER: '923001234567',
        EMAIL_ENABLED: 'false',
      });
      const waService = new WhatsAppChannelService(config);
      const emailService = new EmailChannelService(config);
      const realDispatcher = new ContactDispatcher([waService, emailService]);
      const dispatchSpy = jest
        .spyOn(realDispatcher, 'dispatch')
        .mockImplementation(async (payload) => {
          callOrder.push('dispatcher.dispatch');
          return ContactDispatcher.prototype.dispatch.call(
            realDispatcher,
            payload,
          );
        });

      const service = new ContactService(
        prismaMock as unknown as PrismaService,
        realDispatcher,
        waService,
      );

      const response = await service.createInquiry({
        fullName: 'Bilal Ahmed',
        phone: '+971501234567',
        country: 'UAE',
        serviceLine: ServiceLine.ACADEMIC_HELP,
        referenceTitle: 'Telemedicine Triage Platform',
        message: 'Interested in full-stack FYP guidance.',
      });

      expect(callOrder).toEqual([
        'prisma.create',
        'dispatcher.dispatch',
        'prisma.update',
      ]);
      expect(prismaMock.contactInquiry.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: InquiryStatus.NEW,
            region: InquiryRegion.OTHER,
            serviceLine: ServiceLine.ACADEMIC_HELP,
          }),
        }),
      );
      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          inquiryId: 'cuid-inquiry-1',
        }),
      );
      expect(response.whatsappUrl).toMatch(
        /^https:\/\/wa\.me\/923001234567\?text=/,
      );
      expect(
        decodeURIComponent(response.whatsappUrl.split('?text=')[1]),
      ).toContain('Inquiry ID: cuid-inquiry-1');
      expect(response.channelResults).toEqual([
        expect.objectContaining({
          channel: 'whatsapp',
          status: 'READY',
          redirectUrl: response.whatsappUrl,
        }),
        {
          channel: 'email',
          status: 'SKIPPED',
        },
      ]);
    });
  });

  describe('CreateInquiryDto validation', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    it('normalizes empty optional strings to undefined and accepts valid payload', async () => {
      const dto = (await pipe.transform(
        {
          fullName: '  Fatima Noor  ',
          phone: ' +44 7700 900111 ',
          email: '   ',
          country: ' United Kingdom ',
          region: '',
          serviceLine: ServiceLine.RESEARCH,
          referenceTitle: '',
          message: 'Looking for IEEE benchmark article assistance.',
        },
        { type: 'body', metatype: CreateInquiryDto },
      )) as CreateInquiryDto;

      expect(dto.fullName).toBe('Fatima Noor');
      expect(dto.email).toBeUndefined();
      expect(dto.region).toBeUndefined();
      expect(dto.referenceTitle).toBeUndefined();
    });

    it('rejects short message and unknown fields', async () => {
      await expect(
        pipe.transform(
          {
            fullName: 'Fatima Noor',
            phone: '+44 7700 900111',
            country: 'UK',
            serviceLine: ServiceLine.GENERAL,
            message: 'Too short',
          },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            fullName: 'Fatima Noor',
            phone: '+44 7700 900111',
            country: 'UK',
            serviceLine: ServiceLine.GENERAL,
            message: 'Valid length inquiry message here.',
            status: 'CONTACTED',
          },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();
    });

    it('rejects invalid email, invalid enums, whitespace-only required fields, and max-length violations', async () => {
      const baseValid = {
        fullName: 'Fatima Noor',
        phone: '+44 7700 900111',
        country: 'United Kingdom',
        serviceLine: ServiceLine.GENERAL,
        message: 'Valid length inquiry message here.',
      };

      await expect(
        pipe.transform(
          { ...baseValid, email: 'not-an-email' },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          { ...baseValid, email: `${'a'.repeat(150)}@example.com` },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          { ...baseValid, serviceLine: 'INVALID_SERVICE' },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          { ...baseValid, region: 'ANTARCTICA' },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          { ...baseValid, fullName: '   ', message: '          ' },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            ...baseValid,
            fullName: 'A'.repeat(121),
          },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            ...baseValid,
            phone: '1'.repeat(31),
          },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            ...baseValid,
            country: 'C'.repeat(81),
          },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            ...baseValid,
            referenceTitle: 'R'.repeat(201),
          },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            ...baseValid,
            message: 'M'.repeat(2001),
          },
          { type: 'body', metatype: CreateInquiryDto },
        ),
      ).rejects.toThrow();
    });
  });

  describe('ContactController.getContactPage', () => {
    const controller = new ContactController({} as ContactService);

    it('prefills canonical query params and alias params with case normalization', () => {
      const canonical = controller.getContactPage({
        serviceLine: ' islamic_teaching ',
        region: ' gulf ',
        referenceTitle: '  Gulf Intensive Track  ',
      });
      expect(canonical.prefill).toEqual({
        serviceLine: ServiceLine.ISLAMIC_TEACHING,
        region: InquiryRegion.GULF,
        referenceTitle: 'Gulf Intensive Track',
      });
      expect(
        canonical.serviceLineOptions.find(
          (o) => o.value === ServiceLine.ISLAMIC_TEACHING,
        )?.selected,
      ).toBe(true);
      expect(
        canonical.regionOptions.find((o) => o.value === InquiryRegion.GULF)
          ?.selected,
      ).toBe(true);

      const aliases = controller.getContactPage({
        service: 'research',
        ref: 'Benchmark Paper',
      });
      expect(aliases.prefill).toEqual({
        serviceLine: ServiceLine.RESEARCH,
        region: '',
        referenceTitle: 'Benchmark Paper',
      });
    });

    it('falls back to empty strings for invalid enums, handles duplicate arrays, and truncates referenceTitle at 200 chars', () => {
      const longRef = 'X'.repeat(250);
      const vm = controller.getContactPage({
        serviceLine: ['academic_help', 'GENERAL'],
        region: 'MARS',
        referenceTitle: [longRef, 'ignored'],
      });
      expect(vm.prefill.serviceLine).toBe(ServiceLine.ACADEMIC_HELP);
      expect(vm.prefill.region).toBe('');
      expect(vm.prefill.referenceTitle).toHaveLength(200);

      const invalidServiceVm = controller.getContactPage({
        serviceLine: 'UNKNOWN_LINE',
      });
      expect(invalidServiceVm.prefill.serviceLine).toBe('');
    });
  });
});
