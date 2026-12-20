import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { PUBLIC_FORM_THROTTLE } from '../../../common/constants/throttle.constants';
import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import {
  ComplaintStatusLookupDto,
  CreateComplaintDto,
  CreateContactInquiryDto,
} from '../dto/communications.dto';
import {
  ComplaintStatusDto,
  ContactInquiryReceiptDto,
} from '../dto/communications-response.dto';
import { ComplaintsService } from '../services/complaints.service';
import { ContactInquiriesService } from '../services/contact-inquiries.service';

/**
 * Public forms. Responses never echo personal data, and nothing private is
 * readable here: the complaint status lookup returns progress only.
 */
@ApiTags('Public: Contact and complaints')
@Public()
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ version: '1' })
export class CommunicationsPublicController {
  constructor(
    private readonly inquiries: ContactInquiriesService,
    private readonly complaints: ComplaintsService,
  ) {}

  @Post('contact-inquiries')
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({ summary: 'Send a message through the contact form' })
  @ApiWrappedResponse(ContactInquiryReceiptDto, { status: HttpStatus.CREATED })
  @ResponseMessage('Thank you; your message has been received')
  async contact(
    @Body() dto: CreateContactInquiryDto,
  ): Promise<ContactInquiryReceiptDto> {
    await this.inquiries.submit(dto);
    return ContactInquiryReceiptDto.of();
  }

  @Post('complaints')
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary: 'File a complaint or grievance',
    description:
      'Give an email or phone: it is needed, with the returned complaint number, to look up the status.',
  })
  @ApiWrappedResponse(ComplaintStatusDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage(
    'Complaint received; keep the complaint number to follow it up',
  )
  async complain(@Body() dto: CreateComplaintDto): Promise<ComplaintStatusDto> {
    return ComplaintStatusDto.fromModel(await this.complaints.submit(dto));
  }

  @Post('complaints/status')
  @HttpCode(HttpStatus.OK)
  @Throttle(PUBLIC_FORM_THROTTLE)
  @ApiOperation({
    summary: 'Look up the status of a complaint',
    description:
      'Needs the complaint number and the email or phone given with it (sent in the body, not the URL). ' +
      'Any mismatch is the same 404. Returns progress only, no personal details or notes.',
  })
  @ApiWrappedResponse(ComplaintStatusDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  @ResponseMessage('Complaint status retrieved successfully')
  async status(
    @Body() dto: ComplaintStatusLookupDto,
  ): Promise<ComplaintStatusDto> {
    return ComplaintStatusDto.fromModel(
      await this.complaints.lookupStatus(dto),
    );
  }
}
