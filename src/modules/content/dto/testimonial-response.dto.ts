import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { orNull } from '../../../common/utils/dto.util';
import type { MediaUrl } from '../../media/media.types';
import {
  TestimonialContext,
  TestimonialModerationStatus,
} from '../content.enums';
import type { Testimonial } from '../models/testimonial.model';

/** What the website shows: no email, moderation notes or staff ids. */
export class PublicTestimonialDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() displayName: string;
  @ApiPropertyOptional({ nullable: true, type: String }) title: string | null;
  @ApiProperty() content: string;
  @ApiPropertyOptional({ nullable: true, type: String }) location:
    string | null;
  @ApiPropertyOptional({
    enum: TestimonialContext,
    nullable: true,
    type: String,
  })
  context: TestimonialContext | null;
  @ApiPropertyOptional({ nullable: true, type: String }) relationship:
    string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 1,
    maximum: 5,
    description: 'The person’s own 1-5 rating; null when they gave none.',
  })
  rating: number | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  profileImageUrl: string | null;
  @ApiProperty() isFeatured: boolean;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  publishedAt: Date | null;

  protected static fill(
    dto: PublicTestimonialDto,
    row: Testimonial,
    mediaUrl: MediaUrl,
  ): void {
    Object.assign(dto, {
      id: row.id,
      displayName: row.displayName,
      title: orNull(row.title),
      content: row.content,
      location: orNull(row.location),
      context: orNull(row.context),
      relationship: orNull(row.relationship),
      rating: orNull(row.rating),
      profileImageUrl: mediaUrl(row.profileImage),
      isFeatured: row.isFeatured,
      publishedAt: orNull(row.publishedAt),
    });
  }

  static fromModel(row: Testimonial, mediaUrl: MediaUrl): PublicTestimonialDto {
    const dto = new PublicTestimonialDto();
    PublicTestimonialDto.fill(dto, row, mediaUrl);
    return dto;
  }
}

/** Staff view (content.read). */
export class TestimonialResponseDto extends PublicTestimonialDto {
  @ApiPropertyOptional({ nullable: true, type: String })
  submitterEmail: string | null;
  @ApiProperty() consentToPublish: boolean;
  @ApiProperty({ enum: TestimonialModerationStatus })
  moderationStatus: TestimonialModerationStatus;
  @ApiPropertyOptional({ nullable: true, type: String })
  moderationNote: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  moderatedBy: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  moderatedAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  profileMediaId: string | null;
  @ApiProperty() displayOrder: number;
  @ApiProperty({ format: 'date-time' }) submittedAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(
    row: Testimonial,
    mediaUrl: MediaUrl,
  ): TestimonialResponseDto {
    const dto = new TestimonialResponseDto();
    PublicTestimonialDto.fill(dto, row, mediaUrl);
    return Object.assign(dto, {
      submitterEmail: orNull(row.submitterEmail),
      consentToPublish: row.consentToPublish,
      moderationStatus: row.moderationStatus,
      moderationNote: orNull(row.moderationNote),
      moderatedBy: orNull(row.moderatedBy),
      moderatedAt: orNull(row.moderatedAt),
      profileMediaId: orNull(row.profileMediaId),
      displayOrder: row.displayOrder,
      submittedAt: row.submittedAt,
      updatedAt: row.updatedAt,
    });
  }
}

/**
 * Totals over published testimonials only. average is over the rated ones,
 * rounded to one decimal, and null when none is rated.
 */
export class TestimonialStatsDto {
  @ApiProperty({ description: 'Published testimonials.' }) total: number;
  @ApiProperty({ description: 'Of those, how many carry a rating.' })
  rated: number;
  @ApiPropertyOptional({ nullable: true, type: Number, example: 4.8 })
  average: number | null;
  @ApiProperty({
    description: 'Rated testimonials per star, keys "1" to "5".',
    example: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 4 },
    type: Object,
  })
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}

/** The reply to a public submission: nothing is echoed back. */
export class TestimonialReceiptDto {
  @ApiProperty({ example: true }) received: true;
  @ApiProperty({
    example:
      'Thank you for sharing your experience. It will appear on the website once our team has reviewed it.',
  })
  note: string;

  static of(): TestimonialReceiptDto {
    return Object.assign(new TestimonialReceiptDto(), {
      received: true as const,
      note: 'Thank you for sharing your experience. It will appear on the website once our team has reviewed it.',
    });
  }
}
