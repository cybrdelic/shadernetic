// Simple remote logging utility (fire-and-forget) using sendBeacon fallback to fetch.
// Usage: remoteLog('panel-mode', { detail: 'canvas still black', size: [w,h] });

export type RemoteLogPayload = Record<string, any> & { t?: number };

const ENDPOINT = '/_log'; // adjust to real endpoint/server route

export function remoteLog(event: string, data: RemoteLogPayload = {}) {
  // Allow disabling remote logging globally (helps during local dev when endpoint 404s).
  if ((window as any).__DISABLE_REMOTE_LOG) return;
  try {
    const payload = JSON.stringify({ evt: event, ...data, t: Date.now() });
    const blob = new Blob([payload], { type: 'application/json' });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(ENDPOINT, blob);
    } else {
      fetch(ENDPOINT, {
        method: 'POST',
        body: payload,
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
      }).catch(() => {});
    }
  } catch (_) {
    /* swallow */
  }
}
