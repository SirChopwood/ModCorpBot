/**
 * WebSocket endpoint for live updates: connect to /_ws?topic=competition:12.
 * Only public topics are allowed; messages carry scores and event status, nothing private.
 */
const ALLOWED = /^(competition|rrm|raid):[\w-]{1,64}$/;

function topicOf(url: string | undefined) {
  if (!url) return null;

  const topic = new URL(url, 'http://local').searchParams.get('topic');

  return topic && ALLOWED.test(topic) ? topic : null;
}

export default defineWebSocketHandler({
  open(peer) {
    const topic = topicOf(peer.request?.url);
    if (!topic) {
      peer.close(1008, 'Unknown topic');
      return;
    }

    peer.subscribe(topic);
    trackLocalPeer(topic, peer);

    peer.send(JSON.stringify({ topic, type: 'hello' }));
  },

  close(peer) {
    untrackLocalPeer(peer);
  },
});
