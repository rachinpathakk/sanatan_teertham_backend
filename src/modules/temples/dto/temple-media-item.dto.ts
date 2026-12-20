import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { orNull } from '../../../common/utils/dto.util';
import type { MediaUrl } from '../../media/media.types';
import { MediaKind } from '../../media/models/media.model';
import type { TempleMedia } from '../models/temple-media.model';

/**
 * A photo or video of a temple, one of its facilities or rules. Kept apart from
 * the other temple DTOs so the temple and temple-development DTOs can both use
 * it without importing each other.
 */
export class TempleMediaItemDto {
  @ApiProperty({ format: 'uuid', description: 'Id of the temple media item.' })
  id: string;
  @ApiProperty({ format: 'uuid' }) mediaId: string;
  @ApiProperty({
    enum: MediaKind,
    description: 'Render <img> for IMAGE and <video> for VIDEO.',
  })
  kind: MediaKind;
  @ApiProperty({ example: 'video/mp4' }) contentType: string;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '/api/v1/media/0b6f…/file',
  })
  url: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: "The item's caption, else the file title.",
  })
  caption: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) title: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) altText: string | null;
  @ApiProperty() displayOrder: number;

  protected static fill(
    dto: TempleMediaItemDto,
    item: TempleMedia,
    mediaUrl: MediaUrl,
  ): void {
    Object.assign(dto, {
      id: item.id,
      mediaId: item.mediaId,
      kind: item.media?.kind,
      contentType: item.media?.contentType,
      url: mediaUrl(item.media),
      caption: item.caption ?? item.media?.title ?? null,
      title: item.media?.title ?? null,
      altText: item.media?.altText ?? null,
      displayOrder: item.displayOrder,
    });
  }

  static fromModel(item: TempleMedia, mediaUrl: MediaUrl): TempleMediaItemDto {
    const dto = new TempleMediaItemDto();
    TempleMediaItemDto.fill(dto, item, mediaUrl);
    return dto;
  }
}

/** Administrative view of a temple media item: also says where it is shown and whether it is public. */
export class TempleMediaResponseDto extends TempleMediaItemDto {
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Set when shown on a facility.',
  })
  templeFacilityId: string | null;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Set when shown on a policy.',
  })
  templePolicyId: string | null;
  @ApiProperty({ description: 'Shown on the public temple page.' })
  isPublic: boolean;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'The item caption as stored (no fallback).',
  })
  ownCaption: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static fromAdmin(
    item: TempleMedia,
    mediaUrl: MediaUrl,
  ): TempleMediaResponseDto {
    const dto = new TempleMediaResponseDto();
    TempleMediaItemDto.fill(dto, item, mediaUrl);
    Object.assign(dto, {
      templeFacilityId: orNull(item.templeFacilityId),
      templePolicyId: orNull(item.templePolicyId),
      isPublic: item.isPublic,
      ownCaption: orNull(item.caption),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
    return dto;
  }
}
