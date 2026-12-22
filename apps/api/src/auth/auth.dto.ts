import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;
}

export class LoginDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class EmailTokenDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(40)
  @MaxLength(100)
  token!: string;
}

export class ForgotPasswordDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;
}

export class ResetPasswordDto extends EmailTokenDto {
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}

export class UpdateProfileDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;
}

export class MfaChallengeDto {
  @IsString()
  @MinLength(40)
  @MaxLength(100)
  challengeToken!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(64)
  code!: string;
}

export class MfaEnrollmentDto {
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  code!: string;
}

export class RequiredMfaEnrollmentDto {
  @IsString()
  @MinLength(40)
  @MaxLength(100)
  challengeToken!: string;
}

export class DisableMfaDto {
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(64)
  code!: string;
}

export class OidcStartDto {
  @IsString()
  @MinLength(3)
  @MaxLength(253)
  domain!: string;
}
