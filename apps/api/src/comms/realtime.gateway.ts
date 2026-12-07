import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { AuthService } from '../core/auth.service';

/** Socket.IO: each authenticated user joins a private room "<tenant>:<userId>". Events: message, notification. */
@WebSocketGateway({ cors: { origin: (process.env.CORS_ORIGINS ?? '').split(',').filter(Boolean) } })
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer() server!: Server;
  constructor(private readonly auth: AuthService) {}

  async handleConnection(client: Socket) {
    try {
      const token = (client.handshake.auth as { token?: string } | undefined)?.token ?? '';
      const ctx = await this.auth.verify(token);
      // the root super-admin belongs to no school: it names the one it works in (same rule as the X-Tenant header)
      const named = (client.handshake.auth as { tenant?: string } | undefined)?.tenant ?? '';
      const tenant = ctx.tenantSlug ?? (ctx.principal.isRoot && /^[a-z0-9_]{2,40}$/.test(named) ? named : undefined);
      if (!tenant) throw new Error('no tenant');
      await client.join(`${tenant}:${ctx.principal.id}`);
    } catch { client.disconnect(true); }
  }

  emitToUsers(tenant: string, userIds: string[], event: string, payload: unknown) {
    if (!this.server) return;
    for (const id of userIds) this.server.to(`${tenant}:${id}`).emit(event, payload);
  }
}
