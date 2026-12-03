import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { ContactModule } from './contact/contact.module';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { PublicModule } from './public/public.module';
import { StorageModule } from './storage/storage.module';
import { TutorModule } from './tutor/tutor.module';

export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const databaseUrl = String(config.DATABASE_URL ?? '').trim();
  if (!databaseUrl) {
    throw new Error('Environment validation failed: DATABASE_URL is required.');
  }

  const jwtSecret = String(config.JWT_SECRET ?? '').trim();
  if (!jwtSecret) {
    throw new Error('Environment validation failed: JWT_SECRET is required.');
  }

  const whatsappRaw = String(config.WHATSAPP_BUSINESS_NUMBER ?? '').trim();
  const whatsappDigits = whatsappRaw.replace(/\D/g, '');
  if (!whatsappDigits) {
    throw new Error(
      'Environment validation failed: WHATSAPP_BUSINESS_NUMBER must contain at least one digit.',
    );
  }

  return config;
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    PrismaModule,
    CommonModule,
    StorageModule,
    AuditModule,
    AuthModule,
    PublicModule,
    ContactModule,
    TutorModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
