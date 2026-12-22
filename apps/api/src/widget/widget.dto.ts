import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateWidgetSessionDto {
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{40,60}$/)
  anonymousId?: string;
}

export class CreateWidgetTicketDto {
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  message!: string;
}

export class CreateWidgetReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  message!: string;
}
