import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { SequelizeModule } from '@nestjs/sequelize';

import { AccessControlModule } from '../access-control/access-control.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './controllers/auth.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { RefreshToken } from './models/refresh-token.model';
import { PasswordModule } from './password.module';
import { RefreshTokensRepository } from './repositories/refresh-tokens.repository';
import { AuthService } from './services/auth.service';
import { TokenService } from './services/token.service';

/**
 * Authentication (JWT access + rotating refresh tokens). The guards are
 * exported and registered globally, in order, by AppModule:
 * ThrottlerGuard → JwtAuthGuard → RolesGuard → PermissionsGuard.
 */
@Module({
  imports: [
    // Secrets are passed per call (access vs refresh), so no defaults here.
    JwtModule.register({}),
    SequelizeModule.forFeature([RefreshToken]),
    PasswordModule,
    AccessControlModule,
    UsersModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    RefreshTokensRepository,
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
