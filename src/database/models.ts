import type { ModelCtor } from 'sequelize-typescript';

import { Permission } from '../modules/access-control/models/permission.model';
import { Role } from '../modules/access-control/models/role.model';
import { RolePermission } from '../modules/access-control/models/role-permission.model';
import { UserRole } from '../modules/access-control/models/user-role.model';
import { AuditLog } from '../modules/audit/models/audit-log.model';
import { Donation } from '../modules/donations/models/donation.model';
import { DonationPaymentTransaction } from '../modules/donations/models/donation-payment-transaction.model';
import { PaymentWebhookEvent } from '../modules/payments/models/payment-webhook-event.model';
import { Event } from '../modules/events/models/event.model';
import { EventVenue } from '../modules/events/models/event-venue.model';
import { EventTicketType } from '../modules/events/models/event-ticket-type.model';
import { EventRegistration } from '../modules/events/models/event-registration.model';
import { EventPaymentTransaction } from '../modules/events/models/event-payment-transaction.model';
import { EventGuest } from '../modules/events/models/event-guest.model';
import { EventMedia } from '../modules/events/models/event-media.model';
import { Page } from '../modules/content/models/page.model';
import { Category } from '../modules/content/models/category.model';
import { Article } from '../modules/content/models/article.model';
import { ArticleCategory } from '../modules/content/models/article-category.model';
import { Testimonial } from '../modules/content/models/testimonial.model';
import { HomeSlide } from '../modules/home/models/home-slide.model';
import { ContactInquiry } from '../modules/communications/models/contact-inquiry.model';
import { Complaint } from '../modules/communications/models/complaint.model';
import { Expense } from '../modules/expenses/models/expense.model';
import { ExpenseCategory } from '../modules/expenses/models/expense-category.model';
import { TrustDocument } from '../modules/governance/models/trust-document.model';
import { Trustee } from '../modules/governance/models/trustee.model';
import { TrusteeTerm } from '../modules/governance/models/trustee-term.model';
import { Media } from '../modules/media/models/media.model';
import { LandParcel } from '../modules/temple-development/models/land-parcel.model';
import { LegacyProject } from '../modules/temple-development/models/legacy-project.model';
import { TempleComponent } from '../modules/temple-development/models/temple-component.model';
import { TempleDesignPrinciple } from '../modules/temple-development/models/temple-design-principle.model';
import { TempleDesignPrincipleLink } from '../modules/temple-development/models/temple-design-principle-link.model';
import { TempleMilestone } from '../modules/temple-development/models/temple-milestone.model';
import { TempleUpdate } from '../modules/temple-development/models/temple-update.model';
import { TempleUpdateMedia } from '../modules/temple-development/models/temple-update-media.model';
import { Facility } from '../modules/temples/models/facility.model';
import { Temple } from '../modules/temples/models/temple.model';
import { TempleFacility } from '../modules/temples/models/temple-facility.model';
import { TemplePolicy } from '../modules/temples/models/temple-policy.model';
import { TempleMedia } from '../modules/temples/models/temple-media.model';
import { TempleSchedule } from '../modules/temples/models/temple-schedule.model';
import { RefreshToken } from '../modules/auth/models/refresh-token.model';
import { User } from '../modules/users/models/user.model';

/**
 * Central model registry. Add every new Sequelize model here AND create a
 * migration for its table: models describe tables, migrations create them.
 */
export const DATABASE_MODELS: ModelCtor[] = [
  // Identity and access
  User,
  RefreshToken,
  Role,
  Permission,
  RolePermission,
  UserRole,
  AuditLog,
  Media,
  // Governance
  Trustee,
  TrusteeTerm,
  TrustDocument,
  // Temples (one record for the whole temple lifecycle) and facilities
  Temple,
  Facility,
  TempleFacility,
  TemplePolicy,
  TempleSchedule,
  TempleMedia,
  // Temple development: historical land records, milestones, progress updates, scope
  LandParcel,
  TempleMilestone,
  TempleUpdate,
  TempleUpdateMedia,
  TempleComponent,
  TempleDesignPrinciple,
  TempleDesignPrincipleLink,
  // Read-only history of the former Projects module
  LegacyProject,
  // Payments and donations
  PaymentWebhookEvent,
  Donation,
  DonationPaymentTransaction,
  // Expenses
  ExpenseCategory,
  Expense,
  // Events
  Event,
  EventVenue,
  EventTicketType,
  EventRegistration,
  EventPaymentTransaction,
  EventGuest,
  EventMedia,
  // Website content
  Page,
  Category,
  Article,
  ArticleCategory,
  Testimonial,
  HomeSlide,
  // Communication
  ContactInquiry,
  Complaint,
];
