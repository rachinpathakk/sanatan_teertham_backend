import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { orNull, pickFields } from '../../../common/utils/dto.util';
import type { MediaUrl } from '../../media/media.types';
import {
  TrustDocumentStatus,
  TrustDocumentType,
  TrusteeStatus,
} from '../governance.enums';
import type { TrustDocument } from '../models/trust-document.model';
import type { Trustee } from '../models/trustee.model';
import type { TrusteeTerm } from '../models/trustee-term.model';

export class TrusteeTermResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) trusteeId: string;
  @ApiProperty() designation: string;
  @ApiProperty({ format: 'date' }) startDate: string;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  endDate: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) notes: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  createdBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromModel(term: TrusteeTerm): TrusteeTermResponseDto {
    return Object.assign(new TrusteeTermResponseDto(), {
      ...pickFields(term, [
        'id',
        'trusteeId',
        'designation',
        'startDate',
        'createdAt',
        'updatedAt',
      ]),
      endDate: orNull(term.endDate),
      notes: orNull(term.notes),
      createdBy: orNull(term.createdBy),
    });
  }
}

/** What the website shows about a trustee: no contact details. */
export class PublicTrusteeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() fullName: string;
  @ApiProperty() designation: string;
  @ApiPropertyOptional({ nullable: true, type: String }) occupation:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  professionalBackground: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) photoUrl:
    string | null;
  @ApiProperty({ format: 'date' }) appointmentDate: string;

  protected static fill(
    dto: PublicTrusteeDto,
    trustee: Trustee,
    mediaUrl: MediaUrl,
  ): void {
    Object.assign(dto, {
      ...pickFields(trustee, [
        'id',
        'fullName',
        'designation',
        'appointmentDate',
      ]),
      occupation: orNull(trustee.occupation),
      professionalBackground: orNull(trustee.professionalBackground),
      photoUrl: mediaUrl(trustee.photo),
    });
  }

  static fromModel(trustee: Trustee, mediaUrl: MediaUrl): PublicTrusteeDto {
    const dto = new PublicTrusteeDto();
    PublicTrusteeDto.fill(dto, trustee, mediaUrl);
    return dto;
  }
}

export class TrusteeResponseDto extends PublicTrusteeDto {
  @ApiPropertyOptional({ nullable: true, type: String }) email: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) phone: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) address: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  photoMediaId: string | null;
  @ApiProperty({ enum: TrusteeStatus }) status: TrusteeStatus;
  @ApiProperty() displayOrder: number;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  createdBy: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  updatedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(trustee: Trustee, mediaUrl: MediaUrl): TrusteeResponseDto {
    const dto = new TrusteeResponseDto();
    PublicTrusteeDto.fill(dto, trustee, mediaUrl);
    Object.assign(dto, {
      ...pickFields(trustee, [
        'status',
        'displayOrder',
        'createdAt',
        'updatedAt',
      ]),
      email: orNull(trustee.email),
      phone: orNull(trustee.phone),
      address: orNull(trustee.address),
      photoMediaId: orNull(trustee.photoMediaId),
      createdBy: orNull(trustee.createdBy),
      updatedBy: orNull(trustee.updatedBy),
    });
    return dto;
  }
}

export class TrustDocumentFileDto {
  @ApiProperty() originalFilename: string;
  @ApiProperty({ example: 'application/pdf' }) contentType: string;
  @ApiProperty() sizeBytes: number;
}

export class TrustDocumentTrusteeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() fullName: string;
}

export class TrustDocumentResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: TrustDocumentType }) documentType: TrustDocumentType;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) referenceNumber:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  issuedOn: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date' })
  validUntil: string | null;
  @ApiProperty({ enum: TrustDocumentStatus }) status: TrustDocumentStatus;
  @ApiPropertyOptional({ type: TrustDocumentTrusteeDto, nullable: true })
  trustee: TrustDocumentTrusteeDto | null;
  @ApiProperty({
    type: TrustDocumentFileDto,
    description: 'Download with GET /admin/trust-documents/{id}/file.',
  })
  file: TrustDocumentFileDto;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  uploadedBy: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromModel(document: TrustDocument): TrustDocumentResponseDto {
    return Object.assign(new TrustDocumentResponseDto(), {
      ...pickFields(document, [
        'id',
        'title',
        'documentType',
        'status',
        'createdAt',
        'updatedAt',
      ]),
      description: orNull(document.description),
      referenceNumber: orNull(document.referenceNumber),
      issuedOn: orNull(document.issuedOn),
      validUntil: orNull(document.validUntil),
      trustee: document.trustee
        ? Object.assign(
            new TrustDocumentTrusteeDto(),
            pickFields(document.trustee, ['id', 'fullName']),
          )
        : null,
      file: document.file
        ? Object.assign(
            new TrustDocumentFileDto(),
            pickFields(document.file, [
              'originalFilename',
              'contentType',
              'sizeBytes',
            ]),
          )
        : undefined,
      uploadedBy: orNull(document.uploadedBy),
    });
  }
}
