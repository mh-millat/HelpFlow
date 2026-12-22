import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsString,
  Length,
} from 'class-validator';

export class CreateOrganizationApiKeyDto {
  @IsString() @Length(1, 120) name!: string;
  @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsString({ each: true }) scopes!: string[];
  @IsDateString() expiresAt!: string;
}

export class RotateOrganizationApiKeyDto {
  @IsDateString() expiresAt!: string;
}
