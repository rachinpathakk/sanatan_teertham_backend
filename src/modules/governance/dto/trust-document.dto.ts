import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import {
  IsDateOnly,
  Trim,
} from '../../../common/validators/validation.decorators';
import { TrustDocumentStatus, TrustDocumentType } from '../governance.enums';

/** Metadata sent with the file (multipart form fields, so every value is text). */
export class UploadTrustDocumentDto {
  @ApiProperty({ maxLength: 200 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ enum: TrustDocumentType })
  @IsEnum(TrustDocumentType)
  documentType: TrustDocumentType;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 100,
    description: 'e.g. registration or certificate number',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  referenceNumber?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  issuedOn?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true, type: String })
  @IsOptional()
  @IsDateOnly()
  validUntil?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'The trustee the document concerns, if any.',
  })
  @IsOptional()
  @IsUUID('4')
  trusteeId?: string | null;
}

export class UpdateTrustDocumentDto extends PatchType(UploadTrustDocumentDto) {}

export class ListTrustDocumentsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: TrustDocumentType })
  @IsOptional()
  @IsEnum(TrustDocumentType)
  documentType?: TrustDocumentType;

  @ApiPropertyOptional({ enum: TrustDocumentStatus })
  @IsOptional()
  @IsEnum(TrustDocumentStatus)
  status?: TrustDocumentStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  trusteeId?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'Only documents valid until this date or earlier (renewals).',
  })
  @IsOptional()
  @IsDateOnly()
  validUntilBefore?: string;
}
