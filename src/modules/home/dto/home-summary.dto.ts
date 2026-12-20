import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { orNull } from '../../../common/utils/dto.util';
import { ArticleSummaryDto } from '../../content/dto/content-response.dto';
import {
  PublicTestimonialDto,
  TestimonialStatsDto,
} from '../../content/dto/testimonial-response.dto';
import { AmountCountDto } from '../../finance/dto/finance.dto';
import type { MediaUrl } from '../../media/media.types';
import type { Temple } from '../../temples/models/temple.model';
import {
  DevelopmentStatus,
  OperationalStatus,
} from '../../temples/temples.enums';
import { PublicHomeSlideDto } from './home-slide.dto';

/**
 * Published temples counted by development status.
 */
export class HomeDevelopmentCountsDto {
  @ApiProperty({ description: 'Development status COMPLETED.' })
  completed: number;
  @ApiProperty({
    description: 'WORK_STARTED or UNDER_RENOVATION (work under way).',
  })
  ongoing: number;
  @ApiProperty({
    description: 'LAND_PURCHASED (work has not started).',
  })
  upcoming: number;
  @ApiProperty({ description: 'ON_HOLD.' })
  onHold: number;
}

/**
 * SUCCESS donations and the expenses the trust chose to show, all time.
 * No balance is shown on the homepage, and nothing links a donation to a
 * temple: contributions are pooled and allocated by the organisation.
 */
export class HomeFinanceDto {
  @ApiProperty({ example: 'INR' }) currency: string;
  @ApiProperty({ type: AmountCountDto }) donationsReceived: AmountCountDto;
  @ApiProperty({ type: AmountCountDto }) publishedExpenses: AmountCountDto;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'When the newest counted donation was received. Null when there is none.',
  })
  lastRecordedAt: Date | null;
}

export enum HomePlaceKind {
  Temple = 'TEMPLE',
}

/**
 * A card in the homepage temple sliders: a published temple, with what the
 * card shows and the slug of its page.
 */
export class HomePlaceDto {
  @ApiProperty({
    enum: HomePlaceKind,
    description: 'Always TEMPLE: links to /temples/:slug.',
  })
  kind: HomePlaceKind;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty({ enum: DevelopmentStatus })
  developmentStatus: DevelopmentStatus;
  @ApiProperty({
    enum: OperationalStatus,
    description: 'Visitor availability, independent of the development status.',
  })
  operationalStatus: OperationalStatus;
  @ApiProperty({
    deprecated: true,
    description: 'The development stage; use developmentStatus.',
  })
  status: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  shortDescription: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) city: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) district:
    string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) state: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  imageUrl: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  imageAltText: string | null;

  static fromTemple(temple: Temple, mediaUrl: MediaUrl): HomePlaceDto {
    return Object.assign(new HomePlaceDto(), {
      kind: HomePlaceKind.Temple,
      name: temple.name,
      slug: temple.slug,
      developmentStatus: temple.developmentStatus,
      operationalStatus: temple.operationalStatus,
      status: temple.developmentStatus,
      shortDescription: orNull(temple.shortDescription),
      city: orNull(temple.city),
      district: orNull(temple.district),
      state: orNull(temple.state),
      imageUrl: mediaUrl(temple.mainImage),
      imageAltText: temple.mainImage?.altText ?? null,
    });
  }
}

/**
 * Totals behind the temple sliders, counted the way the temples page filters
 * them.
 */
export class HomeTempleCountsDto {
  @ApiProperty({
    description: 'Published temples whose building is COMPLETED.',
  })
  completed: number;
  @ApiProperty({
    description:
      'Published temples under development: every status but COMPLETED.',
  })
  ongoing: number;
  @ApiProperty({ description: 'Published temples open for visitors.' })
  open: number;
  @ApiProperty({ description: 'Published temples TEMPORARILY_CLOSED.' })
  temporarilyClosed: number;
}

export class HomeSlidesDto {
  @ApiProperty({
    type: [PublicHomeSlideDto],
    description:
      'Active hero slides in display order. Empty until staff add some.',
  })
  hero: PublicHomeSlideDto[];
  @ApiProperty({
    type: [PublicHomeSlideDto],
    description: 'Active photographs for the About summary.',
  })
  about: PublicHomeSlideDto[];
}

export class HomeSummaryDto {
  @ApiProperty({ type: HomeSlidesDto }) slides: HomeSlidesDto;
  @ApiProperty({ type: HomeTempleCountsDto }) temples: HomeTempleCountsDto;
  @ApiProperty({
    type: [HomePlaceDto],
    description:
      'Up to 8 temples whose building is COMPLETED, by display order then newest.',
  })
  completedTemples: HomePlaceDto[];
  @ApiProperty({
    type: [HomePlaceDto],
    description:
      'Up to 8 temples under development (work not started, started, on hold or renovation).',
  })
  ongoingTemples: HomePlaceDto[];
  @ApiProperty({ type: TestimonialStatsDto })
  testimonialStats: TestimonialStatsDto;
  @ApiProperty({ type: HomeDevelopmentCountsDto })
  development: HomeDevelopmentCountsDto;
  @ApiProperty({ type: HomeFinanceDto }) finance: HomeFinanceDto;
  @ApiProperty({
    type: [PublicTestimonialDto],
    description: 'Up to 8 published testimonials, featured first.',
  })
  testimonials: PublicTestimonialDto[];
  @ApiProperty({
    type: [ArticleSummaryDto],
    description: 'The 3 newest Insights & Stories.',
  })
  insights: ArticleSummaryDto[];
  @ApiProperty({ format: 'date-time' }) generatedAt: Date;
}
