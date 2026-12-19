import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IfPresent, trim } from '../../connections/dto/connection.dto';
import {
  PerformanceRunStatus,
  PerformanceType,
} from '../../database/entities/performance-run.enums';
import { DEFAULT_THRESHOLDS, PERFORMANCE_LIMITS } from '../performance-limits';

export class LoadRequestDto {
  @IsUUID()
  endpointId!: string;

  /** The endpoint's path with its values filled in, and the query. */
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  url!: string;

  /** JSON as text. */
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  body?: string | null;
}

export class LoadThresholdsDto {
  @IsInt()
  @Min(1)
  @Max(PERFORMANCE_LIMITS.requestTimeoutMs)
  p95Ms: number = DEFAULT_THRESHOLDS.p95Ms;

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0.1)
  @Max(100)
  maxErrorPercent: number = DEFAULT_THRESHOLDS.maxErrorPercent;
}

export class StartPerformanceRunDto {
  @IsUUID()
  connectionId!: string;

  @IsUUID()
  environmentId!: string;

  @IsEnum(PerformanceType)
  type!: PerformanceType;

  @IsInt()
  @Min(1)
  @Max(PERFORMANCE_LIMITS.maxUsers)
  virtualUsers!: number;

  /** The most that all users together may send. */
  @IsInt()
  @Min(1)
  @Max(PERFORMANCE_LIMITS.maxRequestsPerSecond)
  requestsPerSecond: number = PERFORMANCE_LIMITS.maxRequestsPerSecond;

  @IsInt()
  @Min(0)
  @Max(PERFORMANCE_LIMITS.maxSoakSeconds)
  rampUpSeconds = 0;

  /** Without the ramp-up. */
  @IsInt()
  @Min(1)
  @Max(PERFORMANCE_LIMITS.maxSoakSeconds)
  durationSeconds!: number;

  /** How long a user waits after each answer. */
  @IsInt()
  @Min(0)
  @Max(60_000)
  thinkTimeMs = 1000;

  /** For load and soak tests. Without it, users go on until the end. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10_000)
  requestsPerUser?: number | null;

  @IsObject()
  @ValidateNested()
  @Type(() => LoadThresholdsDto)
  thresholds: LoadThresholdsDto = new LoadThresholdsDto();

  /** What every user does, in this order, again and again. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PERFORMANCE_LIMITS.maxRequests)
  @ValidateNested({ each: true })
  @Type(() => LoadRequestDto)
  requests!: LoadRequestDto[];

  /** Sent once, before the load, to sign in with the test account. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => LoadRequestDto)
  signIn?: LoadRequestDto | null;

  /** Required, for every run, when the environment is production. */
  @IfPresent()
  @IsBoolean()
  confirmProduction?: boolean;
}

export class ListPerformanceRunsQueryDto {
  @IsOptional()
  @IsEnum(PerformanceRunStatus)
  status?: PerformanceRunStatus;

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
