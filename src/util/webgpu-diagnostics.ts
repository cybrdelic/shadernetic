/**
 * Environment and WebGPU diagnostics
 */

export function getEnvironmentInfo() {
  const info = {
    userAgent: navigator.userAgent,
    webgpuAvailable: 'gpu' in navigator,
    chromeVersion: null as string | null,
    firefoxVersion: null as string | null,
    isVSCodeBrowser: navigator.userAgent.includes('VS Code'),
    platform: navigator.platform,
    language: navigator.language,
  };

  // Detect Chrome version
  const chromeMatch = navigator.userAgent.match(/Chrome\/(\d+)/);
  if (chromeMatch && chromeMatch[1]) {
    info.chromeVersion = chromeMatch[1];
  }

  // Detect Firefox version
  const firefoxMatch = navigator.userAgent.match(/Firefox\/(\d+)/);
  if (firefoxMatch && firefoxMatch[1]) {
    info.firefoxVersion = firefoxMatch[1];
  }

  return info;
}

export async function diagnoseWebGPU() {
  const result = {
    envInfo: getEnvironmentInfo(),
    webgpuSupported: false,
    adapterAvailable: false,
    deviceCreated: false,
    preferredFormat: null as string | null,
    error: null as string | null,
  };

  try {
    if (!('gpu' in navigator)) {
      result.error = 'WebGPU API not available in navigator';
      return result;
    }

    result.webgpuSupported = true;

    const adapter = await (navigator as any).gpu.requestAdapter();
    if (!adapter) {
      result.error = 'No WebGPU adapter available';
      return result;
    }

    result.adapterAvailable = true;

    // Request the same features as the engine
    const requiredFeatures: string[] = [];
    if (adapter.features.has('timestamp-query')) {
      requiredFeatures.push('timestamp-query');
    }

    const device = await adapter.requestDevice({
      requiredFeatures: requiredFeatures as any,
    });
    if (!device) {
      result.error = 'Failed to create WebGPU device';
      return result;
    }

    result.deviceCreated = true;

    try {
      result.preferredFormat = (navigator as any).gpu.getPreferredCanvasFormat();
    } catch (e) {
      result.error = `Failed to get preferred canvas format: ${e}`;
    }
  } catch (e) {
    result.error = `WebGPU diagnosis failed: ${e}`;
  }

  return result;
}
