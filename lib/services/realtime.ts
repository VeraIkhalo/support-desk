import "server-only";
import Pusher from "pusher";
import { AppError } from "../http";

let client: Pusher | null = null;

export function isRealtimeConfigured(): boolean {
  return Boolean(process.env.PUSHER_APP_ID && process.env.PUSHER_KEY && process.env.PUSHER_SECRET && process.env.PUSHER_CLUSTER);
}

export function realtimeClientConfig(): { key: string; cluster: string } | null {
  if (!isRealtimeConfigured()) return null;
  return { key: process.env.PUSHER_KEY!, cluster: process.env.PUSHER_CLUSTER! };
}

function getPusher(): Pusher {
  if (!isRealtimeConfigured()) throw new AppError(503, "Real-time updates are not configured");
  client ??= new Pusher({
    appId: process.env.PUSHER_APP_ID!,
    key: process.env.PUSHER_KEY!,
    secret: process.env.PUSHER_SECRET!,
    cluster: process.env.PUSHER_CLUSTER!,
    useTLS: true,
    timeout: 5000,
  });
  return client;
}

export function ticketChannel(ticketId: string): string {
  return `private-ticket-${ticketId}`;
}

export function authorizeRealtimeChannel(socketId: string, channel: string) {
  return getPusher().authorizeChannel(socketId, channel);
}

export async function publishSafely(channel: string, event: string, data: unknown): Promise<void> {
  if (!isRealtimeConfigured()) return;
  try {
    await getPusher().trigger(channel, event, data);
  } catch (err) {
    console.warn("[realtime] could not publish event:", err instanceof Error ? err.message : err);
  }
}
