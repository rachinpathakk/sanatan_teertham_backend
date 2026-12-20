import { ApiProperty } from '@nestjs/swagger';

import type { User } from '../../models/user.model';

/** A staff member as other administrators see them. */
export class StaffMemberDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() email: string;
  @ApiProperty() name: string;

  static fromModel(user: User | null | undefined): StaffMemberDto | null {
    if (!user) return null;
    return Object.assign(new StaffMemberDto(), {
      id: user.id,
      email: user.email,
      name: [user.firstName, user.lastName].filter(Boolean).join(' '),
    });
  }
}
