import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { AccessControlModule } from '../access-control/access-control.module';
import { PasswordModule } from '../auth/password.module';
import { UsersController } from './controllers/users.controller';
import { User } from './models/user.model';
import { UsersRepository } from './repositories/users.repository';
import { UsersService } from './services/users.service';

@Module({
  imports: [
    SequelizeModule.forFeature([User]),
    AccessControlModule,
    PasswordModule,
  ],
  controllers: [UsersController],
  providers: [UsersRepository, UsersService],
  exports: [UsersService],
})
export class UsersModule {}
