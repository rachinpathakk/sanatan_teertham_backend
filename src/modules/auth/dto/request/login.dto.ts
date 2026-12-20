import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'devotee@example.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsEmail({}, { message: 'email must be a valid email address' })
  @MaxLength(255)
  email: string;

  // No strength rules here: only check presence, so the response never hints
  // at the password policy for existing accounts.
  @ApiProperty({ example: 'Str0ng!Passw0rd' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}
