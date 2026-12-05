import type { H3Event } from 'h3';
import type { Peer } from 'crossws';

/**
 * Live updates. Pages and overlays open a WebSocket to /_ws?topic=<topic> and receive JSON messages.
 * In production every socket lives in the one Durable Object, and publish() goes through it.
 * Under `nuxt dev` there is no Durable Object, so sockets are tracked here in memory instead.
 */

const localPeers = new Map<string, Set<Peer>>();

export function trackLocalPeer(topic: string, peer: Peer) {
  if (!localPeers.has(topic)) localPeers.set(topic, new Set());

  localPeers.get(topic)!.add(peer);
}

export function untrackLocalPeer(peer: Peer) {
  for (const peers of localPeers.values()) peers.delete(peer);
}

interface DurableStub {
  publish(topic: string, data: string): Promise<void>;
}

export async function publishLive(event: H3Event, topic: string, message: Record<string, unknown>) {
  const data = JSON.stringify({ topic, ...message });
  const env = event.context.cloudflare?.env as unknown as Record<string, DurableObjectNamespace> | undefined;

  // Under nuxt dev the binding exists but has no class behind it, so use the in-memory peers.
  const binding = import.meta.dev ? undefined : env?.$DurableObject;

  try {
    if (binding) {
      const stub = binding.get(binding.idFromName('server')) as unknown as DurableStub;
      await stub.publish(topic, data);
      return;
    }
  } catch (error) {
    console.error('Live publish failed', error);
    return;
  }

  for (const peer of localPeers.get(topic) ?? []) peer.send(data);
}

export const topics = {
  competition: (id: number) => `competition:${id}`,
  raid: (competitionId: number) => `raid:${competitionId}`,
};
