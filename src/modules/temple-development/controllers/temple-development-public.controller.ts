import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { SlugParamPipe } from '../../../common/pipes/slug-param.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import { PublicTempleDetailDto } from '../../temples/dto/temple-response.dto';
import { TempleMediaService } from '../../temples/services/temple-media.service';
import { TemplesService } from '../../temples/services/temples.service';
import { PublicListTempleUpdatesQueryDto } from '../dto/temple-development.dto';
import {
  LegacyProjectRedirectDto,
  PublicTempleUpdateDto,
  PublicTempleFinanceDto,
} from '../dto/temple-development-response.dto';
import { LegacyProjectsService } from '../services/legacy-projects.service';
import { TempleDevelopmentService } from '../services/temple-development.service';
import { TempleUpdatesService } from '../services/temple-updates.service';

const RECENT_UPDATES = 5;

/**
 * The public page of a published temple, with its whole journey, and its
 * progress updates on their own. Internal notes, the development manager and
 * anything about the land purchase or its legal papers are never exposed; nor
 * is any donor data. Money is shown only as far as the trust switched it on.
 */
@ApiTags('Public: Temples')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'temples', version: '1' })
export class TempleDevelopmentPublicController {
  constructor(
    private readonly temples: TemplesService,
    private readonly media: TempleMediaService,
    private readonly updates: TempleUpdatesService,
    private readonly development: TempleDevelopmentService,
  ) {}

  @Get(':slug')
  @ApiOperation({
    summary:
      'A published temple: visitor information and its development journey',
    description:
      'Both statuses with their explanation, the development plan, gallery, facilities, active policies and ' +
      'schedules, public milestones, scope, design principles, the latest reported progress, the 5 latest updates ' +
      'and the budget and expenses the trust chose to show.',
  })
  @ApiWrappedResponse(PublicTempleDetailDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple retrieved successfully')
  async get(
    @Param('slug', SlugParamPipe) slug: string,
  ): Promise<PublicTempleDetailDto> {
    const { temple, development } = await this.temples.getPublicBySlug(slug);
    const mediaUrl = this.temples.mediaUrl;
    const [media, updates, summary] = await Promise.all([
      this.media.listPublic(temple.id),
      this.updates.listPublishedOf(
        temple.id,
        Object.assign(new PublicListTempleUpdatesQueryDto(), {
          limit: RECENT_UPDATES,
        }),
      ),
      this.development.publicFinanceOf(temple),
    ]);
    return PublicTempleDetailDto.fromDetail(temple, mediaUrl, media, {
      ...development,
      recentUpdates: updates.items.map((update) =>
        PublicTempleUpdateDto.fromModel(update, this.updates.mediaUrl),
      ),
      financialSummary: summary ? PublicTempleFinanceDto.from(summary) : null,
    });
  }

  @Get(':slug/updates')
  @ApiOperation({
    summary: "A published temple's published progress updates, newest first",
    description: 'Filter by category or milestoneId.',
  })
  @ApiPaginatedResponse(PublicTempleUpdateDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Temple updates retrieved successfully')
  async updatesOf(
    @Param('slug', SlugParamPipe) slug: string,
    @Query() query: PublicListTempleUpdatesQueryDto,
  ): Promise<PaginatedResult<PublicTempleUpdateDto>> {
    return (await this.updates.listPublished(slug, query)).map((update) =>
      PublicTempleUpdateDto.fromModel(update, this.updates.mediaUrl),
    );
  }
}

/** Old public project links: where each now lives. */
@ApiTags('Public: Temples')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'legacy-projects', version: '1' })
export class LegacyProjectsPublicController {
  constructor(private readonly legacyProjects: LegacyProjectsService) {}

  @Get(':slug')
  @ApiOperation({
    summary: 'The temple page that holds a former project',
    description:
      'Projects are now part of their temple. For an old /projects/:slug link, returns the slug of the temple page ' +
      'to redirect to. 404 when the project was never public or is not part of a public temple.',
  })
  @ApiWrappedResponse(LegacyProjectRedirectDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Project location retrieved successfully')
  async redirect(
    @Param('slug', SlugParamPipe) slug: string,
  ): Promise<LegacyProjectRedirectDto> {
    return Object.assign(
      new LegacyProjectRedirectDto(),
      await this.legacyProjects.publicRedirect(slug),
    );
  }
}
