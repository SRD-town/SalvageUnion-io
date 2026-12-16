/**
 * `cloudflare:workers` for this workspace, whose tsconfig carries the DOM's
 * globals rather than workerd's: only what the rooms, the bot's gateway and
 * the Games calls use, typed from `@cloudflare/workers-types`' module entry (which declares no
 * globals).
 */
declare module 'cloudflare:workers' {
  import type {
    DurableObjectNamespace,
    DurableObjectState,
    ExecutionContext,
    Rpc,
    WebSocket,
  } from '@cloudflare/workers-types'

  export abstract class DurableObject<Env = unknown> implements Rpc.DurableObjectBranded {
    [Rpc.__DURABLE_OBJECT_BRAND]: never
    protected ctx: DurableObjectState
    protected env: Env
    constructor(ctx: DurableObjectState, env: Env)
    alarm?(alarmInfo?: { retryCount: number; isRetry: boolean }): void | Promise<void>
    fetch?(request: Request): Response | Promise<Response>
    webSocketClose?(
      ws: WebSocket,
      code: number,
      reason: string,
      wasClean: boolean
    ): void | Promise<void>
    webSocketError?(ws: WebSocket, error: unknown): void | Promise<void>
    webSocketMessage?(ws: WebSocket, message: string | ArrayBuffer): void | Promise<void>
  }

  export abstract class WorkerEntrypoint<Env = unknown, Props = unknown>
    implements Rpc.WorkerEntrypointBranded
  {
    [Rpc.__WORKER_ENTRYPOINT_BRAND]: never
    /** `props`: what the binding that called this entrypoint set (its `wrangler.jsonc`). */
    protected ctx: ExecutionContext & { readonly props: Props }
    protected env: Env
    constructor(ctx: ExecutionContext, env: Env)
  }

  /** This Worker's own classes, by name (`exports` in `wrangler.jsonc`). */
  export const exports: Record<string, DurableObjectNamespace | undefined>
  /** Keep the request's Worker alive for `promise`, after its answer (the module-level `ctx.waitUntil`). */
  export function waitUntil(promise: Promise<unknown>): void

  /** The Worker's bindings, vars and secrets (`src/worker/env.ts` types them). */
  export const env: unknown
}
