import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { DocsController } from './docs.controller.js';
import { DocsService } from './docs.service.js';

/** Project docs: Markdown pages per project, with history. */
@Module({
  imports: [ProjectsModule],
  controllers: [DocsController],
  providers: [DocsService],
  exports: [DocsService],
})
export class DocsModule {}
