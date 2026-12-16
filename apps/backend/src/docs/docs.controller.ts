import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  DocPageView,
  DocRevisionSummary,
  DocRevisionView,
  DocTreeItem,
  MentionCandidate,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CreateDocDto, RestoreDocDto, UpdateDocDto } from './dto/doc.dto.js';
import { DocsService } from './docs.service.js';

const Id = () => Param('id', ParseUUIDPipe);
const ProjectId = () => Param('projectId', ParseUUIDPipe);

@ApiTags('Docs')
@ApiBearerAuth()
@Controller()
export class DocsController {
  constructor(private readonly docs: DocsService) {}

  @Get('projects/:projectId/docs')
  @ApiOperation({ summary: "A project's pages (no bodies), for the tree" })
  tree(
    @CurrentUser() actor: AuthUser,
    @ProjectId() projectId: string,
  ): Promise<DocTreeItem[]> {
    return this.docs.tree(actor, projectId);
  }

  @Get('projects/:projectId/docs/people')
  @ApiOperation({ summary: 'Who can be @mentioned in the pages' })
  people(
    @CurrentUser() actor: AuthUser,
    @ProjectId() projectId: string,
  ): Promise<MentionCandidate[]> {
    return this.docs.people(actor, projectId);
  }

  @Post('projects/:projectId/docs')
  @ApiOperation({ summary: 'New page (anyone who can see the project)' })
  create(
    @CurrentUser() actor: AuthUser,
    @ProjectId() projectId: string,
    @Body() dto: CreateDocDto,
  ): Promise<DocPageView> {
    return this.docs.create(actor, projectId, dto);
  }

  @Get('docs/:id')
  get(@CurrentUser() actor: AuthUser, @Id() id: string): Promise<DocPageView> {
    return this.docs.findOne(actor, id);
  }

  @Patch('docs/:id')
  @ApiOperation({
    summary: 'Save a new version (409 if someone saved since your version)',
  })
  update(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: UpdateDocDto,
  ): Promise<DocPageView> {
    return this.docs.update(actor, id, dto);
  }

  @Delete('docs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Author or Admin; a page without sub-pages' })
  remove(@CurrentUser() actor: AuthUser, @Id() id: string): Promise<void> {
    return this.docs.remove(actor, id);
  }

  @Get('docs/:id/revisions')
  @ApiOperation({ summary: 'History, newest first' })
  revisions(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
  ): Promise<DocRevisionSummary[]> {
    return this.docs.revisions(actor, id);
  }

  @Get('docs/:id/revisions/:version')
  revision(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Param('version', ParseIntPipe) version: number,
  ): Promise<DocRevisionView> {
    return this.docs.revision(actor, id, version);
  }

  @Post('docs/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bring an earlier version back (as a new one)' })
  restore(
    @CurrentUser() actor: AuthUser,
    @Id() id: string,
    @Body() dto: RestoreDocDto,
  ): Promise<DocPageView> {
    return this.docs.restore(actor, id, dto.version);
  }
}
