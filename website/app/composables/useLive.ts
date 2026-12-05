/**
 * Subscribes to a live topic over /_ws and calls onMessage with each JSON message.
 * Reconnects with backoff, so overlays left open in OBS recover from network blips and deploys.
 * onReconnect runs after a dropped connection comes back, so the page can catch up on what it missed.
 */
export function useLive(
  topic: () => string | null | undefined,
  onMessage: (msg: Record<string, unknown>) => void,
  onReconnect?: () => unknown,
) {
  const connected = ref(false);
  if (import.meta.server) return { connected };

  let socket: WebSocket | null = null;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let everConnected = false;

  function onOpen() {
    connected.value = true;
    retry = 0;

    if (everConnected) void onReconnect?.();
    everConnected = true;
  }

  function onSocketMessage(e: MessageEvent) {
    try {
      onMessage(JSON.parse(e.data));
    } catch {
      /* ignore malformed */
    }
  }

  function onClose() {
    connected.value = false;
    if (stopped) return;

    const delay = Math.min(30000, 1000 * 2 ** retry++);
    timer = setTimeout(connect, delay);
  }

  function connect() {
    const t = topic();
    if (!t || stopped) return;

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    socket = new WebSocket(`${proto}://${location.host}/_ws?topic=${encodeURIComponent(t)}`);

    socket.onopen = onOpen;
    socket.onmessage = onSocketMessage;
    socket.onclose = onClose;
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
  }

  onMounted(connect);
  onBeforeUnmount(stop);

  return { connected };
}
