import { Global, Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { StorageModule } from '@nestjs/storage';

import { storageConfig, type StorageConfig } from '../../config/storage.config';
import {
  MediaAdminController,
  MediaPublicController,
} from './controllers/media.controller';
import { Media } from './models/media.model';
import { MediaService } from './services/media.service';
import { buildStorageOptions } from './storage.factory';
import { DiscardUploadOnErrorInterceptor } from './uploads/upload.decorators';

/**
 * File storage and the media library. Global: temples, events, governance,
 * expenses and content all reference media through MediaService.
 */
@Global()
@Module({
  imports: [
    SequelizeModule.forFeature([Media]),
    StorageModule.forRootAsync({
      inject: [storageConfig.KEY],
      useFactory: (config: StorageConfig) => buildStorageOptions(config),
    }),
  ],
  controllers: [MediaAdminController, MediaPublicController],
  providers: [MediaService, DiscardUploadOnErrorInterceptor],
  exports: [MediaService, DiscardUploadOnErrorInterceptor],
})
export class MediaModule {}
