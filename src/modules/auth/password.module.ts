import { Module } from '@nestjs/common';

import { PasswordService } from './services/password.service';

/** Password hashing, shared by authentication and user administration. */
@Module({
  providers: [PasswordService],
  exports: [PasswordService],
})
export class PasswordModule {}
