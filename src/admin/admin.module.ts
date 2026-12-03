import { Module } from '@nestjs/common';
import { MulterModule, MulterModuleOptions } from '@nestjs/platform-express';
import { AuditModule } from '../audit/audit.module';
import { StorageModule } from '../storage/storage.module';
import { StorageService } from '../storage/storage.service';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [
    AuditModule,
    StorageModule,
    MulterModule.registerAsync({
      imports: [StorageModule],
      useFactory: (storage: StorageService): MulterModuleOptions =>
        storage.getMulterOptions() as unknown as MulterModuleOptions,
      inject: [StorageService],
    }),
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
