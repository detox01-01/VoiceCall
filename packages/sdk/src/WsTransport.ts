export type EventHandler = (data: unknown) => void;

interface AckEntry {
  resolve: (data: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

function toWebSocketUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  if (parsed.protocol === 'http:') parsed.protocol = 'ws:';
  if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
  if (parsed.pathname === '' || parsed.pathname === '/') {
    parsed.pathname = '/ws';
  }
  return parsed.toString();
}

export class WsTransport {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<EventHandler>>();
  private pendingAcks = new Map<number, AckEntry>();
  private nextId = 1;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private url: string;
  private intentionallyClosed = false;

  public connected = false;

  constructor(serverUrl: string) {
    this.url = toWebSocketUrl(serverUrl);
  }

  connect(): Promise<void> {
    this.intentionallyClosed = false;

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        this.connected = true;
        this.startPing();
        settled = true;
        resolve();
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error(`Unable to connect to WebSocket server at ${this.url}`));
        }
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        if (event.data === 'pong') return;

        let msg: { t?: string; e?: string; d?: unknown; id?: number };
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.t === 'ack' && typeof msg.id === 'number') {
          const entry = this.pendingAcks.get(msg.id);
          if (entry) {
            clearTimeout(entry.timer);
            this.pendingAcks.delete(msg.id);
            entry.resolve(msg.d);
          }
          return;
        }

        if (msg.t === 'event' && typeof msg.e === 'string') {
          this.dispatch(msg.e, msg.d);
        }
      };

      ws.onclose = (ev) => {
        this.connected = false;
        this.stopPing();
        this.clearPendingAcks();
        const reason = ev.reason || (this.intentionallyClosed ? 'client_disconnect' : 'connection_closed');
        this.dispatch('disconnect', reason);
      };
    });
  }

  on(event: string, handler: EventHandler): void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler);
  }

  emit(event: string, data?: unknown, ack?: (response: unknown) => void): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    if (ack) {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        const entry = this.pendingAcks.get(id);
        if (entry) {
          this.pendingAcks.delete(id);
          entry.resolve({ ok: false, error: 'Server response timed out.' });
        }
      }, 10000);

      this.pendingAcks.set(id, { resolve: ack, timer });
      this.ws.send(JSON.stringify({ t: 'emit', e: event, d: data, id }));
    } else {
      this.ws.send(JSON.stringify({ t: 'emit', e: event, d: data }));
    }
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.stopPing();
    this.clearPendingAcks();
    this.connected = false;
    if (this.ws) {
      try {
        this.ws.close(1000, 'client_disconnect');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }

  private dispatch(event: string, data: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      handler(data);
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send('ping');
      }
    }, 25000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearPendingAcks(): void {
    for (const entry of this.pendingAcks.values()) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: 'Disconnected from server.' });
    }
    this.pendingAcks.clear();
  }
}
