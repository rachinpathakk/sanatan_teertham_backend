import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import { PatchType } from '../../../common/dto/patch-type';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { SearchQueryDto } from '../../../common/dto/sort-query.dto';
import {
  OptionalNotNull,
  QueryBoolean,
  Trim,
  TrimLowercase,
} from '../../../common/validators/validation.decorators';
import {
  TestimonialContext,
  TestimonialModerationStatus,
} from '../content.enums';

export const TESTIMONIAL_LIMITS = Object.freeze({
  displayName: 100,
  title: 150,
  contentMin: 30,
  contentMax: 2000,
  location: 100,
  relationship: 150,
  note: 1000,
});

/** The public-facing fields, shared by the public form and the staff editor. */
class TestimonialFieldsDto {
  @ApiProperty({
    maxLength: TESTIMONIAL_LIMITS.displayName,
    description:
      'The name to show, e.g. a first name. It need not be a full name.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(TESTIMONIAL_LIMITS.displayName)
  displayName: string;

  @ApiPropertyOptional({
    maxLength: TESTIMONIAL_LIMITS.title,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(TESTIMONIAL_LIMITS.title)
  title?: string | null;

  @ApiProperty({
    minLength: TESTIMONIAL_LIMITS.contentMin,
    maxLength: TESTIMONIAL_LIMITS.contentMax,
    description: 'Plain text. Shown as written; never rendered as HTML.',
  })
  @Trim()
  @IsString()
  @MinLength(TESTIMONIAL_LIMITS.contentMin)
  @MaxLength(TESTIMONIAL_LIMITS.contentMax)
  content: string;

  @ApiPropertyOptional({
    maxLength: TESTIMONIAL_LIMITS.location,
    nullable: true,
    type: String,
    description: 'A city or region, only if the person wants it shown.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(TESTIMONIAL_LIMITS.location)
  location?: string | null;

  @ApiPropertyOptional({
    enum: TestimonialContext,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsEnum(TestimonialContext)
  context?: TestimonialContext | null;

  @ApiPropertyOptional({
    maxLength: TESTIMONIAL_LIMITS.relationship,
    nullable: true,
    type: String,
    description:
      'E.g. "Volunteer at the annadaan seva", if they choose to say.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(TESTIMONIAL_LIMITS.relationship)
  relationship?: string | null;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 5,
    nullable: true,
    type: Number,
    description: 'Optional: how the person rates their experience, 1 to 5.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number | null;
}

/** POST /testimonials: a visitor's submission. Never published automatically. */
export class SubmitTestimonialDto extends TestimonialFieldsDto {
  @ApiPropertyOptional({
    maxLength: 254,
    nullable: true,
    type: String,
    description:
      'Optional, staff-only: used only to ask about the submission. Never shown publicly.',
  })
  @IsOptional()
  @TrimLowercase()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiProperty({
    enum: [true],
    description:
      'Must be true: the person agrees that their name, words and any location given may be shown on the website after review.',
  })
  @Equals(true, {
    message: 'consentToPublish must be accepted to submit a testimonial',
  })
  consentToPublish: boolean;

  @ApiPropertyOptional({
    description: 'Leave empty. A spam trap the website hides from people.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

/** Staff: entering a testimonial received in writing, or editing one. */
export class CreateTestimonialDto extends TestimonialFieldsDto {
  @ApiProperty({
    description:
      'Whether the person has agreed to publication. Required to approve or publish.',
  })
  @IsBoolean()
  consentToPublish: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'A public image, used only with the person’s consent.',
  })
  @IsOptional()
  @IsUUID('4')
  profileMediaId?: string | null;

  @ApiPropertyOptional({ default: 0, minimum: 0, maximum: 10000 })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;
}

export class UpdateTestimonialDto extends PatchType(CreateTestimonialDto) {
  @ApiPropertyOptional({
    description: 'Only a published testimonial can be featured.',
  })
  @OptionalNotNull()
  @IsBoolean()
  isFeatured?: boolean;
}

export class ModerateTestimonialDto {
  @ApiPropertyOptional({
    maxLength: TESTIMONIAL_LIMITS.note,
    nullable: true,
    type: String,
    description: 'Staff-only note on the decision.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(TESTIMONIAL_LIMITS.note)
  note?: string | null;
}

export class ListTestimonialsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: TestimonialModerationStatus })
  @IsOptional()
  @IsEnum(TestimonialModerationStatus)
  moderationStatus?: TestimonialModerationStatus;

  @ApiPropertyOptional({ type: Boolean, description: 'Published ones only.' })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  published?: boolean;
}

export class PublicListTestimonialsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ type: Boolean, description: 'Featured ones only.' })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  featured?: boolean;
}
