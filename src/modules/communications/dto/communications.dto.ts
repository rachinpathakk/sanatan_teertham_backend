import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import {
  IsPhone,
  OptionalNotNull,
  Trim,
  TrimLowercase,
  TrimUppercase,
} from '../../../common/validators/validation.decorators';
import {
  ComplaintCategory,
  ComplaintStatus,
  InquiryStatus,
} from '../communications.enums';

// --- contact inquiries ------------------------------------------------------------------

export class CreateContactInquiryDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiProperty({ maxLength: 254 })
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsPhone()
  phone?: string | null;

  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  subject: string;

  @ApiProperty({ maxLength: 5000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  message: string;
}

export class UpdateContactInquiryDto {
  @ApiPropertyOptional({ enum: InquiryStatus })
  @OptionalNotNull()
  @IsEnum(InquiryStatus)
  status?: InquiryStatus;

  @ApiPropertyOptional({
    maxLength: 5000,
    nullable: true,
    type: String,
    description: 'Staff-only notes.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  internalNotes?: string | null;
}

export class ListContactInquiriesQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: InquiryStatus })
  @IsOptional()
  @IsEnum(InquiryStatus)
  status?: InquiryStatus;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Received from (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  receivedFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Received to (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  receivedTo?: string;
}

// --- complaints -------------------------------------------------------------------------

export class CreateComplaintDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  complainantName: string;

  @ApiPropertyOptional({
    description:
      'Email or phone is required; it is also needed to look up the status.',
  })
  @IsOptional()
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsPhone()
  phone?: string | null;

  @ApiPropertyOptional({
    description: 'Slug of the (published) temple the complaint is about.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(220)
  templeSlug?: string;

  @ApiProperty({ enum: ComplaintCategory })
  @IsEnum(ComplaintCategory)
  category: ComplaintCategory;

  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  subject: string;

  @ApiProperty({ maxLength: 5000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  description: string;
}

export class ComplaintStatusLookupDto {
  @ApiProperty({ example: 'CMP-2026-000001' })
  @TrimUppercase()
  @Matches(/^CMP-\d{4}-\d{6,}$/, {
    message: 'complaintNumber must look like CMP-2026-000001',
  })
  complaintNumber: string;

  @ApiPropertyOptional({
    description: 'The email given with the complaint (or give phone).',
  })
  @IsOptional()
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({
    description: 'The phone given with the complaint (or give email).',
  })
  @IsOptional()
  @Trim()
  @IsPhone()
  phone?: string;
}

export class UpdateComplaintDto {
  @ApiPropertyOptional({ enum: ComplaintCategory })
  @OptionalNotNull()
  @IsEnum(ComplaintCategory)
  category?: ComplaintCategory;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Staff member handling it; null to unassign.',
  })
  @IsOptional()
  @IsUUID('4')
  assignedTo?: string | null;
}

export class ChangeComplaintStatusDto {
  @ApiProperty({ enum: ComplaintStatus })
  @IsEnum(ComplaintStatus)
  status: ComplaintStatus;

  @ApiPropertyOptional({
    maxLength: 5000,
    description:
      'Required when moving to RESOLVED, CLOSED or REJECTED. Internal; never shown publicly.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  resolutionNotes?: string;
}

const COMPLAINT_SORT_FIELDS = ['createdAt', 'updatedAt'] as const;

export class ListComplaintsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: ComplaintStatus })
  @IsOptional()
  @IsEnum(ComplaintStatus)
  status?: ComplaintStatus;

  @ApiPropertyOptional({ enum: ComplaintCategory })
  @IsOptional()
  @IsEnum(ComplaintCategory)
  category?: ComplaintCategory;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  templeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  assignedTo?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Filed from (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Filed to (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdTo?: string;

  @ApiPropertyOptional({ enum: COMPLAINT_SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(COMPLAINT_SORT_FIELDS)
  sortBy: (typeof COMPLAINT_SORT_FIELDS)[number] = 'createdAt';
}
