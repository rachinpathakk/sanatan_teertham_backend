import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import type { Permission } from '../../models/permission.model';
import type { Role } from '../../models/role.model';

export class PermissionResponseDto {
  @ApiProperty({ example: 'events.create' }) code: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;

  static fromModel(permission: Permission): PermissionResponseDto {
    const dto = new PermissionResponseDto();
    dto.code = permission.code;
    dto.description = permission.description ?? null;
    return dto;
  }
}

export class RoleSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'ADMIN' }) code: string;
  @ApiProperty({ example: 'Admin' }) name: string;

  static fromModel(role: Role): RoleSummaryDto {
    const dto = new RoleSummaryDto();
    dto.id = role.id;
    dto.code = role.code;
    dto.name = role.name;
    return dto;
  }
}

export class RoleResponseDto extends RoleSummaryDto {
  @ApiPropertyOptional({ nullable: true, type: String }) description:
    string | null;
  @ApiProperty({
    description: 'System roles cannot be renamed (code) or deleted.',
  })
  isSystem: boolean;
  @ApiProperty({ type: [String], example: ['events.read', 'events.create'] })
  permissions: string[];
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;

  static override fromModel(role: Role): RoleResponseDto {
    const dto = new RoleResponseDto();
    dto.id = role.id;
    dto.code = role.code;
    dto.name = role.name;
    dto.description = role.description ?? null;
    dto.isSystem = role.isSystem;
    dto.permissions = (role.permissions ?? [])
      .map((permission) => permission.code)
      .sort();
    dto.createdAt = role.createdAt;
    dto.updatedAt = role.updatedAt;
    return dto;
  }
}
