import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { AccessControlModule } from '../access-control/access-control.module';
import { Temple } from '../temples/models/temple.model';
import { TemplesModule } from '../temples/temples.module';
import {
  DesignPrinciplesAdminController,
  DesignPrinciplesPublicController,
} from './controllers/design-principles.controller';
import { LegacyProjectsAdminController } from './controllers/legacy-projects-admin.controller';
import { TempleDevelopmentAdminController } from './controllers/temple-development-admin.controller';
import {
  LegacyProjectsPublicController,
  TempleDevelopmentPublicController,
} from './controllers/temple-development-public.controller';
import { TempleMilestonesAdminController } from './controllers/temple-milestones-admin.controller';
import { TempleScopeAdminController } from './controllers/temple-scope-admin.controller';
import { TempleUpdatesAdminController } from './controllers/temple-updates-admin.controller';
import { LegacyProject } from './models/legacy-project.model';
import { TempleComponent } from './models/temple-component.model';
import { TempleDesignPrinciple } from './models/temple-design-principle.model';
import { TempleDesignPrincipleLink } from './models/temple-design-principle-link.model';
import { TempleMilestone } from './models/temple-milestone.model';
import { TempleUpdate } from './models/temple-update.model';
import { TempleUpdateMedia } from './models/temple-update-media.model';
import { DesignPrinciplesService } from './services/design-principles.service';
import { LegacyProjectsService } from './services/legacy-projects.service';
import { TempleComponentsService } from './services/temple-components.service';
import { TempleDevelopmentDetailsService } from './services/temple-development-details.service';
import { TempleDevelopmentService } from './services/temple-development.service';
import { TempleFinanceService } from './services/temple-finance.service';
import { TempleUpdatesService } from './services/temple-updates.service';

/**
 * The development journey of a temple, as parts of the temple record: the
 * development plan and budget, milestones, progress updates,
 * scope and design principles, verified spending (from approved expenses)
 * and history. Also keeps the records of the former Projects module
 * read-only. There is no separate project: everything hangs off a temple.
 */
@Module({
  imports: [
    SequelizeModule.forFeature([
      Temple,
      TempleMilestone,
      TempleUpdate,
      TempleUpdateMedia,
      TempleComponent,
      TempleDesignPrinciple,
      TempleDesignPrincipleLink,
      LegacyProject,
    ]),
    TemplesModule,
    AccessControlModule,
  ],
  controllers: [
    TempleDevelopmentAdminController,
    TempleMilestonesAdminController,
    TempleUpdatesAdminController,
    TempleScopeAdminController,
    DesignPrinciplesAdminController,
    LegacyProjectsAdminController,
    TempleDevelopmentPublicController,
    LegacyProjectsPublicController,
    DesignPrinciplesPublicController,
  ],
  providers: [
    TempleDevelopmentService,
    TempleDevelopmentDetailsService,
    TempleUpdatesService,
    TempleComponentsService,
    TempleFinanceService,
    DesignPrinciplesService,
    LegacyProjectsService,
  ],
})
export class TempleDevelopmentModule {}
