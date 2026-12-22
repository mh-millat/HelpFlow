import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class TeamDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}

export class NotificationPreferenceDto {
  @IsBoolean()
  emailEnabled!: boolean;
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  eventTypes!: string[];
}
