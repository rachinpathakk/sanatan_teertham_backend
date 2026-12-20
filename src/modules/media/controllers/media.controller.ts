import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
} from '@nestjs/common';
import type { StoredUpload } from '@nestjs/storage';
import { ApiBody, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import {
  ResponseMessage,
  SkipResponseWrap,
} from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  ListMediaQueryDto,
  MediaResponseDto,
  UpdateMediaDto,
  UploadImageDto,
} from '../dto/media.dto';
import { MediaService } from '../services/media.service';
import {
  FILE_PART_SCHEMA,
  PublicDocumentUpload,
  PublicImageUpload,
  PublicVideoUpload,
} from '../uploads/upload.decorators';

@ApiTags('Admin: Media library')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/media', version: '1' })
export class MediaAdminController {
  constructor(private readonly mediaService: MediaService) {}

  @Post()
  @RequirePermissions(PermissionCode.MediaUpload)
  @PublicImageUpload()
  @ApiOperation({
    summary: 'Upload a website image',
    description:
      'JPEG, PNG, WebP, GIF or AVIF up to 10 MB. The type is detected from the file content.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        ...FILE_PART_SCHEMA,
        title: { type: 'string' },
        altText: { type: 'string' },
      },
    },
  })
  @ApiWrappedResponse(MediaResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  )
  @ResponseMessage('Image uploaded successfully')
  async upload(
    @UploadedFile() file: StoredUpload | undefined,
    @Body() dto: UploadImageDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<MediaResponseDto> {
    const media = await this.mediaService.createLibraryFile(file, dto, actor);
    return MediaResponseDto.fromModel(
      media,
      this.mediaService.publicUrl(media),
    );
  }

  @Post('videos')
  @RequirePermissions(PermissionCode.MediaUpload)
  @PublicVideoUpload()
  @ApiOperation({
    summary: 'Upload a website video',
    description:
      'MP4, WebM or QuickTime (.mov) up to 200 MB; the type is detected from the file content. ' +
      'The upload may take up to 10 minutes. Attach the returned id to a temple gallery, facility, policy or event. ' +
      'Use title as the caption and altText as a short description for accessibility.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        ...FILE_PART_SCHEMA,
        title: { type: 'string' },
        altText: { type: 'string' },
      },
    },
  })
  @ApiWrappedResponse(MediaResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  )
  @ResponseMessage('Video uploaded successfully')
  async uploadVideo(
    @UploadedFile() file: StoredUpload | undefined,
    @Body() dto: UploadImageDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<MediaResponseDto> {
    const media = await this.mediaService.createLibraryFile(file, dto, actor);
    return MediaResponseDto.fromModel(
      media,
      this.mediaService.publicUrl(media),
    );
  }

  @Post('documents')
  @RequirePermissions(PermissionCode.MediaUpload)
  @PublicDocumentUpload()
  @ApiOperation({
    summary: 'Upload a public website document (PDF)',
    description:
      'PDF up to 20 MB; the type is detected from the file content. The file is PUBLIC: anyone with the URL can read it. ' +
      'Use it for documents meant for the public, such as an approved temple plan, and attach it to a temple ' +
      '(mediaType DOCUMENT) or a progress update. Never upload sale deeds, legal papers or personal data here.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        ...FILE_PART_SCHEMA,
        title: { type: 'string' },
        altText: { type: 'string' },
      },
    },
  })
  @ApiWrappedResponse(MediaResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  )
  @ResponseMessage('Document uploaded successfully')
  async uploadDocument(
    @UploadedFile() file: StoredUpload | undefined,
    @Body() dto: UploadImageDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<MediaResponseDto> {
    const media = await this.mediaService.createLibraryFile(file, dto, actor);
    return MediaResponseDto.fromModel(
      media,
      this.mediaService.publicUrl(media),
    );
  }

  @Get()
  @RequirePermissions(PermissionCode.MediaRead)
  @ApiOperation({ summary: 'Browse the media library (public website files)' })
  @ApiPaginatedResponse(MediaResponseDto)
  @ResponseMessage('Media retrieved successfully')
  async list(
    @Query() query: ListMediaQueryDto,
  ): Promise<PaginatedResult<MediaResponseDto>> {
    return (await this.mediaService.list(query)).map((media) =>
      MediaResponseDto.fromModel(media, this.mediaService.publicUrl(media)),
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.MediaRead)
  @ApiOperation({ summary: 'Get one library file' })
  @ApiWrappedResponse(MediaResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Media retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<MediaResponseDto> {
    const media = await this.mediaService.getPublic(id);
    return MediaResponseDto.fromModel(
      media,
      this.mediaService.publicUrl(media),
    );
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.MediaManage)
  @ApiOperation({ summary: "Update a file's title or alternative text" })
  @ApiWrappedResponse(MediaResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Media updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateMediaDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<MediaResponseDto> {
    const media = await this.mediaService.update(id, dto, actor);
    return MediaResponseDto.fromModel(
      media,
      this.mediaService.publicUrl(media),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.MediaManage)
  @ApiOperation({ summary: 'Delete a library file that nothing uses any more' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Media deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.mediaService.delete(id, actor);
    return null;
  }
}

@ApiTags('Public: Media')
@Controller({ path: 'media', version: '1' })
export class MediaPublicController {
  constructor(private readonly mediaService: MediaService) {}

  @Public()
  @Get(':id/file')
  @SkipResponseWrap()
  @ApiOperation({
    summary:
      'Download a public website file (images and videos of temples, events, pages…); supports Range requests for video streaming',
  })
  @ApiProduces('image/*', 'video/*', 'application/pdf')
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  async file(
    @Param('id', uuidParam('id')) id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    return this.mediaService.serve(
      await this.mediaService.getPublic(id),
      req,
      res,
    );
  }
}
