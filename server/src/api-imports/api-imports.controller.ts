import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApiImportsService } from './api-imports.service';
import {
  ImportApiFileDto,
  ListApiEndpointsQueryDto,
} from './dto/api-imports.dto';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const Id = (name: string) => Param(name, new ParseUUIDPipe());

// JwtAuthGuard is global; the service checks project ownership.
@Controller('projects/:projectId')
export class ApiImportsController {
  constructor(private readonly service: ApiImportsService) {}

  /** The file is kept in memory only and discarded after parsing. */
  @Post('api-imports')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 5 },
    }),
  )
  importFile(
    @Id('projectId') projectId: string,
    @Body() dto: ImportApiFileDto,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file?.buffer.length) {
      throw new BadRequestException('Choose a file to import');
    }
    return this.service.importFile(
      projectId,
      dto.connectionId,
      file.buffer,
      user,
    );
  }

  @Get('api-endpoints')
  findAll(
    @Id('projectId') projectId: string,
    @Query() query: ListApiEndpointsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findAll(projectId, query, user);
  }

  @Get('api-endpoints/:endpointId')
  findOne(
    @Id('projectId') projectId: string,
    @Id('endpointId') endpointId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findOne(projectId, endpointId, user);
  }
}
