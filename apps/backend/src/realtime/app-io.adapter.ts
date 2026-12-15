import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

/** Socket.IO with the same allowed origins as the REST API. */
export class AppIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  override createIOServer(
    port: number | undefined,
    options?: ServerOptions,
  ): Server {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins, credentials: false },
      // Messages and events are small; uploads go to storage, never here.
      maxHttpBufferSize: 64 * 1024,
    } as ServerOptions);
  }
}
