import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import type { User } from '../../models/user.model';

/**
 * Representation of a user account. Built field-by-field from the model so a
 * new column (or `passwordHash`) can never leak by accident.
 */
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'devotee@example.com' })
  email: string;

  @ApiProperty({ example: 'Arjun' })
  firstName: string;

  @ApiPropertyOptional({ example: 'Sharma', nullable: true, type: String })
  lastName: string | null;

  @ApiProperty({
    type: [String],
    example: ['ACCOUNTANT'],
    description: 'Role codes.',
  })
  roles: string[];

  @ApiProperty({ example: true })
  isActive: boolean;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  lastLoginAt: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt: Date;

  /** `roles` defaults to the model's loaded `roles` association. */
  static fromModel(user: User, roles?: string[]): UserResponseDto {
    const dto = new UserResponseDto();
    UserResponseDto.fill(dto, user, roles);
    return dto;
  }

  protected static fill(
    dto: UserResponseDto,
    user: User,
    roles?: string[],
  ): void {
    dto.id = user.id;
    dto.email = user.email;
    dto.firstName = user.firstName;
    dto.lastName = user.lastName ?? null;
    dto.roles = roles ?? (user.roles ?? []).map((role) => role.code).sort();
    dto.isActive = user.isActive;
    dto.lastLoginAt = user.lastLoginAt ?? null;
    dto.createdAt = user.createdAt;
    dto.updatedAt = user.updatedAt;
  }
}

/**
 * The signed-in user, with the permissions their roles grant. Clients may use
 * `permissions` to adapt their UI; the API enforces them on every request.
 */
export class CurrentUserResponseDto extends UserResponseDto {
  @ApiProperty({
    type: [String],
    example: ['donations.read', 'expenses.manage'],
  })
  permissions: string[];

  static fromAccess(
    user: User,
    access: { roles: string[]; permissions: string[] },
  ): CurrentUserResponseDto {
    const dto = new CurrentUserResponseDto();
    UserResponseDto.fill(dto, user, access.roles);
    dto.permissions = access.permissions;
    return dto;
  }
}
