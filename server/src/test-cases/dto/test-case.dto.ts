import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IfPresent, trim } from '../../connections/dto/connection.dto';
import { HttpMethod } from '../../database/entities/api-endpoint.enums';
import {
  ApplicationModule,
  TestType,
} from '../../database/entities/requirement.enums';
import type {
  TestAssertion,
  TestInput,
  TestStep,
} from '../../database/entities/test-case.entity';
import {
  AssertionType,
  StepAction,
  TestCaseAuthor,
  TestCasePriority,
  TestCaseStatus,
} from '../../database/entities/test-case.enums';
import { TEST_CASE_TYPES } from '../plan-rules';

export class TestStepDto implements TestStep {
  @IsEnum(StepAction)
  action!: StepAction;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  target?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  value?: string;

  @IsOptional()
  @IsEnum(HttpMethod)
  method?: HttpMethod;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  path?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  body?: string;
}

export class TestAssertionDto implements TestAssertion {
  @IsEnum(AssertionType)
  type!: AssertionType;

  /** For response bodies: a field path such as items.0.name. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  target?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  value?: string;
}

export class TestInputDto implements TestInput {
  @Matches(/^[A-Za-z][\w-]{0,59}$/, {
    message: 'Input names use letters, digits, - and _, starting with a letter',
  })
  name!: string;

  @IsString()
  @MaxLength(1000)
  value!: string;
}

const ListOf = (type: () => new () => object, max: number) =>
  applyDecorators(
    IsArray(),
    ArrayMaxSize(max),
    ValidateNested({ each: true }),
    Type(type),
  );
const Title = () =>
  applyDecorators(Transform(trim), IsString(), MinLength(3), MaxLength(200));
const LongText = () =>
  applyDecorators(Transform(trim), IsString(), MaxLength(2000));
const Preconditions = () =>
  applyDecorators(
    IsArray(),
    ArrayMaxSize(10),
    IsString({ each: true }),
    MinLength(1, { each: true }),
    MaxLength(300, { each: true }),
  );
const CaseType = () =>
  IsIn(TEST_CASE_TYPES, {
    message: `type must be one of: ${TEST_CASE_TYPES.join(', ')}`,
  });

export class CreateTestCaseDto {
  @IsOptional()
  @IsUUID()
  requirementId?: string;

  @IsEnum(ApplicationModule)
  module!: ApplicationModule;

  @Title()
  title!: string;

  @IfPresent()
  @LongText()
  description?: string;

  @CaseType()
  type!: TestType;

  @IfPresent()
  @IsEnum(TestCasePriority)
  priority?: TestCasePriority;

  @IfPresent()
  @Preconditions()
  preconditions?: string[];

  @IfPresent()
  @ListOf(() => TestInputDto, 20)
  inputData?: TestInputDto[];

  @IfPresent()
  @ListOf(() => TestStepDto, 30)
  steps?: TestStepDto[];

  @IfPresent()
  @ListOf(() => TestAssertionDto, 20)
  assertions?: TestAssertionDto[];

  @IfPresent()
  @LongText()
  expectedResult?: string;

  @IsOptional()
  @IsUUID()
  targetPageId?: string | null;

  @IsOptional()
  @IsUUID()
  targetEndpointId?: string | null;
}

export class UpdateTestCaseDto {
  @IfPresent()
  @IsEnum(ApplicationModule)
  module?: ApplicationModule;

  @IfPresent()
  @Title()
  title?: string;

  @IfPresent()
  @LongText()
  description?: string;

  @IfPresent()
  @CaseType()
  type?: TestType;

  @IfPresent()
  @IsEnum(TestCasePriority)
  priority?: TestCasePriority;

  @IfPresent()
  @Preconditions()
  preconditions?: string[];

  @IfPresent()
  @ListOf(() => TestInputDto, 20)
  inputData?: TestInputDto[];

  @IfPresent()
  @ListOf(() => TestStepDto, 30)
  steps?: TestStepDto[];

  @IfPresent()
  @ListOf(() => TestAssertionDto, 20)
  assertions?: TestAssertionDto[];

  @IfPresent()
  @LongText()
  expectedResult?: string;

  /** null removes the link. */
  @IsOptional()
  @IsUUID()
  targetPageId?: string | null;

  @IsOptional()
  @IsUUID()
  targetEndpointId?: string | null;
}

export class RejectTestCaseDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ListTestCasesQueryDto {
  @IsOptional()
  @IsEnum(TestCaseStatus)
  status?: TestCaseStatus;

  @IsOptional()
  @CaseType()
  type?: TestType;

  @IsOptional()
  @IsEnum(ApplicationModule)
  module?: ApplicationModule;

  @IsOptional()
  @IsEnum(TestCaseAuthor)
  generatedBy?: TestCaseAuthor;

  @IsOptional()
  @IsUUID()
  requirementId?: string;

  /** Matches part of the title or description. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  search?: string;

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
