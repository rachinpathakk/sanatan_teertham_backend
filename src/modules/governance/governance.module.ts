import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { TrustDocumentsController } from './controllers/trust-documents.controller';
import {
  TrusteesAdminController,
  TrusteesPublicController,
} from './controllers/trustees.controller';
import { TrustDocument } from './models/trust-document.model';
import { Trustee } from './models/trustee.model';
import { TrusteeTerm } from './models/trustee-term.model';
import { TrustDocumentsService } from './services/trust-documents.service';
import { TrusteesService } from './services/trustees.service';

/** Trustees (not login users), their terms of office and private trust documents. */
@Module({
  imports: [SequelizeModule.forFeature([Trustee, TrusteeTerm, TrustDocument])],
  controllers: [
    TrusteesAdminController,
    TrusteesPublicController,
    TrustDocumentsController,
  ],
  providers: [TrusteesService, TrustDocumentsService],
})
export class GovernanceModule {}
