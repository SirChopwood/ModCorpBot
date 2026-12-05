import { EventEmitter } from 'node:events';
import { env } from './env.ts';
import { createLogger } from './logger.ts';

const log = createLogger('api');

const RETRY_DELAYS = [500, 1000, 2000];
const HEALTH_INTERVAL = 5000;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Talks to the website API. Every call retries with backoff. If a call still fails,
 * the bot enters the paused state and checks /health every few seconds until the API answers.
 * Listen for 'paused' and 'resumed' to react.
 */
class ApiClient extends EventEmitter {
  paused = false;
  private healthTimer: NodeJS.Timeout | undefined;

  async request<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
      try {
        const res = await fetch(`${env.apiUrl}/api/bot${path}`, {
          method,
          headers: {
            authorization: `Bearer ${env.apiKey}`,
            'content-type': 'application/json',
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        });

        // 4xx means the request itself is wrong: retrying will not help and the API is up.
        if (res.status >= 400 && res.status < 500) {
          const detail = await res.text();
          throw new ApiError(res.status, `${method} ${path}: ${res.status} ${detail}`);
        }

        if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`);

        if (res.status === 204) return undefined as T;

        // The request reached the API and was handled, so a bad body must not be retried:
        // a retried POST could act twice.
        const text = await res.text();
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new ApiError(res.status, `${method} ${path}: the response was not valid JSON`);
        }
      } catch (error) {
        if (error instanceof ApiError) throw error;

        lastError = error;
        if (attempt < RETRY_DELAYS.length) await sleep(RETRY_DELAYS[attempt]!);
      }
    }

    this.pause(lastError);
    throw lastError;
  }

  get<T = unknown>(path: string) {
    return this.request<T>('GET', path);
  }

  put<T = unknown>(path: string, body: unknown) {
    return this.request<T>('PUT', path, body);
  }

  post<T = unknown>(path: string, body: unknown) {
    return this.request<T>('POST', path, body);
  }

  pause(reason?: unknown) {
    if (this.paused) return;

    this.paused = true;
    log.warn('Website API unreachable, bot paused', { error: reason });
    this.emit('paused');

    this.healthTimer = setInterval(() => void this.checkHealth(), HEALTH_INTERVAL);
  }

  private async checkHealth() {
    try {
      const res = await fetch(`${env.apiUrl}/api/bot/health`, {
        headers: { authorization: `Bearer ${env.apiKey}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return;

      clearInterval(this.healthTimer);
      this.paused = false;

      log.info('Website API is back, bot resumed');
      this.emit('resumed');
    } catch {
      // Still down; try again on the next tick.
    }
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export const api = new ApiClient();
