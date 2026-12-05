/** Extra lines for /status, registered by modules (for example the Twitch connection state). */
const providers = new Map<string, () => string>();

export function registerStatus(name: string, provider: () => string) {
  providers.set(name, provider);
}

export function unregisterStatus(name: string) {
  providers.delete(name);
}

export function statusLines() {
  return [...providers.entries()].map(([name, fn]) => {
    try {
      return { name, value: fn() };
    } catch {
      return { name, value: 'unknown' };
    }
  });
}
