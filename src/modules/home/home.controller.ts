import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../common/decorators/api-response.decorators';
import { Public } from '../../common/decorators/public.decorator';
import { ResponseMessage } from '../../common/decorators/response.decorators';
import { HomeSummaryDto } from './dto/home-summary.dto';
import { HomeService } from './home.service';

@ApiTags('Public: Home')
@Public()
@ApiErrorResponses(HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'home', version: '1' })
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Everything the homepage needs in one request',
    description:
      'Published temple counts by development stage and visitor status, the temple sliders, verified all-time donation and approved expense totals ' +
      '(aggregates only, no donor data), published testimonials and the newest or featured articles of each section.',
  })
  @ApiWrappedResponse(HomeSummaryDto)
  @ResponseMessage('Homepage summary retrieved successfully')
  async summary(): Promise<HomeSummaryDto> {
    return this.home.summary();
  }
}
