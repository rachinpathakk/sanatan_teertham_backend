import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import {
  FacilitiesAdminController,
  FacilitiesPublicController,
} from './controllers/facilities.controller';
import { TemplesAdminController } from './controllers/temples-admin.controller';
import { TemplesPublicController } from './controllers/temples-public.controller';
import { Facility } from './models/facility.model';
import { Temple } from './models/temple.model';
import { TempleFacility } from './models/temple-facility.model';
import { TempleMedia } from './models/temple-media.model';
import { TemplePolicy } from './models/temple-policy.model';
import { TempleSchedule } from './models/temple-schedule.model';
import { FacilitiesService } from './services/facilities.service';
import { TempleDetailsService } from './services/temple-details.service';
import { TempleMediaService } from './services/temple-media.service';
import { TempleStatusService } from './services/temple-status.service';
import { TemplesService } from './services/temples.service';
import { TempleMilestone } from '../temple-development/models/temple-milestone.model';

/**
 * Temples: the one record for each temple's whole life (basic information,
 * development and visitor statuses, the facility catalogue, facilities,
 * policies, schedules and all photos, videos and documents). The development
 * records (plan, budget, milestones, updates, scope) are in
 * TempleDevelopmentModule, which builds on this module.
 */
@Module({
  imports: [
    SequelizeModule.forFeature([
      Temple,
      Facility,
      TempleFacility,
      TemplePolicy,
      TempleSchedule,
      TempleMedia,
      // Read here to attach media to milestones.
      TempleMilestone,
    ]),
  ],
  controllers: [
    TemplesAdminController,
    TemplesPublicController,
    FacilitiesAdminController,
    FacilitiesPublicController,
  ],
  providers: [
    TemplesService,
    TempleDetailsService,
    TempleMediaService,
    TempleStatusService,
    FacilitiesService,
  ],
  exports: [TemplesService, TempleStatusService, TempleMediaService],
})
export class TemplesModule {}
