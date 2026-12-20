import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { PermissionCode } from '../../../../common/enums/permission.enum';
import {
  OptionalNotNull,
  Trim,
  TrimUppercase,
} from '../../../../common/validators/validation.decorators';

const PERMISSION_CODES = Object.values(PermissionCode);
const ROLE_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;

export class CreateRoleDto {
  @ApiProperty({
    example: 'EVENT_COORDINATOR',
    description:
      'Upper-case letters, digits and underscores. Cannot be changed later.',
  })
  @TrimUppercase()
  @IsString()
  @Matches(ROLE_CODE_PATTERN, {
    message:
      'code must be 2-50 upper-case letters, digits or underscores, starting with a letter',
  })
  code: string;

  @ApiProperty({ example: 'Event Coordinator', maxLength: 100 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiProperty({
    enum: PermissionCode,
    isArray: true,
    example: [PermissionCode.EventsRead],
  })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(PERMISSION_CODES.length)
  @IsIn(PERMISSION_CODES, { each: true })
  permissions: PermissionCode[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  description?: string | null;
}

export class SetRolePermissionsDto {
  @ApiProperty({
    enum: PermissionCode,
    isArray: true,
    description: 'The complete new set of permissions.',
  })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(PERMISSION_CODES.length)
  @IsIn(PERMISSION_CODES, { each: true })
  permissions: PermissionCode[];
}

export class SetUserRolesDto {
  @ApiProperty({
    type: [String],
    example: ['ACCOUNTANT'],
    description: 'The complete new set of role codes; [] removes every role.',
  })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Matches(ROLE_CODE_PATTERN, {
    each: true,
    message: 'each role must be a role code such as ADMIN',
  })
  roles: string[];
}
