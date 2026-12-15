import { createWriteStream } from 'node:fs';
import { createReadStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../auth/decorators/public.decorator.js';
import { StorageService } from './storage.service.js';
import { attachmentDisposition } from './storage-driver.js';

/**
 * Serves the local driver's signed links (development only). The signed
 * token is the permission: it names one file, one operation and an expiry.
 */
@ApiExcludeController()
@Public()
@Controller('storage/local')
export class LocalStorageController {
  constructor(private readonly storage: StorageService) {}

  @Put(':token')
  @HttpCode(HttpStatus.NO_CONTENT)
  async upload(
    @Param('token') token: string,
    @Req() request: Request,
  ): Promise<void> {
    const local = this.storage.local;
    const ticket = local?.verify(token, 'put');
    if (!local || !ticket || ticket.size === undefined) {
      throw new NotFoundException('This upload link is invalid or expired.');
    }
    const expected = ticket.size;
    const file = await local.ensureDir(ticket.k);
    let received = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length;
        if (received > expected) {
          callback(
            new BadRequestException('The file is larger than declared.'),
          );
          return;
        }
        callback(null, chunk);
      },
    });
    try {
      await pipeline(request, limit, createWriteStream(file));
      if (received !== expected) {
        throw new BadRequestException('The file size does not match.');
      }
    } catch (error) {
      await rm(file, { force: true });
      throw error instanceof BadRequestException
        ? error
        : new BadRequestException('Upload failed.');
    }
  }

  @Get(':token')
  async download(
    @Param('token') token: string,
    @Res() response: Response,
  ): Promise<void> {
    const local = this.storage.local;
    const ticket = local?.verify(token, 'get');
    if (!local || !ticket) {
      throw new NotFoundException('This download link is invalid or expired.');
    }
    const file = local.filePath(ticket.k);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw new NotFoundException('File not found.');
    response.setHeader(
      'Content-Type',
      ticket.type ?? 'application/octet-stream',
    );
    response.setHeader('Content-Length', String(info.size));
    response.setHeader(
      'Content-Disposition',
      attachmentDisposition(ticket.name ?? 'file'),
    );
    response.setHeader('Cache-Control', 'private, no-store');
    await pipeline(createReadStream(file), response);
  }
}
