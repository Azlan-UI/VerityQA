import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  CreateTestCaseDto,
  ListTestCasesQueryDto,
  RejectTestCaseDto,
  UpdateTestCaseDto,
} from './dto/test-case.dto';
import { TestCasesService } from './test-cases.service';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

// JwtAuthGuard is global; the service checks project ownership.
@Controller()
export class TestCasesController {
  constructor(private readonly service: TestCasesService) {}

  @Post('projects/:projectId/test-cases')
  create(
    @Id('projectId') projectId: string,
    @Body() dto: CreateTestCaseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.create(projectId, dto, user);
  }

  @Get('projects/:projectId/test-cases')
  findAll(
    @Id('projectId') projectId: string,
    @Query() query: ListTestCasesQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findAll(projectId, query, user);
  }

  @Get('test-cases/:id')
  findOne(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.findOne(id, user);
  }

  @Patch('test-cases/:id')
  update(
    @Id('id') id: string,
    @Body() dto: UpdateTestCaseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Post('test-cases/:id/approve')
  @HttpCode(200)
  approve(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.approve(id, user);
  }

  @Post('test-cases/:id/reject')
  @HttpCode(200)
  reject(
    @Id('id') id: string,
    @Body() dto: RejectTestCaseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.reject(id, dto, user);
  }

  @Delete('test-cases/:id')
  archive(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.archive(id, user);
  }
}
