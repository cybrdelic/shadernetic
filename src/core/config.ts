// Runtime feature flags / kill switches. Read once at engine bring-up.
// Set via: window.__TESSELARITY_FLAGS = { disableTimestamp: true, disableRemoteLog: true }
export interface RuntimeFlags {
  disableTimestamp?: boolean;
  disablePMREM?: boolean;
  disableRemoteLog?: boolean;
}

export function readRuntimeFlags(): RuntimeFlags {
  if (typeof window === 'undefined') return {};
  return (window as any).__TESSELARITY_FLAGS || {};
}
