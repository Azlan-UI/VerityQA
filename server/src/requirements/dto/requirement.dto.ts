import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { IfPresent, trim } from '../../connections/dto/connection.dto';
import {
  ApplicationModule,
  RequirementStatus,
  TestType,
} from '../../database/entities/requirement.enums';

export class CreateRequirementDto {
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  description!: string;

  /** May be empty; suggestions are made from the description. */
  @IfPresent()
  @IsArray()
  @ArrayUnique()
  @IsEnum(ApplicationModule, { each: true })
  modules?: ApplicationModule[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(TestType, { each: true })
  testTypes!: TestType[];
}

export class UpdateRequirementDto {
  @IfPresent()
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  description?: string;

  @IfPresent()
  @IsArray()
  @ArrayUnique()
  @IsEnum(ApplicationModule, { each: true })
  modules?: ApplicationModule[];

  /** Suggested modules to leave out of scope. */
  @IfPresent()
  @IsArray()
  @ArrayUnique()
  @IsEnum(ApplicationModule, { each: true })
  declinedModules?: ApplicationModule[];

  @IfPresent()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(TestType, { each: true })
  testTypes?: TestType[];
}

export class ListRequirementsQueryDto {
  @IsOptional()
  @IsEnum(RequirementStatus)
  status?: RequirementStatus;

  /** Matches part of the description. */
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
