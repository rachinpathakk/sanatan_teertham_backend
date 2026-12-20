import { applyDecorators, HttpStatus, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';

import {
  ApiErrorResponseDto,
  ApiSuccessResponseDto,
  PaginatedMetaDto,
} from '../dto/api-response.dto';

interface WrappedResponseOptions {
  status?: HttpStatus;
  description?: string;
  isArray?: boolean;
}

/**
 * Documents a success response wrapped in the standard envelope, with `data`
 * typed as `model` (or `model[]`).
 */
export function ApiWrappedResponse<TModel extends Type<unknown>>(
  model: TModel | null,
  {
    status = HttpStatus.OK,
    description,
    isArray = false,
  }: WrappedResponseOptions = {},
): MethodDecorator {
  const dataSchema = model
    ? isArray
      ? { type: 'array', items: { $ref: getSchemaPath(model) } }
      : { $ref: getSchemaPath(model) }
    : { type: 'object', nullable: true, example: null };

  return applyDecorators(
    ApiExtraModels(ApiSuccessResponseDto, ...(model ? [model] : [])),
    ApiResponse({
      status,
      description,
      schema: {
        allOf: [
          { $ref: getSchemaPath(ApiSuccessResponseDto) },
          { properties: { data: dataSchema } },
        ],
      },
    }),
  );
}

/** Documents a paginated success response: `data: model[]` + `meta.pagination`. */
export function ApiPaginatedResponse<TModel extends Type<unknown>>(
  model: TModel,
  description?: string,
): MethodDecorator {
  return applyDecorators(
    ApiExtraModels(ApiSuccessResponseDto, PaginatedMetaDto, model),
    ApiResponse({
      status: HttpStatus.OK,
      description,
      schema: {
        allOf: [
          { $ref: getSchemaPath(ApiSuccessResponseDto) },
          {
            properties: {
              data: { type: 'array', items: { $ref: getSchemaPath(model) } },
              meta: { $ref: getSchemaPath(PaginatedMetaDto) },
            },
          },
        ],
      },
    }),
  );
}

/** Documents one or more error statuses using the standard error envelope. */
export function ApiErrorResponses(
  ...statuses: HttpStatus[]
): MethodDecorator & ClassDecorator {
  return applyDecorators(
    ApiExtraModels(ApiErrorResponseDto),
    ...statuses.map((status) =>
      ApiResponse({
        status,
        schema: { $ref: getSchemaPath(ApiErrorResponseDto) },
      }),
    ),
  );
}
