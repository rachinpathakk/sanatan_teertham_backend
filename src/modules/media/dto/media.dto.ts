import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { Trim } from '../../../common/validators/validation.decorators';
import { MediaKind, type Media } from '../models/media.model';

export class UploadImageDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({
    maxLength: 300,
    description: 'Alternative text describing the image.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  altText?: string;
}

export class UpdateMediaDto {
  @ApiPropertyOptional({ maxLength: 200, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  @ApiPropertyOptional({ maxLength: 300, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  altText?: string | null;
}

export class ListMediaQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: MediaKind })
  @IsOptional()
  @IsEnum(MediaKind)
  kind?: MediaKind;

  @ApiPropertyOptional({
    description: 'Matches title, file name or alternative text.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class MediaResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: MediaKind }) kind: MediaKind;
  @ApiProperty({ example: 'image/jpeg' }) contentType: string;
  @ApiProperty({ example: 182044 }) sizeBytes: number;
  @ApiProperty({ example: 'gopuram.jpg' }) originalFilename: string;
  @ApiPropertyOptional({ nullable: true, type: String }) title: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) altText: string | null;
  @ApiProperty({
    example: '/api/v1/media/0b6f…/file',
    description: 'Where the file can be fetched.',
  })
  url: string;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;

  static fromModel(media: Media, url: string): MediaResponseDto {
    const dto = new MediaResponseDto();
    dto.id = media.id;
    dto.kind = media.kind;
    dto.contentType = media.contentType;
    dto.sizeBytes = media.sizeBytes;
    dto.originalFilename = media.originalFilename;
    dto.title = media.title ?? null;
    dto.altText = media.altText ?? null;
    dto.url = url;
    dto.createdAt = media.createdAt;
    return dto;
  }
}

/** Metadata of a private document; downloaded through its owner's endpoint. */
export class DocumentFileResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'application/pdf' }) contentType: string;
  @ApiProperty({ example: 523311 }) sizeBytes: number;
  @ApiProperty({ example: 'trust-deed.pdf' }) originalFilename: string;
  @ApiProperty({ format: 'date-time' }) uploadedAt: Date;

  static fromModel(media: Media): DocumentFileResponseDto {
    const dto = new DocumentFileResponseDto();
    dto.id = media.id;
    dto.contentType = media.contentType;
    dto.sizeBytes = media.sizeBytes;
    dto.originalFilename = media.originalFilename;
    dto.uploadedAt = media.createdAt;
    return dto;
  }
}
