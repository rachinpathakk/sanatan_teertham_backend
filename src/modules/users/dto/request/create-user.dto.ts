import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { SystemRole } from '../../../../common/enums/role.enum';
import {
  Trim,
  TrimLowercase,
} from '../../../../common/validators/validation.decorators';
import { PASSWORD_POLICY } from '../../../auth/constants/auth.constants';

/** A staff account created by an administrator. */
export class CreateUserDto {
  @ApiProperty({ example: 'accounts@example.org', maxLength: 255 })
  @TrimLowercase()
  @IsEmail({}, { message: 'email must be a valid email address' })
  @MaxLength(255)
  email: string;

  @ApiProperty({
    minLength: PASSWORD_POLICY.MIN_LENGTH,
    maxLength: PASSWORD_POLICY.MAX_LENGTH,
    description:
      'Initial password (at least one letter and one digit). Share it securely; the user should change it.',
  })
  @IsString()
  @MinLength(PASSWORD_POLICY.MIN_LENGTH)
  @MaxLength(PASSWORD_POLICY.MAX_LENGTH)
  @Matches(PASSWORD_POLICY.PATTERN, { message: PASSWORD_POLICY.MESSAGE })
  password: string;

  @ApiProperty({ example: 'Meera', maxLength: 100 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName: string;

  @ApiPropertyOptional({ example: 'Iyer', maxLength: 100 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({
    type: [String],
    example: [SystemRole.Accountant],
    description: 'Role codes. Requires the users.assign_roles permission.',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Matches(/^[A-Z][A-Z0-9_]{1,49}$/, {
    each: true,
    message: 'each role must be a role code such as ADMIN',
  })
  roles?: string[];
}

export class UpdateUserStatusDto {
  @ApiProperty({
    example: false,
    description:
      'false disables sign-in and every existing session immediately.',
  })
  @IsBoolean()
  isActive: boolean;
}
