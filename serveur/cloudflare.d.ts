// Le strict nécessaire de l'API de Cloudflare, pour ne pas ajouter un paquet entier de types.
declare module 'cloudflare:workers' {
  export class DurableObject<E> { constructor(ctx: DurableObjectState, env: E); protected ctx: DurableObjectState; protected env: E }
}
interface SqlStorage { exec<T = Record<string, unknown>>(q: string, ...v: unknown[]): Iterable<T> & { toArray(): T[]; one(): T } }
interface DurableObjectState {
  storage: { sql: SqlStorage; transactionSync<T>(fn: () => T): T; deleteAll(): Promise<void> };
  acceptWebSocket(ws: WebSocket): void; getWebSockets(): WebSocket[]; setWebSocketAutoResponse(p: WebSocketRequestResponsePair): void;
}
interface WebSocket { serializeAttachment(v: unknown): void; deserializeAttachment(): unknown }
declare class WebSocketPair { 0: WebSocket; 1: WebSocket }
declare class WebSocketRequestResponsePair { constructor(a: string, b: string) }
interface ResponseInit { webSocket?: WebSocket }
