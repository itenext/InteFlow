import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthStatus } from '@inteflow/shared';
import { Public } from '../auth/decorators/public.decorator.js';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'API and database status',
    description:
      'Public endpoint. Returns status "ok" when the database answers, "degraded" when it does not.',
  })
  @ApiOkResponse({ description: 'Current health of the API and database.' })
  check(): Promise<HealthStatus> {
    return this.healthService.check();
  }
}
