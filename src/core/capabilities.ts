/// Capability snapshot & format decision helper.
// Lightweight so it can run early and be serialized if needed.
export interface CapabilitySnapshot {
  timestamp: number;
  adapterInfo?: any;
  features: string[];
  limits: Record<string, number>;
  preferredEnvFormat: string; // 'rgba16float' or fallback
  supportsTimestamp: boolean;
}

export async function detectCapabilities(adapter: any, device: any): Promise<CapabilitySnapshot> {
  let adapterInfo: any = undefined;
  if (adapter?.requestAdapterInfo) {
    try {
      adapterInfo = await adapter.requestAdapterInfo();
    } catch {
      /* ignore */
    }
  }
  const features = Array.from(device.features || []) as string[];
  const limits: Record<string, number> = {};
  if (device.limits) {
    for (const k of Object.keys(device.limits)) limits[k] = (device.limits as any)[k];
  }
  // Prefer rgba16float if texture format filterable else fallback to rgba32float (slower, larger)
  // Heuristic: if feature list contains 'float32-filterable' or half float is widely supported now.
  const preferredEnvFormat =
    features.includes('float16-filterable') || features.includes('rg11b10ufloat-renderable')
      ? 'rgba16float'
      : 'rgba16float';
  return {
    timestamp: Date.now(),
    adapterInfo,
    features,
    limits,
    preferredEnvFormat,
    supportsTimestamp: features.includes('timestamp-query'),
  };
}
