import {
  IsBoolean,
  IsInt,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AiReviewStatus } from '../generated/prisma/enums';

export class CreateAiSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}

export class AskAiDto {
  @IsString()
  @MinLength(2)
  @MaxLength(3000)
  message!: string;
}

export class UpdateAiConfigDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  minimumSimilarity?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  requestsPerHour?: number;
}

export class ReviewAiSuggestionDto {
  @IsEnum(AiReviewStatus)
  status!: AiReviewStatus;
}
