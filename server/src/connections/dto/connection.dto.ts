import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  ConnectionKind,
  ConnectionStatus,
} from '../../database/entities/connection.enums';

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Optional, but unlike IsOptional an explicit null is still validated. */
export const IfPresent = () =>
  ValidateIf((_object, value: unknown) => value !== undefined);

export class CreateConnectionDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEnum(ConnectionKind)
  kind!: ConnectionKind;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(253, { each: true })
  allowedHosts!: string[];

  @Equals(true, {
    message: 'You must confirm that you are authorized to test this target',
  })
  authorizationConfirmed!: boolean;
}

export class UpdateConnectionDto {
  @IfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IfPresent()
  @IsEnum(ConnectionKind)
  kind?: ConnectionKind;

  @IfPresent()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(253, { each: true })
  allowedHosts?: string[];

  @IfPresent()
  @IsEnum(ConnectionStatus)
  status?: ConnectionStatus;
}

export class ListConnectionsQueryDto {
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
