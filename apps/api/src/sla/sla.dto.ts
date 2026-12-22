import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsIn,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class SlaSettingsDto {
  @IsString() @MinLength(1) @MaxLength(64) timezone!: string;
  @IsObject() weeklySchedule!: Record<string, { start: string; end: string }>;
  @IsIn(['LEAST_ACTIVE', 'ROUND_ROBIN']) routingStrategy: 'LEAST_ACTIVE' | 'ROUND_ROBIN' =
    'LEAST_ACTIVE';
}

export class SlaPolicyDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsInt() @Min(1) @Max(525600) firstResponseMinutes!: number;
  @IsInt() @Min(1) @Max(525600) resolutionMinutes!: number;
  @IsInt() @Min(0) @Max(525600) warningMinutes!: number;
  @IsBoolean() enabled!: boolean;
}

export class AgentRoutingProfileDto {
  @IsInt() @Min(1) @Max(1000) capacity!: number;
  @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) skills!: string[];
  @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) languages!: string[];
  @IsBoolean() active!: boolean;
}
