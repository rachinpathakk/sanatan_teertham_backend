import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { ContentModule } from '../content/content.module';
import { FinanceModule } from '../finance/finance.module';
import { TemplesModule } from '../temples/temples.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';
import { HomeSlidesAdminController } from './home-slides.controller';
import { HomeSlidesService } from './home-slides.service';
import { HomeSlide } from './models/home-slide.model';

/**
 * The public homepage summary (GET /v1/home/summary, read-only) and the
 * staff-managed hero slides and About photographs (/v1/admin/home-slides).
 */
@Module({
  imports: [
    SequelizeModule.forFeature([HomeSlide]),
    TemplesModule,
    FinanceModule,
    ContentModule,
  ],
  controllers: [HomeController, HomeSlidesAdminController],
  providers: [HomeService, HomeSlidesService],
})
export class HomeModule {}
