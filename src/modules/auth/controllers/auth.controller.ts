import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import {
  ApiErrorResponses,
  ApiWrappedResponse,
} from '../../../common/decorators/api-response.decorators';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response.decorators';
import { appConfig, type AppConfig } from '../../../config/app.config';
import { AUTH_THROTTLE } from '../constants/auth.constants';
import { LoginDto } from '../dto/request/login.dto';
import { RefreshTokenDto } from '../dto/request/refresh-token.dto';
import { RegisterDto } from '../dto/request/register.dto';
import { AuthResponseDto } from '../dto/response/auth-response.dto';
import { AuthService } from '../services/auth.service';

@ApiTags('Auth')
@ApiErrorResponses(HttpStatus.BAD_REQUEST, HttpStatus.TOO_MANY_REQUESTS)
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(appConfig.KEY) private readonly app: AppConfig,
  ) {}

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  @ApiOperation({
    summary: 'Create an account and start a session',
    description:
      'Disabled unless AUTH_PUBLIC_REGISTRATION_ENABLED=true (then 404). Accounts created here hold no role. ' +
      'Staff accounts are seeded or created by an administrator (POST /users).',
  })
  @ApiWrappedResponse(AuthResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT, HttpStatus.NOT_FOUND)
  @ResponseMessage('Registration successful')
  async register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    // No public sign-up unless explicitly enabled: answer as if the route did not exist.
    if (!this.app.publicRegistrationEnabled) {
      throw new NotFoundException();
    }
    return AuthResponseDto.fromResult(await this.authService.register(dto));
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in with email and password' })
  @ApiWrappedResponse(AuthResponseDto)
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  @ResponseMessage('Login successful')
  async login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return AuthResponseDto.fromResult(await this.authService.login(dto));
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Exchange a refresh token for new tokens',
    description:
      'Refresh tokens are single-use: the presented token is revoked and a new one is returned. ' +
      'Re-using a spent token revokes the whole session.',
  })
  @ApiWrappedResponse(AuthResponseDto)
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  @ResponseMessage('Tokens refreshed successfully')
  async refresh(@Body() dto: RefreshTokenDto): Promise<AuthResponseDto> {
    return AuthResponseDto.fromResult(
      await this.authService.refresh(dto.refreshToken),
    );
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'End the session that the given refresh token belongs to',
  })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  @ResponseMessage('Logged out successfully')
  async logout(
    @CurrentUser('id') userId: string,
    @Body() dto: RefreshTokenDto,
  ): Promise<null> {
    await this.authService.logout(userId, dto.refreshToken);
    return null;
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'End every session of the current user' })
  @ApiWrappedResponse(null)
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  @ResponseMessage('Logged out of all sessions')
  async logoutAll(@CurrentUser('id') userId: string): Promise<null> {
    await this.authService.logoutAll(userId);
    return null;
  }
}
