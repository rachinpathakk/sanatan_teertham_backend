import { Logger, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
  ROLES_KEY,
} from '../../../common/constants/app.constants';
import { ErrorCode } from '../../../common/constants/error-codes';
import { PermissionCode } from '../../../common/enums/permission.enum';
import { SystemRole } from '../../../common/enums/role.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PermissionsGuard } from '../../access-control/guards/permissions.guard';
import type { AccessControlService } from '../../access-control/services/access-control.service';
import type { TokenService } from '../services/token.service';
import { extractBearerToken, JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

interface FakeRequest {
  headers: Record<string, string>;
  originalUrl: string;
  user?: AuthenticatedUser;
}

function contextFor(request: FakeRequest): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function reflectorWith(metadata: Record<string, unknown>): Reflector {
  const reflector = new Reflector();
  jest
    .spyOn(reflector, 'getAllAndOverride')
    .mockImplementation((key: unknown) => metadata[key as string]);
  return reflector;
}

const editor: AuthenticatedUser = {
  id: 'user-1',
  email: 'a@b.co',
  roles: [SystemRole.ContentEditor],
  permissions: [PermissionCode.ContentRead, PermissionCode.ContentManage],
};

describe('extractBearerToken', () => {
  it.each([
    ['Bearer abc', 'abc'],
    ['bearer abc', 'abc'],
    ['Basic abc', undefined],
    ['Bearer', undefined],
    [undefined, undefined],
  ])('%s -> %s', (header, expected) => {
    expect(extractBearerToken(header)).toBe(expected);
  });
});

describe('JwtAuthGuard', () => {
  const tokenService = { verifyAccessToken: jest.fn() };
  const accessControl = { loadPrincipal: jest.fn() };
  const guardWith = (metadata: Record<string, unknown>) =>
    new JwtAuthGuard(
      reflectorWith(metadata),
      tokenService as unknown as TokenService,
      accessControl as unknown as AccessControlService,
    );
  const withToken = (): FakeRequest => ({
    headers: { authorization: 'Bearer good' },
    originalUrl: '/',
  });

  beforeEach(() => {
    tokenService.verifyAccessToken.mockReset();
    accessControl.loadPrincipal.mockReset();
  });

  it('lets @Public() routes through without a token', async () => {
    await expect(
      guardWith({ [IS_PUBLIC_KEY]: true }).canActivate(
        contextFor({ headers: {}, originalUrl: '/' }),
      ),
    ).resolves.toBe(true);
  });

  it('rejects a missing token with TOKEN_MISSING', async () => {
    await expect(
      guardWith({}).canActivate(contextFor({ headers: {}, originalUrl: '/' })),
    ).rejects.toMatchObject({
      errorCode: ErrorCode.TokenMissing,
    });
  });

  it('attaches the CURRENT roles and permissions from the database to request.user', async () => {
    tokenService.verifyAccessToken.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.co',
    });
    accessControl.loadPrincipal.mockResolvedValue({
      ...editor,
      isActive: true,
    });
    const request = withToken();

    await expect(guardWith({}).canActivate(contextFor(request))).resolves.toBe(
      true,
    );
    expect(tokenService.verifyAccessToken).toHaveBeenCalledWith('good');
    expect(accessControl.loadPrincipal).toHaveBeenCalledWith('user-1');
    expect(request.user).toEqual(editor);
  });

  it('rejects a valid token of a deleted user with TOKEN_INVALID', async () => {
    tokenService.verifyAccessToken.mockResolvedValue({ id: 'gone' });
    accessControl.loadPrincipal.mockResolvedValue(null);
    await expect(
      guardWith({}).canActivate(contextFor(withToken())),
    ).rejects.toMatchObject({
      errorCode: ErrorCode.TokenInvalid,
    });
  });

  it('rejects a valid token of a disabled user with ACCOUNT_DISABLED', async () => {
    tokenService.verifyAccessToken.mockResolvedValue({ id: 'user-1' });
    accessControl.loadPrincipal.mockResolvedValue({
      ...editor,
      isActive: false,
    });
    await expect(
      guardWith({}).canActivate(contextFor(withToken())),
    ).rejects.toMatchObject({
      errorCode: ErrorCode.AccountDisabled,
    });
  });
});

describe('RolesGuard', () => {
  let warnSpy: jest.SpyInstance;
  beforeEach(() => {
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  const run = (roles: string[] | undefined, requestUser?: AuthenticatedUser) =>
    new RolesGuard(reflectorWith({ [ROLES_KEY]: roles })).canActivate(
      contextFor({ headers: {}, originalUrl: '/x', user: requestUser }),
    );

  it('allows routes without @Roles()', () => {
    expect(run(undefined, editor)).toBe(true);
  });

  it('allows users holding one of the roles', () => {
    expect(run([SystemRole.Admin, SystemRole.ContentEditor], editor)).toBe(
      true,
    );
  });

  it('does NOT let SUPER_ADMIN bypass a role check', () => {
    expect(() =>
      run([SystemRole.Accountant], {
        ...editor,
        roles: [SystemRole.SuperAdmin],
      }),
    ).toThrow(
      expect.objectContaining({ errorCode: ErrorCode.InsufficientRole }),
    );
  });

  it('forbids other roles with INSUFFICIENT_ROLE and logs the denial', () => {
    expect(() => run([SystemRole.Admin], editor)).toThrow(
      expect.objectContaining({ errorCode: ErrorCode.InsufficientRole }),
    );
    expect(warnSpy).toHaveBeenCalled();
  });

  it('returns 401 when there is no user', () => {
    expect(() => run([SystemRole.Admin])).toThrow(
      expect.objectContaining({ errorCode: ErrorCode.Unauthorized }),
    );
  });
});

describe('PermissionsGuard', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'warn').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  const run = (
    required: PermissionCode[] | undefined,
    requestUser?: AuthenticatedUser,
  ) =>
    new PermissionsGuard(
      reflectorWith({ [PERMISSIONS_KEY]: required }),
    ).canActivate(
      contextFor({ headers: {}, originalUrl: '/x', user: requestUser }),
    );

  it('allows routes without @RequirePermissions()', () => {
    expect(run(undefined, editor)).toBe(true);
  });

  it('requires EVERY listed permission', () => {
    expect(
      run([PermissionCode.ContentRead, PermissionCode.ContentManage], editor),
    ).toBe(true);
    expect(() =>
      run([PermissionCode.ContentRead, PermissionCode.ContentPublish], editor),
    ).toThrow(
      expect.objectContaining({ errorCode: ErrorCode.InsufficientPermissions }),
    );
  });

  it('gives SUPER_ADMIN nothing it was not granted (e.g. events.create)', () => {
    const superAdmin: AuthenticatedUser = {
      ...editor,
      roles: [SystemRole.SuperAdmin],
      permissions: [PermissionCode.UsersManage],
    };
    expect(() => run([PermissionCode.EventsCreate], superAdmin)).toThrow(
      expect.objectContaining({ errorCode: ErrorCode.InsufficientPermissions }),
    );
  });

  it('returns 401 when there is no user', () => {
    expect(() => run([PermissionCode.ContentRead])).toThrow(
      expect.objectContaining({ errorCode: ErrorCode.Unauthorized }),
    );
  });
});
