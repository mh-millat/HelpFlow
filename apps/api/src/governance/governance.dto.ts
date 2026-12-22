import { IsDateString, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class AuditQueryDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() @MaxLength(80) q?: string;
}

export class UpdateRetentionPolicyDto {
  @IsOptional() @IsInt() @Min(1) aiSessionDays?: number | null;
  @IsOptional() @IsInt() @Min(1) resolvedTicketDays?: number | null;
  @IsOptional() @IsInt() @Min(1) auditEventDays?: number | null;
}
