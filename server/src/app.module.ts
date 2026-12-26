import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { HttpModule } from './common/http/http.module';
import { RateLimitGuard } from './common/http/rate-limit.guard';
import { RedisModule } from './common/redis/redis.module';
import { HealthModule } from './common/health/health.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { ProjectsModule } from './projects/projects.module';
import { ConnectionsModule } from './connections/connections.module';
import { ApiImportsModule } from './api-imports/api-imports.module';
import { DiscoveryModule } from './discovery/discovery.module';
import { RequirementsModule } from './requirements/requirements.module';
import { TestCasesModule } from './test-cases/test-cases.module';
import { AiPlanningModule } from './ai-planning/ai-planning.module';
import { TestRunsModule } from './test-runs/test-runs.module';
import { PerformanceModule } from './performance/performance.module';
import { ReportsModule } from './reports/reports.module';
import { JobsModule } from './jobs/jobs.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    DatabaseModule,
    JobsModule.forRoot(),
    RedisModule,
    HttpModule,
    HealthModule,
    AuditModule,
    AuthModule,
    UsersModule,
    AdminModule,
    ProjectsModule,
    ConnectionsModule,
    ApiImportsModule,
    DiscoveryModule,
    RequirementsModule,
    TestCasesModule,
    AiPlanningModule,
    TestRunsModule,
    PerformanceModule,
    ReportsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
