import { ApiProperty } from '@nestjs/swagger';

import { CurrentUserResponseDto } from '../../../users/dto/response/user-response.dto';
import type { AuthResult } from '../../services/auth.service';

export class AuthTokensResponseDto {
  @ApiProperty({ example: 'Bearer' })
  tokenType: 'Bearer';

  @ApiProperty({
    description: 'Short-lived JWT. Send as `Authorization: Bearer <token>`.',
  })
  accessToken: string;

  @ApiProperty({
    example: 900,
    description: 'Access token lifetime in seconds.',
  })
  accessTokenExpiresIn: number;

  @ApiProperty({
    description: 'Single-use token for POST /auth/refresh. Store securely.',
  })
  refreshToken: string;

  @ApiProperty({ format: 'date-time' })
  refreshTokenExpiresAt: Date;
}

export class AuthResponseDto {
  @ApiProperty({ type: CurrentUserResponseDto })
  user: CurrentUserResponseDto;

  @ApiProperty({ type: AuthTokensResponseDto })
  tokens: AuthTokensResponseDto;

  static fromResult({ user, tokens, access }: AuthResult): AuthResponseDto {
    const dto = new AuthResponseDto();
    dto.user = CurrentUserResponseDto.fromAccess(user, access);
    dto.tokens = {
      tokenType: 'Bearer',
      accessToken: tokens.accessToken,
      accessTokenExpiresIn: tokens.accessTokenExpiresIn,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
    };
    return dto;
  }
}
