// diagnostics.ts - lightweight GPU/device loss diagnostics & event tracing
// Exposes a small ring buffer of recent events plus helpers to build a loss report.

export interface DiagEvent {
  t: number;
  tag: string;
  data?: any;
}
interface DiagState {
  events: DiagEvent[];
  maxEvents: number;
  caps?: any;
  flags?: any;
  pmremMetrics?: any;
  envState?: any;
  lastErrors: string[];
  deviceLost?: { when: number; info: any } | null;
  submissions: { id: number; t: number; tag: string; data?: any }[];
  nextSubmissionId: number;
}

const state: DiagState = {
  events: [],
  maxEvents: 300,
  lastErrors: [],
  deviceLost: null,
  submissions: [],
  nextSubmissionId: 1,
};

function publish() {
  (window as any).__TESSELARITY_DIAG = state;
}

export function initDiagnostics(caps: any, flags: any) {
  state.caps = caps;
  state.flags = flags;
  publish();
}

export function recordDiagEvent(tag: string, data?: any) {
  state.events.push({ t: performance.now(), tag, data });
  if (state.events.length > state.maxEvents)
    state.events.splice(0, state.events.length - state.maxEvents);
  if (tag === 'pmrem.complete' && data?.metrics) state.pmremMetrics = data.metrics;
  if (tag === 'env.state') state.envState = data;
  publish();
}

export function recordSubmission(tag: string, data?: any) {
  const entry = { id: state.nextSubmissionId++, t: performance.now(), tag, data };
  state.submissions.push(entry);
  if (state.submissions.length > 200) state.submissions.splice(0, state.submissions.length - 200);
  // Also mirror as generic event for unified timeline (optional)
  recordDiagEvent('queue.submit', { id: entry.id, tag, data });
  return entry.id;
}

export function noteUncapturedError(msg: string) {
  state.lastErrors.push(msg);
  if (state.lastErrors.length > 50) state.lastErrors.shift();
  recordDiagEvent('gpu.validationError', { message: msg });
  publish();
}

export function noteDeviceLost(info: any) {
  state.deviceLost = { when: performance.now(), info };
  recordDiagEvent('gpu.deviceLost', { reason: info?.reason, message: info?.message });
  publish();
}

export function getDiagnosticsSnapshot() {
  return { ...state, events: [...state.events] };
}

export function buildDeviceLossReport(): { summary: string; detail: any } {
  const recent = state.events.slice(-40);
  const msg = state.deviceLost?.info?.message || '';
  const hung = /DXGI_ERROR_DEVICE_HUNG/i.test(msg);
  const removed = /DXGI_ERROR_DEVICE_REMOVED/i.test(msg);
  const hints: string[] = [];
  if (hung) hints.push('Likely GPU TDR: split large PMREM or reduce samples.');
  if (removed) hints.push('Device removed by driver; update drivers or lower workload.');
  if (!hung && !removed) hints.push('Unknown reason; inspect validation errors & recent events.');
  if (state.pmremMetrics?.scaled === false)
    hints.push('PMREM ran unscaled; consider forcing fewer samples.');
  if (state.pmremMetrics?.complexity && state.pmremMetrics.complexity > 2.5e7)
    hints.push('High PMREM complexity risk on integrated GPUs.');
  // Submission burst heuristic: many submissions in a very small window -> potential large synchronous workload (e.g., PMREM).
  const lastSubs = state.submissions.slice(-30);
  if (lastSubs.length > 10) {
    const windowMs = lastSubs[lastSubs.length - 1]!.t - lastSubs[0]!.t;
    if (
      windowMs < 50 &&
      hints.indexOf('Likely GPU TDR: split large PMREM or reduce samples.') === -1
    ) {
      hints.push(
        'Rapid burst of submissions (<50ms) before loss; indicates large monolithic workload.'
      );
    }
  }
  if (state.lastErrors.some((e) => /mapAsync/i.test(e))) {
    hints.push(
      'Timestamp read failed after loss (mapAsync AbortError) — normal; ignore for root cause.'
    );
  }
  // Detect PMREM in-flight at loss time
  if (
    state.events.some((e) => e.tag === 'pmrem.start') &&
    !state.events.some((e) => e.tag === 'pmrem.complete')
  ) {
    hints.push(
      'PMREM started but not completed before loss; progressive scheduling may still be too heavy.'
    );
  }
  // Detect immediate (non-progressive) PMREM in-flight at loss
  const pmremStartImmediate = state.events.find(
    (e) => e.tag === 'pmrem.start' && e.data?.progressive === false
  );
  const pmremCompleteImmediate = state.events.find(
    (e) => e.tag === 'pmrem.complete' && e.data?.progressive === false
  );
  if (pmremStartImmediate && !pmremCompleteImmediate) {
    hints.push(
      'Immediate PMREM generation did not finish — large monolithic command buffer likely triggered TDR. Prefer generatePMREMProgressive or lower cubeSize/sample counts.'
    );
  }
  // If validation errors preceded loss recently
  const recentErrors = state.events.filter((e) => e.tag === 'gpu.validationError');
  if (recentErrors.length)
    hints.push(`${recentErrors.length} validation errors before loss — inspect for misuse.`);
  // Build a concise timeline slice (last 15 events)
  const timeline = recent.slice(-15).map((e) => ({
    dt: Math.round(e.t - (state.deviceLost?.when || e.t)),
    tag: e.tag,
    data: e.data,
  }));
  const pmremEvents = state.events.filter((e) => e.tag.startsWith('pmrem.'));
  const summary = `Device lost. Events: ${state.events.length}. Submissions: ${state.submissions.length}. Recent events shown: ${recent.length}. Hints: ${hints.join(' ')}`;
  const detail = {
    caps: state.caps,
    flags: state.flags,
    deviceLost: state.deviceLost,
    pmremMetrics: state.pmremMetrics,
    envState: state.envState,
    recent,
    lastErrors: [...state.lastErrors],
    lastSubmissions: lastSubs,
    timeline,
    pmremEvents,
  };
  return { summary, detail };
}
