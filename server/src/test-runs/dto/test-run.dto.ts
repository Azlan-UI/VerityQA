import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { IfPresent } from '../../connections/dto/connection.dto';
import {
  ApplicationModule,
  TestType,
} from '../../database/entities/requirement.enums';
import { TestRunStatus } from '../../database/entities/test-run.enums';
import { TEST_CASE_TYPES } from '../../test-cases/plan-rules';
import { RUN_LIMITS } from '../run-limits';

export class StartTestRunDto {
  @IsUUID()
  connectionId!: string;

  @IsUUID()
  environmentId!: string;

  /** Exactly these tests. Leave out to choose by module and type. */
  @IfPresent()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(RUN_LIMITS.maxTests)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  testCaseIds?: string[];

  @IfPresent()
  @IsArray()
  @ArrayUnique()
  @IsEnum(ApplicationModule, { each: true })
  modules?: ApplicationModule[];

  @IfPresent()
  @IsArray()
  @ArrayUnique()
  @IsIn(TEST_CASE_TYPES, { each: true })
  types?: TestType[];

  /** Required, for every run, when the environment is production. */
  @IfPresent()
  @IsBoolean()
  confirmProduction?: boolean;
}

export class ListTestRunsQueryDto {
  @IsOptional()
  @IsEnum(TestRunStatus)
  status?: TestRunStatus;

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
