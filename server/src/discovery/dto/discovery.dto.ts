import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DiscoveredPageStatus } from '../../database/entities/discovery.enums';
import { DISCOVERY_LIMITS } from '../crawl/crawl-limits';

export class StartDiscoveryDto {
  @IsUUID()
  connectionId!: string;

  @IsUUID()
  environmentId!: string;

  /** Extra pages to visit, relative to the environment's base URL. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  @Matches(/^\/(?![/\\])[^\s\\]*$/, {
    each: true,
    message: 'Each start path must begin with a single / and have no spaces',
  })
  startPaths?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(DISCOVERY_LIMITS.maxPages)
  maxPages?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(DISCOVERY_LIMITS.maxDepth)
  maxDepth?: number;
}

class PageQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class ListDiscoveryRunsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  connectionId?: string;
}

export class ListDiscoveredPagesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  runId?: string;

  @IsOptional()
  @IsEnum(DiscoveredPageStatus)
  status?: DiscoveredPageStatus;

  /** Matches part of the path or title. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(200)
  search?: string;
}
