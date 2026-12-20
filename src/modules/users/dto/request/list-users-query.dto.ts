import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { SystemRole } from '../../../../common/enums/role.enum';
import {
  QueryBoolean,
  Trim,
  TrimUppercase,
} from '../../../../common/validators/validation.decorators';

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: SystemRole.Accountant,
    description: 'Only users holding this role code.',
  })
  @IsOptional()
  @TrimUppercase()
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]{1,49}$/, {
    message: 'role must be a role code such as ADMIN',
  })
  role?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Matches email, first or last name.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;
}
