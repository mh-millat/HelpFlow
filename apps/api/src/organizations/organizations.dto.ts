import {
  ArrayMaxSize,
  IsBoolean,
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { OrganizationRole } from '../generated/prisma/enums';
import { ORGANIZATION_PERMISSIONS } from './permissions';

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;
}

export class UpdateOrganizationDto extends CreateOrganizationDto {}

export class InviteMemberDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsEnum(OrganizationRole)
  role!: OrganizationRole;
}

export class UpdateMemberRoleDto {
  @IsEnum(OrganizationRole)
  role!: OrganizationRole;
}

export class AcceptInvitationDto {
  @IsString()
  @MinLength(40)
  @MaxLength(100)
  token!: string;
}

export class TransferOwnershipDto {
  @IsUUID()
  userId!: string;
}

export class CreateCustomRoleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsArray()
  @ArrayMaxSize(36)
  @IsIn(ORGANIZATION_PERMISSIONS.filter((permission) => permission !== 'ownership.transfer'), {
    each: true,
  })
  permissions!: string[];
}

export class UpdateCustomRoleDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(36)
  @IsIn(ORGANIZATION_PERMISSIONS.filter((permission) => permission !== 'ownership.transfer'), {
    each: true,
  })
  permissions?: string[];
}

export class AssignCustomRoleDto {
  @IsOptional()
  @IsUUID()
  customRoleId?: string | null;
}

export class UpdateOrganizationMfaPolicyDto {
  @ValidateIf((_object, value) => value !== null)
  @IsDateString({ strict: true })
  enforcedAfter!: string | null;
}

export class UpdateOrganizationBrandingDto {
  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  brandColor?: string | null;
}

export class UpdateWidgetSettingsDto {
  @IsBoolean()
  identityLinkingEnabled!: boolean;
}

export class CreateOrganizationDomainDto {
  @IsString()
  @MinLength(3)
  @MaxLength(253)
  domain!: string;
}

export class UpdateOrganizationOidcDto {
  @IsString()
  @MinLength(8)
  @MaxLength(512)
  issuer!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  clientId!: string;

  @IsString()
  @MinLength(16)
  @MaxLength(2048)
  clientSecret!: string;

  @IsBoolean()
  enabled!: boolean;
}

export class UpdateOrganizationDeletionPolicyDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  gracePeriodDays?: number | null;
}

export class ReauthenticateOrganizationDto {
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}

export class RequestOrganizationDeletionDto extends ReauthenticateOrganizationDto {
  @IsUUID()
  exportId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  confirmation!: string;
}

export class RestoreOrganizationDto extends ReauthenticateOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  confirmation!: string;
}
