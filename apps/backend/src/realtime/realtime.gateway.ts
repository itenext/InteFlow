import { Logger } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { REALTIME_PATH, type RealtimeEvents } from '@inteflow/shared';
import type { Server, Socket } from 'socket.io';
import { SessionUserService } from '../auth/session-user.service.js';

type AppServer = Server<Record<string, never>, RealtimeEvents>;
type AppSocket = Socket<Record<string, never>, RealtimeEvents>;

const userRoom = (userId: string) => `user:${userId}`;

/**
 * Socket.IO: the server only pushes events; everything a browser does goes
 * through the REST API, where the rules are checked. A connection needs a
 * valid access token and is closed when that token expires (the browser
 * reconnects with a fresh one). Each socket joins only its own user room;
 * the server decides who receives each event, after saving it.
 */
@WebSocketGateway({ path: REALTIME_PATH })
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly expiryTimers = new Map<string, NodeJS.Timeout>();
  /** Open connections per person: online while at least one is open. */
  private readonly connections = new Map<string, number>();

  @WebSocketServer()
  private readonly server!: AppServer;

  constructor(private readonly sessions: SessionUserService) {}

  async handleConnection(client: AppSocket): Promise<void> {
    const auth = client.handshake.auth as { token?: unknown } | undefined;
    const token = typeof auth?.token === 'string' ? auth.token : null;
    const session = token ? await this.sessions.fromAccessToken(token) : null;
    if (!session || session.user.mustChangePassword) {
      client.disconnect(true);
      return;
    }
    await client.join(userRoom(session.user.id));
    // The browser may have gone while we checked the token.
    if (client.disconnected) return;
    const userId = session.user.id;
    (client.data as { userId?: string }).userId = userId;
    const open = (this.connections.get(userId) ?? 0) + 1;
    this.connections.set(userId, open);
    if (open === 1)
      this.server.emit('presence:update', { userId, online: true });

    const msLeft = session.payload.exp * 1000 - Date.now();
    const timer = setTimeout(
      () => client.disconnect(true),
      Math.max(msLeft, 0),
    );
    timer.unref();
    this.expiryTimers.set(client.id, timer);
  }

  handleDisconnect(client: AppSocket): void {
    const timer = this.expiryTimers.get(client.id);
    if (timer) clearTimeout(timer);
    this.expiryTimers.delete(client.id);

    const userId = (client.data as { userId?: string }).userId;
    if (!userId) return;
    const open = (this.connections.get(userId) ?? 1) - 1;
    if (open > 0) {
      this.connections.set(userId, open);
      return;
    }
    this.connections.delete(userId);
    this.server?.emit('presence:update', { userId, online: false });
  }

  /** People with the app open right now. */
  onlineUserIds(): string[] {
    return [...this.connections.keys()];
  }

  /** Sends an event to every open tab of these people. */
  emitToUsers<E extends keyof RealtimeEvents>(
    userIds: Iterable<string>,
    event: E,
    ...args: Parameters<RealtimeEvents[E]>
  ): void {
    const rooms = [...new Set(userIds)].map(userRoom);
    if (rooms.length === 0 || !this.server) return;
    try {
      this.server.to(rooms).emit(event, ...args);
    } catch (error) {
      // Realtime is best effort: the data is already saved and the browser
      // catches up on reconnect.
      this.logger.warn(`Realtime emit failed: ${String(error)}`);
    }
  }

  /** Closes a person's connections (deactivation, sign-out everywhere). */
  disconnectUser(userId: string): void {
    this.server?.in(userRoom(userId)).disconnectSockets(true);
  }
}
