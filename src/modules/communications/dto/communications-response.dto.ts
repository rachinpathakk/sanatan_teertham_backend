import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { StaffMemberDto } from '../../users/dto/response/staff-member.dto';
import {
  ComplaintCategory,
  ComplaintStatus,
  InquiryStatus,
} from '../communications.enums';
import type { Complaint } from '../models/complaint.model';
import type { ContactInquiry } from '../models/contact-inquiry.model';

/** What the public sees after sending the contact form: nothing they did not type. */
export class ContactInquiryReceiptDto {
  @ApiProperty() received: boolean;

  static of(): ContactInquiryReceiptDto {
    return Object.assign(new ContactInquiryReceiptDto(), { received: true });
  }
}

export class ContactInquiryResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ nullable: true, type: String }) phone: string | null;
  @ApiProperty() subject: string;
  @ApiProperty() message: string;
  @ApiProperty({ enum: InquiryStatus }) status: InquiryStatus;
  @ApiPropertyOptional({ nullable: true, type: String }) internalNotes:
    string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  handledBy: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  respondedAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;

  static fromModel(inquiry: ContactInquiry): ContactInquiryResponseDto {
    return Object.assign(new ContactInquiryResponseDto(), {
      id: inquiry.id,
      name: inquiry.name,
      email: inquiry.email,
      phone: inquiry.phone ?? null,
      subject: inquiry.subject,
      message: inquiry.message,
      status: inquiry.status,
      internalNotes: inquiry.internalNotes ?? null,
      handledBy: inquiry.handledBy ?? null,
      respondedAt: inquiry.respondedAt ?? null,
      createdAt: inquiry.createdAt,
      updatedAt: inquiry.updatedAt,
    });
  }
}

/**
 * Public view of a complaint: its number and progress only. No name, contact
 * details, description or internal resolution notes.
 */
export class ComplaintStatusDto {
  @ApiProperty({ example: 'CMP-2026-000001' }) complaintNumber: string;
  @ApiProperty({ enum: ComplaintCategory }) category: ComplaintCategory;
  @ApiProperty({ enum: ComplaintStatus }) status: ComplaintStatus;
  @ApiProperty() submittedAt: Date;
  @ApiProperty() lastUpdatedAt: Date;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  resolvedAt: Date | null;

  static fromModel(complaint: Complaint): ComplaintStatusDto {
    return Object.assign(new ComplaintStatusDto(), {
      complaintNumber: complaint.complaintNumber,
      category: complaint.category,
      status: complaint.status,
      submittedAt: complaint.createdAt,
      lastUpdatedAt: complaint.updatedAt,
      resolvedAt: complaint.resolvedAt ?? null,
    });
  }
}

export class ComplaintTempleDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

export class ComplaintResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() complaintNumber: string;
  @ApiProperty() complainantName: string;
  @ApiPropertyOptional({ nullable: true, type: String }) email: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) phone: string | null;
  @ApiPropertyOptional({ type: ComplaintTempleDto, nullable: true })
  temple: ComplaintTempleDto | null;
  @ApiProperty({ enum: ComplaintCategory }) category: ComplaintCategory;
  @ApiProperty() subject: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: ComplaintStatus }) status: ComplaintStatus;
  @ApiPropertyOptional({ type: StaffMemberDto, nullable: true })
  assignee: StaffMemberDto | null;
  @ApiPropertyOptional({ nullable: true, type: String }) resolutionNotes:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  resolvedAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;

  static fromModel(complaint: Complaint): ComplaintResponseDto {
    return Object.assign(new ComplaintResponseDto(), {
      id: complaint.id,
      complaintNumber: complaint.complaintNumber,
      complainantName: complaint.complainantName,
      email: complaint.email ?? null,
      phone: complaint.phone ?? null,
      temple: complaint.temple
        ? { id: complaint.temple.id, name: complaint.temple.name }
        : null,
      category: complaint.category,
      subject: complaint.subject,
      description: complaint.description,
      status: complaint.status,
      assignee: StaffMemberDto.fromModel(complaint.assignee),
      resolutionNotes: complaint.resolutionNotes ?? null,
      resolvedAt: complaint.resolvedAt ?? null,
      createdAt: complaint.createdAt,
      updatedAt: complaint.updatedAt,
    });
  }
}
