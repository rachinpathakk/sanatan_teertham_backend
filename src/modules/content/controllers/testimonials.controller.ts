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
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { PUBLIC_FORM_THROTTLE } from '../../../common/constants/throttle.constants';
import {
  ApiErrorResponses,
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { uuidParam } from '../../../common/pipes/parse-uuid.pipe';
import type { PaginatedResult } from '../../../common/utils/pagination.util';
import {
  CreateTestimonialDto,
  ListTestimonialsQueryDto,
  ModerateTestimonialDto,
  PublicListTestimonialsQueryDto,
  SubmitTestimonialDto,
  UpdateTestimonialDto,
} from '../dto/testimonial.dto';
import {
  PublicTestimonialDto,
  TestimonialReceiptDto,
  TestimonialResponseDto,
  TestimonialStatsDto,
} from '../dto/testimonial-response.dto';
import { TestimonialsService } from '../services/testimonials.service';

/**
 * Public testimonials: approved, consented and published ones only, without
 * any submitter contact details. Submissions are rate limited and always wait
 * for staff review.
 */
@ApiTags('Public: Testimonials')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'testimonials', version: '1' })
export class TestimonialsPublicController {
  constructor(private readonly testimonials: TestimonialsService) {}

  @Get()
  @ApiOperation({
    summary: 'Published testimonials: featured first, then by display order',
  })
  @ApiPaginatedResponse(PublicTestimonialDto)
  @ResponseMessage('Testimonials retrieved successfully')
  async list(
    @Query() query: PublicListTestimonialsQueryDto,
  ): Promise<PaginatedResult<PublicTestimonialDto>> {
    return (await this.testimonials.listPublic(query)).map((row) =>
      PublicTestimonialDto.fromModel(row, this.testimonials.mediaUrl),
    );
  }

  @Get('stats')
  @ApiOperation({
    summary: 'How many testimonials are published, and their average rating',
    description:
      'Computed from published testimonials only. The average covers rated ones and is null when none is rated.',
  })
  @ApiWrappedResponse(TestimonialStatsDto)
  @ResponseMessage('Testimonial ratings retrieved successfully')
  async stats(): Promise<TestimonialStatsDto> {
    return this.testimonials.stats();
  }

  @Post()
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary: 'Share an experience of the trust',
    description:
      'consentToPublish must be true. The submission is reviewed by staff and never appears on the website automatically.',
  })
  @ApiWrappedResponse(TestimonialReceiptDto, { status: HttpStatus.CREATED })
  @ResponseMessage('Thank you; your experience has been received for review')
  async submit(
    @Body() dto: SubmitTestimonialDto,
  ): Promise<TestimonialReceiptDto> {
    await this.testimonials.submit(dto);
    return TestimonialReceiptDto.of();
  }
}

@ApiTags('Admin: Testimonials')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'admin/testimonials', version: '1' })
export class TestimonialsAdminController {
  constructor(private readonly testimonials: TestimonialsService) {}

  private dto(row: Parameters<typeof TestimonialResponseDto.fromAdmin>[0]) {
    return TestimonialResponseDto.fromAdmin(row, this.testimonials.mediaUrl);
  }

  @Get()
  @RequirePermissions(PermissionCode.ContentRead)
  @ApiOperation({ summary: 'List testimonials, newest submission first' })
  @ApiPaginatedResponse(TestimonialResponseDto)
  @ResponseMessage('Testimonials retrieved successfully')
  async list(
    @Query() query: ListTestimonialsQueryDto,
  ): Promise<PaginatedResult<TestimonialResponseDto>> {
    return (await this.testimonials.list(query)).map((row) => this.dto(row));
  }

  @Post()
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({
    summary: 'Enter a testimonial received in writing (starts PENDING)',
  })
  @ApiWrappedResponse(TestimonialResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  @ResponseMessage('Testimonial created successfully')
  async create(
    @Body() dto: CreateTestimonialDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TestimonialResponseDto> {
    return this.dto(await this.testimonials.create(dto, actor));
  }

  @Get(':id')
  @RequirePermissions(PermissionCode.ContentRead)
  @ApiOperation({ summary: 'Get a testimonial' })
  @ApiWrappedResponse(TestimonialResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Testimonial retrieved successfully')
  async get(
    @Param('id', uuidParam('id')) id: string,
  ): Promise<TestimonialResponseDto> {
    return this.dto(await this.testimonials.get(id));
  }

  @Patch(':id')
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({
    summary:
      'Edit display fields, order, featuring or consent (withdrawn consent unpublishes it)',
  })
  @ApiWrappedResponse(TestimonialResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Testimonial updated successfully')
  async update(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: UpdateTestimonialDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TestimonialResponseDto> {
    return this.dto(await this.testimonials.update(id, dto, actor));
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentPublish)
  @ApiOperation({
    summary: 'Approve and publish (needs the person’s consent)',
  })
  @ApiWrappedResponse(TestimonialResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Testimonial approved and published')
  async approve(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: ModerateTestimonialDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TestimonialResponseDto> {
    return this.dto(await this.testimonials.approve(id, dto, actor));
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentPublish)
  @ApiOperation({ summary: 'Reject (takes it off the website)' })
  @ApiWrappedResponse(TestimonialResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Testimonial rejected')
  async reject(
    @Param('id', uuidParam('id')) id: string,
    @Body() dto: ModerateTestimonialDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TestimonialResponseDto> {
    return this.dto(await this.testimonials.reject(id, dto, actor));
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentPublish)
  @ApiOperation({ summary: 'Show an approved testimonial again' })
  @ApiWrappedResponse(TestimonialResponseDto)
  @ApiErrorResponses(
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  @ResponseMessage('Testimonial published')
  async publish(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TestimonialResponseDto> {
    return this.dto(await this.testimonials.publish(id, actor));
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentPublish)
  @ApiOperation({ summary: 'Take it off the website (stays approved)' })
  @ApiWrappedResponse(TestimonialResponseDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  @ResponseMessage('Testimonial unpublished')
  async unpublish(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<TestimonialResponseDto> {
    return this.dto(await this.testimonials.unpublish(id, actor));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ContentManage)
  @ApiOperation({ summary: 'Delete (inappropriate or withdrawn)' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Testimonial deleted successfully')
  async delete(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<null> {
    await this.testimonials.delete(id, actor);
    return null;
  }
}
