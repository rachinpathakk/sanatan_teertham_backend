import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { orNull } from '../../../common/utils/dto.util';
import {
  OptionalNotNull,
  QueryBoolean,
  Trim,
} from '../../../common/validators/validation.decorators';
import type { MediaUrl } from '../../media/media.types';
import { HomeSlidePlacement } from '../home.enums';
import type { HomeSlide } from '../models/home-slide.model';

/** A path on this website ("/donate", not "//…") or an https:// address. */
const CTA_LINK = /^(\/(?!\/)\S*|https:\/\/\S+)$/;

export class CreateHomeSlideDto {
  @ApiPropertyOptional({
    enum: HomeSlidePlacement,
    default: HomeSlidePlacement.Hero,
  })
  @OptionalNotNull()
  @IsEnum(HomeSlidePlacement)
  placement?: HomeSlidePlacement;

  @ApiPropertyOptional({
    maxLength: 120,
    nullable: true,
    type: String,
    example: 'सनातन परंपरा • सेवा • संस्कृति',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  eyebrow?: string | null;

  @ApiProperty({ maxLength: 150, example: 'Building Temples for Generations' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiPropertyOptional({ maxLength: 600, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(600)
  description?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'A public image. Without one the website shows its default background.',
  })
  @IsOptional()
  @IsUUID('4')
  imageMediaId?: string | null;

  @ApiPropertyOptional({
    maxLength: 60,
    nullable: true,
    type: String,
    description: 'Button text. Give ctaLink with it.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(60)
  ctaLabel?: string | null;

  @ApiPropertyOptional({
    maxLength: 300,
    nullable: true,
    type: String,
    example: '/donate',
    description:
      'A path on this website, such as /donate, or an https:// link.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  @Matches(CTA_LINK, {
    message: 'ctaLink must be a path such as /donate or an https:// address',
  })
  ctaLink?: string | null;

  @ApiPropertyOptional({ default: 0, minimum: 0, maximum: 10000 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;

  @ApiPropertyOptional({ default: true })
  @OptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateHomeSlideDto extends PatchType(CreateHomeSlideDto) {}

export class ListHomeSlidesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: HomeSlidePlacement })
  @IsOptional()
  @IsEnum(HomeSlidePlacement)
  placement?: HomeSlidePlacement;

  @ApiPropertyOptional({ type: Boolean })
  @QueryBoolean()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** What the website shows. */
export class PublicHomeSlideDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: HomeSlidePlacement }) placement: HomeSlidePlacement;
  @ApiPropertyOptional({ nullable: true, type: String }) eyebrow: string | null;
  @ApiProperty() title: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  description: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  imageUrl: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  imageAltText: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) ctaLabel:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) ctaLink: string | null;
  @ApiProperty() displayOrder: number;

  protected static fill(
    dto: PublicHomeSlideDto,
    row: HomeSlide,
    mediaUrl: MediaUrl,
  ): void {
    Object.assign(dto, {
      id: row.id,
      placement: row.placement,
      eyebrow: orNull(row.eyebrow),
      title: row.title,
      description: orNull(row.description),
      imageUrl: mediaUrl(row.image),
      imageAltText: row.image?.altText ?? null,
      ctaLabel: orNull(row.ctaLabel),
      ctaLink: orNull(row.ctaLink),
      displayOrder: row.displayOrder,
    });
  }

  static fromModel(row: HomeSlide, mediaUrl: MediaUrl): PublicHomeSlideDto {
    const dto = new PublicHomeSlideDto();
    PublicHomeSlideDto.fill(dto, row, mediaUrl);
    return dto;
  }
}

/** Staff view (content.read). */
export class HomeSlideResponseDto extends PublicHomeSlideDto {
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  imageMediaId: string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(row: HomeSlide, mediaUrl: MediaUrl): HomeSlideResponseDto {
    const dto = new HomeSlideResponseDto();
    PublicHomeSlideDto.fill(dto, row, mediaUrl);
    return Object.assign(dto, {
      imageMediaId: orNull(row.imageMediaId),
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
