import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { ErrorCode } from '../constants/error-codes';

/*
 * Classes used only to document the response envelope in Swagger. The runtime
 * envelope is produced by ResponseInterceptor and AllExceptionsFilter.
 */

export class PaginationMetaDto {
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: 20 }) limit: number;
  @ApiProperty({ example: 57 }) totalItems: number;
  @ApiProperty({ example: 3 }) totalPages: number;
  @ApiProperty({ example: true }) hasNextPage: boolean;
  @ApiProperty({ example: false }) hasPreviousPage: boolean;
}

export class PaginatedMetaDto {
  @ApiProperty({ type: PaginationMetaDto }) pagination: PaginationMetaDto;
}

export class ApiSuccessResponseDto {
  @ApiProperty({ example: true }) success: boolean;
  @ApiProperty({ example: 200 }) statusCode: number;
  @ApiProperty({ example: 'Request completed successfully' }) message: string;
  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' }) timestamp: string;
  @ApiProperty({ example: '/api/v1/example' }) path: string;
  @ApiProperty({ example: '6f1c2c1e-3a4b-4c8d-9e0f-1a2b3c4d5e6f' })
  requestId: string;
}

export class ApiErrorDetailDto {
  @ApiPropertyOptional({ example: 'email' }) field?: string;
  @ApiProperty({ example: 'email must be an email' }) message: string;
  @ApiPropertyOptional({ example: 'isEmail' }) constraint?: string;
}

export class ApiErrorResponseDto {
  @ApiProperty({ example: false }) success: boolean;
  @ApiProperty({ example: 400 }) statusCode: number;
  @ApiProperty({ example: 'Validation failed' }) message: string;
  @ApiProperty({ enum: ErrorCode, example: ErrorCode.ValidationError })
  errorCode: ErrorCode;
  @ApiProperty({ type: [ApiErrorDetailDto] }) errors: ApiErrorDetailDto[];
  @ApiProperty({ example: '/api/v1/users' }) path: string;
  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' }) timestamp: string;
  @ApiProperty({ example: '6f1c2c1e-3a4b-4c8d-9e0f-1a2b3c4d5e6f' })
  requestId: string;
}
