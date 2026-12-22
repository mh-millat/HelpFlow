import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  isEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

@ValidatorConstraint({ name: 'validCustomerContact', async: false })
class ValidCustomerContact implements ValidatorConstraintInterface {
  validate(value: string, args?: ValidationArguments): boolean {
    const contact = args?.object as CustomerContactDto | undefined;
    if (!contact) return false;
    if (contact.kind === 'EMAIL') return isEmail(value);
    return /^\+?[0-9][0-9 ()-]{5,24}$/.test(value);
  }
}

export class CustomerContactDto {
  @IsIn(['EMAIL', 'PHONE'])
  kind!: 'EMAIL' | 'PHONE';

  @IsString()
  @MinLength(3)
  @MaxLength(320)
  @Validate(ValidCustomerContact)
  value!: string;
}

export class CreateCustomerDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  company?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CustomerContactDto)
  contacts?: CustomerContactDto[];
}

export class UpdateCustomerDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  company?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CustomerContactDto)
  contacts?: CustomerContactDto[];
}

export class LinkCustomerIdentityDto {
  @IsString()
  @MinLength(8)
  @MaxLength(160)
  anonymousId!: string;
}

export class ListCustomersQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsIn(['EMAIL', 'PHONE'])
  contactKind?: 'EMAIL' | 'PHONE';

  @IsOptional()
  @IsString()
  @MaxLength(320)
  contact?: string;

  @IsOptional()
  @IsString()
  @IsUUID()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}
