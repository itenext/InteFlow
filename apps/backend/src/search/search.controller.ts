import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SearchResults } from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { SearchQuery } from './dto/search.query.js';
import { SearchService } from './search.service.js';

@ApiTags('Search')
@ApiBearerAuth()
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @ApiOperation({
    summary:
      'Find projects, tasks, messages, docs and meetings the signed-in person can open',
  })
  find(
    @CurrentUser() actor: AuthUser,
    @Query() query: SearchQuery,
  ): Promise<SearchResults> {
    return this.search.search(actor, query.q, query.kind);
  }
}
