import { ApiProperty } from '@nestjs/swagger';
import { IsJWT, IsString } from 'class-validator';

/** Used by POST /auth/refresh and POST /auth/logout. */
export class RefreshTokenDto {
  @ApiProperty({
    description: 'The refresh token returned by login, register or refresh.',
  })
  @IsString()
  @IsJWT()
  refreshToken: string;
}
