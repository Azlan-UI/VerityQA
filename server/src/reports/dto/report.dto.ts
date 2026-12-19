import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class ReportQueryDto {
  /** The environment of the newest run if left out. */
  @IsOptional()
  @IsUUID()
  environmentId?: string;
}

export class ReportHistoryQueryDto extends ReportQueryDto {
  /** The newest runs of each kind. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;
}

export class CompareRunsQueryDto {
  @IsUUID()
  from!: string;

  @IsUUID()
  to!: string;
}
