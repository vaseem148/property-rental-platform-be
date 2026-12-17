import { Module } from '@nestjs/common';
import { FileStorage } from './storage/file-storage';
import { LocalDiskStorage } from './storage/local-disk.storage';
import { UploadsController } from './uploads.controller';

@Module({
  controllers: [UploadsController],
  providers: [{ provide: FileStorage, useClass: LocalDiskStorage }],
})
export class UploadsModule {}
