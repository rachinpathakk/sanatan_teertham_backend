import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';

import { User } from '../users/models/user.model';
import { RolesController } from './controllers/roles.controller';
import { PermissionsGuard } from './guards/permissions.guard';
import { Permission } from './models/permission.model';
import { Role } from './models/role.model';
import { RolePermission } from './models/role-permission.model';
import { UserRole } from './models/user-role.model';
import { AccessControlService } from './services/access-control.service';
import { RolesService } from './services/roles.service';
import { UserRolesService } from './services/user-roles.service';

/**
 * Role-based access control backed by the database: roles, the permission
 * catalogue, grants and user-role assignments. PermissionsGuard is registered
 * globally by AppModule after JwtAuthGuard and RolesGuard.
 */
@Module({
  imports: [
    SequelizeModule.forFeature([
      Role,
      Permission,
      RolePermission,
      UserRole,
      User,
    ]),
  ],
  controllers: [RolesController],
  providers: [
    AccessControlService,
    RolesService,
    UserRolesService,
    PermissionsGuard,
  ],
  exports: [AccessControlService, UserRolesService, PermissionsGuard],
})
export class AccessControlModule {}
