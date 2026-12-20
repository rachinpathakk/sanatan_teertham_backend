import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { Temple } from '../temples/models/temple.model';
import { User } from '../users/models/user.model';
import {
  ComplaintsAdminController,
  ContactInquiriesAdminController,
} from './controllers/communications-admin.controller';
import { CommunicationsPublicController } from './controllers/communications-public.controller';
import { Complaint } from './models/complaint.model';
import { ContactInquiry } from './models/contact-inquiry.model';
import { ComplaintsService } from './services/complaints.service';
import { ContactInquiriesService } from './services/contact-inquiries.service';

/** Contact-form messages and complaints: public submission, staff-only reading. */
@Module({
  imports: [
    SequelizeModule.forFeature([ContactInquiry, Complaint, Temple, User]),
  ],
  controllers: [
    ContactInquiriesAdminController,
    ComplaintsAdminController,
    CommunicationsPublicController,
  ],
  providers: [ContactInquiriesService, ComplaintsService],
})
export class CommunicationsModule {}
