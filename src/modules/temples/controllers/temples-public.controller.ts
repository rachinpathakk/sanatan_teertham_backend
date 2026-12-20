import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import { PublicListTemplesQueryDto } from '../dto/temple.dto';
import { TempleSummaryDto } from '../dto/temple-response.dto';
import { TemplesService } from '../services/temples.service';

@ApiTags('Public: Temples')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
/**
 * The public temples listing. The temple page (GET /temples/:slug) is served by
 * TempleDevelopmentPublicController, which has its development journey too.
 */
@Controller({ path: 'temples', version: '1' })
export class TemplesPublicController {
  constructor(private readonly temples: TemplesService) {}

  @Get()
  @ApiOperation({
    summary: 'Published temples',
    description:
      'view: under-development, completed, open (for visitors) or temporarily-closed. Every temple carries both its ' +
      'developmentStatus and its operationalStatus (visitor availability), which are independent. ?phase= is a deprecated alias of view.',
  })
  @ApiPaginatedResponse(TempleSummaryDto)
  @ResponseMessage('Temples retrieved successfully')
  async list(
    @Query() query: PublicListTemplesQueryDto,
  ): Promise<PaginatedResult<TempleSummaryDto>> {
    return (await this.temples.listPublic(query)).map((t) =>
      TempleSummaryDto.fromModel(t, this.temples.mediaUrl),
    );
  }
}
