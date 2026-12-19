import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  EnvironmentStatus,
  EnvironmentType,
} from '../../database/entities/environment.enums';
import { IfPresent, trim } from './connection.dto';

export class CreateEnvironmentDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEnum(EnvironmentType)
  type!: EnvironmentType;

  @IsString()
  @MaxLength(2048)
  baseUrl!: string;

  @IfPresent()
  @IsObject()
  configJson?: Record<string, unknown>;
}

export class UpdateEnvironmentDto {
  @IfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IfPresent()
  @IsEnum(EnvironmentType)
  type?: EnvironmentType;

  @IfPresent()
  @IsString()
  @MaxLength(2048)
  baseUrl?: string;

  @IfPresent()
  @IsObject()
  configJson?: Record<string, unknown>;

  @IfPresent()
  @IsEnum(EnvironmentStatus)
  status?: EnvironmentStatus;

  /** Required whenever a change leaves a production environment enabled. */
  @IfPresent()
  @IsBoolean()
  confirmProduction?: boolean;
}

export class SetCredentialsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  password!: string;
}
