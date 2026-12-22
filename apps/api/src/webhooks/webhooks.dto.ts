import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsString,
  IsUrl,
  Length,
  Matches,
} from 'class-validator';

export class CreateWebhookDto {
  @IsString() @Length(1, 120) name!: string;
  @IsUrl({ require_protocol: true, require_tld: true }) @Length(1, 2048) endpointUrl!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @Matches(/^[a-z][a-z0-9_.-]{1,119}$/, { each: true })
  events!: string[];
}
