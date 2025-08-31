// errorWrap.ts – utilities to produce richly annotated runtime errors with context.
// These helpers let us wrap lower-level WebGPU / engine initialization failures
// with additional diagnostic state so the user sees *why* an invariant failed,
// what was expected, and the partial environment snapshot at the time.

export interface EnrichedErrorContext {
  phase: string;
  step?: string;
  expected?: any;
  actual?: any;
  canvas?: {
    width: number;
    height: number;
    clientWidth: number;
    clientHeight: number;
    dpr: number;
  };
  flags?: any;
  caps?: any;
  hint?: string;
  meta?: Record<string, any>;
}

export function enrichError(err: any, ctx: EnrichedErrorContext): Error {
  // Reuse existing error instance when possible so original stack is preserved.
  let base: Error;
  if (err instanceof Error) {
    base = err;
  } else {
    base = new Error(String(err));
  }
  const payload = {
    message: base.message,
    name: base.name,
    ...ctx,
  };
  const annotation = `\n---[ Engine Error Context ]---\n` + JSON.stringify(payload, null, 2);
  if (!base.message.includes('Engine Error Context')) {
    (base as any).originalMessage = base.message;
    base.message = base.message + annotation;
  }
  (base as any).context = ctx;
  (window as any).__TESSELARITY_LAST_ERROR = payload;
  return base;
}

// Helper to build a concise {expected, actual} pair for common checks.
export function expect<T>(
  label: string,
  value: T,
  predicate: (v: T) => boolean,
  expectedDesc: string
) {
  if (!predicate(value)) {
    throw enrichError(new Error(`${label} failed expectation: ${expectedDesc}`), {
      phase: label,
      expected: expectedDesc,
      actual: value,
    });
  }
  return value;
}
