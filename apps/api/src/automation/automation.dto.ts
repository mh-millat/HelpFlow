import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  IsUUID,
} from 'class-validator';

export class AutomationRuleDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsString() @MaxLength(40) trigger!: string;
  @IsArray() @ArrayMaxSize(5) conditions!: unknown[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) actions!: unknown[];
}

export class AutomationRulePatchDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() @MaxLength(40) trigger?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) conditions?: unknown[];
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) actions?: unknown[];
}

export class AutomationDryRunDto {
  @IsUUID() ticketId!: string;
}
