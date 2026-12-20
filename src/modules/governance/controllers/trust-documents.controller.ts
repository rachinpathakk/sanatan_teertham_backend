import {
  Body,
  Controller,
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
import {
  ResponseMessage,
  SkipResponseWrap,
} from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  FILE_PART_SCHEMA,
  PrivateDocumentUpload,
} from '../../media/uploads/upload.decorators';
import { TrustDocumentResponseDto } from '../dto/governance-response.dto';
import {
  ListTrustDocumentsQueryDto,
  UpdateTrustDocumentDto,
  UploadTrustDocumentDto,
} from '../dto/trust-document.dto';
import { TrustDocumentStatus, TrustDocumentType } from '../governance.enums';
import { TrustDocumentsService } from '../services/trust-documents.service';

@ApiTags('Admin: Governance')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/trust-documents', version: '1' })
export class TrustDocumentsController {
  constructor(private readonly documents: TrustDocumentsService) {}

  @Get()
  @RequirePermissions(PermissionCode.TrustDocumentsRead)
  @ApiOperation({ summary: 'List trust documents' })
  @ApiPaginatedResponse(TrustDocumentResponseDto)
  @ResponseMessage('Trust documents retrieved successfully')
  async list(
    @Query() query: ListTrustDocumentsQueryDto,
  ): Promise<PaginatedResult<TrustDocumentResponseDto>> {
    return (await this.documents.list(query)).map((document) =>
      TrustDocumentResponseDto.fromModel(document),
    );
  }

  @Post()
  @RequirePermissions(PermissionCode.TrustDocumentsManage)
  @PrivateDocumentUpload('trust-documents')
  @ApiOperation({
    summary: 'Upload a trust document',
    description:
      'PDF, JPEG, PNG or WebP up to 20 MB, stored privately. The type is detected from the file content.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'title', 'documentType'],
      properties: {
        ...FILE_PART_SCHEMA,
        title: { type: 'string' },
        documentType: {
          type: 'string',
          enum: Object.values(TrustDocumentType),
        },
        description: { type: 'string' },
        referenceNumber: { type: 'string' },
        issuedOn: { type: 'string', format: 'date' },
        validUntil: { type: 'string', format: 'date' },
        trusteeId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiWrappedResponse(TrustDocumentResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Trust document uploaded successfully')
  async upload(
    @UploadedFile() file: StoredUpload | undefined,
    @Body() dto: UploadTrustDocumentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrustDocumentResponseDto> {
    return TrustDocumentResponseDto.fromModel(
      await this.documents.upload(file, dto, actor),
    );
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.TrustDocumentsRead)
  @ApiOperation({ summary: "Get a trust document's details" })
  @ApiWrappedResponse(TrustDocumentResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Trust document retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TrustDocumentResponseDto> {
    return TrustDocumentResponseDto.fromModel(await this.documents.get(id));
  }

  @Get(':id/file')
  @RequirePermissions(PermissionCode.TrustDocumentsRead)
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Download the document file (audited; never cached)',
  })
  @ApiProduces('application/pdf', 'image/*')
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  async download(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    return this.documents.download(id, actor, req, res);
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.TrustDocumentsManage)
  @ApiOperation({
    summary: "Update a document's details (the file itself is immutable)",
  })
  @ApiWrappedResponse(TrustDocumentResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Trust document updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateTrustDocumentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrustDocumentResponseDto> {
    return TrustDocumentResponseDto.fromModel(
      await this.documents.update(id, dto, actor),
    );
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TrustDocumentsManage)
  @ApiOperation({ summary: 'Archive a document (documents are never deleted)' })
  @ApiWrappedResponse(TrustDocumentResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Trust document archived successfully')
  async archive(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrustDocumentResponseDto> {
    return TrustDocumentResponseDto.fromModel(
      await this.documents.setStatus(id, TrustDocumentStatus.Archived, actor),
    );
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.TrustDocumentsManage)
  @ApiOperation({ summary: 'Restore an archived document' })
  @ApiWrappedResponse(TrustDocumentResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Trust document restored successfully')
  async restore(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TrustDocumentResponseDto> {
    return TrustDocumentResponseDto.fromModel(
      await this.documents.setStatus(id, TrustDocumentStatus.Active, actor),
    );
  }
}
