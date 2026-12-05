/// <reference types="@cloudflare/workers-types" />

export interface CloudflareEnv {
  DB: D1Database;
  CACHE: KVNamespace;
  UPLOADS: R2Bucket;
}

declare module 'h3' {
  interface H3EventContext {
    cloudflare?: { env: CloudflareEnv; context: ExecutionContext };
  }
}

declare module '#auth-utils' {
  interface User {
    id: string;
    displayName: string;
    avatar: string | null;
    discordId: string | null;
    twitchId: string | null;
    twitchLogin: string | null;
  }
}

export {};
