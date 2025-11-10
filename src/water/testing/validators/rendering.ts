/**
 * Rendering layer validators
 *
 * Validates visual quality and correctness of water rendering pipeline
 */

import type { CheckResult } from '../../types.js';

// ============================================================================
// Depth Buffer Validation
// ============================================================================

/**
 * Validate depth buffer has no invalid values
 */
export async function validateDepthBuffer(
  device: GPUDevice,
  depthTexture: GPUTexture,
  width: number,
  height: number
): Promise<CheckResult> {
  // Read depth texture to CPU
  const depthData = await readDepthTexture(device, depthTexture, width, height);

  let nanCount = 0;
  let infCount = 0;
  let negativeCount = 0;
  let validPixels = 0;

  for (let i = 0; i < depthData.length; i++) {
    const depth = depthData[i];

    if (isNaN(depth)) {
      nanCount++;
    } else if (!isFinite(depth)) {
      infCount++;
    } else if (depth < 0) {
      negativeCount++;
    } else if (depth > 0 && depth <= 1) {
      validPixels++;
    }
  }

  const passed = nanCount === 0 && infCount === 0 && negativeCount === 0;

  return {
    name: 'Depth buffer validity',
    passed,
    expected: 'All depths in [0, 1]',
    actual: `${validPixels} valid, ${nanCount} NaN, ${infCount} Inf, ${negativeCount} negative`,
    message: passed ? 'All depth values valid' : 'Invalid depth values detected',
  };
}

/**
 * Validate depth buffer coverage (particles rendered)
 */
export function validateDepthCoverage(depthData: Float32Array, minCoverage = 0.01): CheckResult {
  let coveredPixels = 0;

  for (let i = 0; i < depthData.length; i++) {
    if (depthData[i] > 0 && depthData[i] < 1) {
      coveredPixels++;
    }
  }

  const coverage = coveredPixels / depthData.length;
  const passed = coverage >= minCoverage;

  return {
    name: 'Depth coverage',
    passed,
    expected: `>= ${(minCoverage * 100).toFixed(1)}%`,
    actual: `${(coverage * 100).toFixed(2)}%`,
    message: passed ? 'Adequate coverage' : 'Too few particles rendered',
  };
}

/**
 * Validate depth monotonicity (no z-fighting)
 */
export function validateDepthMonotonicity(depthData: Float32Array, width: number): CheckResult {
  let zFightingCount = 0;
  const threshold = 0.0001; // minimum depth difference to consider z-fighting

  // Check horizontal neighbors
  for (let y = 0; y < depthData.length / width; y++) {
    for (let x = 0; x < width - 1; x++) {
      const idx = y * width + x;
      const depth1 = depthData[idx];
      const depth2 = depthData[idx + 1];

      if (depth1 > 0 && depth2 > 0) {
        const diff = Math.abs(depth1 - depth2);
        if (diff < threshold && diff > 0) {
          zFightingCount++;
        }
      }
    }
  }

  const passed = zFightingCount < depthData.length * 0.001; // Allow 0.1% z-fighting

  return {
    name: 'Depth monotonicity',
    passed,
    expected: 'No z-fighting',
    actual: `${zFightingCount} potential z-fighting pixels`,
    message: passed ? 'No significant z-fighting' : 'Z-fighting detected',
  };
}

// ============================================================================
// Normal Buffer Validation
// ============================================================================

/**
 * Validate normal vectors are normalized
 */
export async function validateNormals(normalData: Float32Array): Promise<CheckResult> {
  let unnormalizedCount = 0;
  let nanCount = 0;
  const tolerance = 0.01; // Allow 1% error in magnitude

  for (let i = 0; i < normalData.length; i += 3) {
    const nx = normalData[i];
    const ny = normalData[i + 1];
    const nz = normalData[i + 2];

    if (isNaN(nx) || isNaN(ny) || isNaN(nz)) {
      nanCount++;
      continue;
    }

    const magnitude = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (Math.abs(magnitude - 1.0) > tolerance) {
      unnormalizedCount++;
    }
  }

  const passed = unnormalizedCount === 0 && nanCount === 0;

  return {
    name: 'Normal normalization',
    passed,
    expected: 'All normals unit length',
    actual: `${unnormalizedCount} unnormalized, ${nanCount} NaN`,
    message: passed ? 'All normals normalized' : 'Normalization errors detected',
  };
}

/**
 * Validate normal orientation (should generally point toward camera)
 */
export function validateNormalOrientation(normalData: Float32Array, viewDir: [number, number, number]): CheckResult {
  let backfacingCount = 0;
  let validNormals = 0;

  for (let i = 0; i < normalData.length; i += 3) {
    const nx = normalData[i];
    const ny = normalData[i + 1];
    const nz = normalData[i + 2];

    // Skip zero normals (no surface)
    if (nx === 0 && ny === 0 && nz === 0) continue;

    validNormals++;

    // Dot product with view direction
    const dot = nx * viewDir[0] + ny * viewDir[1] + nz * viewDir[2];

    if (dot < 0) {
      backfacingCount++;
    }
  }

  const backfacingRatio = backfacingCount / validNormals;
  const passed = backfacingRatio < 0.1; // Allow 10% backfacing

  return {
    name: 'Normal orientation',
    passed,
    expected: '< 10% backfacing',
    actual: `${(backfacingRatio * 100).toFixed(1)}% backfacing`,
    message: passed ? 'Good orientation' : 'Too many backfacing normals',
  };
}

// ============================================================================
// Lighting Validation
// ============================================================================

/**
 * Validate lighting output has reasonable luminance
 */
export function validateLuminance(
  colorData: Uint8ClampedArray,
  minLuminance = 0,
  maxLuminance = 255
): CheckResult {
  let underexposed = 0;
  let overexposed = 0;
  let sumLuminance = 0;

  for (let i = 0; i < colorData.length; i += 4) {
    const r = colorData[i];
    const g = colorData[i + 1];
    const b = colorData[i + 2];

    // Calculate luminance (ITU-R BT.709)
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    if (luminance < minLuminance) underexposed++;
    if (luminance > maxLuminance) overexposed++;
    sumLuminance += luminance;
  }

  const avgLuminance = sumLuminance / (colorData.length / 4);
  const passed = underexposed < colorData.length * 0.05 && overexposed < colorData.length * 0.05;

  return {
    name: 'Luminance range',
    passed,
    expected: `${minLuminance} - ${maxLuminance}`,
    actual: `Avg = ${avgLuminance.toFixed(1)}, ${underexposed} under, ${overexposed} over`,
    message: passed ? 'Good exposure' : 'Exposure issues',
  };
}

/**
 * Validate energy conservation (reflected + transmitted ≈ incident)
 *
 * For water surface with Fresnel reflection
 */
export function validateEnergyConservation(
  reflectedEnergy: Float32Array,
  transmittedEnergy: Float32Array,
  tolerance = 0.1
): CheckResult {
  let violations = 0;

  for (let i = 0; i < reflectedEnergy.length; i++) {
    const total = reflectedEnergy[i] + transmittedEnergy[i];

    // Total should be close to 1.0 (normalized incident light)
    if (Math.abs(total - 1.0) > tolerance) {
      violations++;
    }
  }

  const violationRatio = violations / reflectedEnergy.length;
  const passed = violationRatio < 0.01; // Allow 1% violations

  return {
    name: 'Energy conservation',
    passed,
    expected: 'reflected + transmitted ≈ 1.0',
    actual: `${(violationRatio * 100).toFixed(2)}% violations`,
    message: passed ? 'Energy conserved' : 'Energy conservation violated',
  };
}

// ============================================================================
// Bilateral Filter Validation
// ============================================================================

/**
 * Validate bilateral filter preserves depth range
 */
export function validateDepthRangePreservation(
  originalDepth: Float32Array,
  smoothedDepth: Float32Array
): CheckResult {
  let originalMin = Infinity;
  let originalMax = -Infinity;
  let smoothedMin = Infinity;
  let smoothedMax = -Infinity;

  for (let i = 0; i < originalDepth.length; i++) {
    const d = originalDepth[i];
    if (d > 0 && d < 1) {
      originalMin = Math.min(originalMin, d);
      originalMax = Math.max(originalMax, d);
    }
  }

  for (let i = 0; i < smoothedDepth.length; i++) {
    const d = smoothedDepth[i];
    if (d > 0 && d < 1) {
      smoothedMin = Math.min(smoothedMin, d);
      smoothedMax = Math.max(smoothedMax, d);
    }
  }

  const minDiff = Math.abs(originalMin - smoothedMin);
  const maxDiff = Math.abs(originalMax - smoothedMax);
  const tolerance = 0.01;

  const passed = minDiff < tolerance && maxDiff < tolerance;

  return {
    name: 'Depth range preservation',
    passed,
    expected: `Min: ${originalMin.toFixed(4)}, Max: ${originalMax.toFixed(4)}`,
    actual: `Min: ${smoothedMin.toFixed(4)}, Max: ${smoothedMax.toFixed(4)}`,
    message: passed ? 'Range preserved' : 'Range not preserved',
  };
}

/**
 * Validate edge preservation in bilateral filter
 */
export function validateEdgePreservation(
  originalDepth: Float32Array,
  smoothedDepth: Float32Array,
  width: number,
  edgeThreshold = 0.1
): CheckResult {
  let originalEdges = 0;
  let smoothedEdges = 0;

  // Simple edge detection: check horizontal neighbors
  for (let y = 0; y < originalDepth.length / width; y++) {
    for (let x = 0; x < width - 1; x++) {
      const idx = y * width + x;

      const origDiff = Math.abs(originalDepth[idx] - originalDepth[idx + 1]);
      if (origDiff > edgeThreshold) originalEdges++;

      const smoothDiff = Math.abs(smoothedDepth[idx] - smoothedDepth[idx + 1]);
      if (smoothDiff > edgeThreshold) smoothedEdges++;
    }
  }

  const edgePreservationRatio = originalEdges > 0 ? smoothedEdges / originalEdges : 1.0;
  const passed = edgePreservationRatio > 0.7; // Preserve at least 70% of edges

  return {
    name: 'Edge preservation',
    passed,
    expected: `>= 70% edges preserved`,
    actual: `${(edgePreservationRatio * 100).toFixed(1)}% edges preserved`,
    message: `Original: ${originalEdges} edges, Smoothed: ${smoothedEdges} edges`,
  };
}

// ============================================================================
// Surface Continuity
// ============================================================================

/**
 * Validate surface has no gaps (continuous depth)
 */
export function validateSurfaceContinuity(
  depthData: Float32Array,
  width: number,
  maxGapSize = 5
): CheckResult {
  let gapCount = 0;
  let maxGap = 0;

  // Check horizontal gaps
  for (let y = 0; y < depthData.length / width; y++) {
    let currentGap = 0;

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const depth = depthData[idx];

      if (depth === 0 || depth === 1) {
        currentGap++;
      } else {
        if (currentGap > 0) {
          gapCount++;
          maxGap = Math.max(maxGap, currentGap);
        }
        currentGap = 0;
      }
    }
  }

  const passed = maxGap <= maxGapSize;

  return {
    name: 'Surface continuity',
    passed,
    expected: `Gaps <= ${maxGapSize} pixels`,
    actual: `${gapCount} gaps, max = ${maxGap} pixels`,
    message: passed ? 'Surface continuous' : 'Surface has large gaps',
  };
}

// ============================================================================
// Visual Artifacts
// ============================================================================

/**
 * Detect banding artifacts in smooth gradients
 */
export function validateNoBanding(colorData: Uint8ClampedArray, width: number, threshold = 3): CheckResult {
  let bandingCount = 0;

  // Check for abrupt changes in smooth regions
  for (let i = 0; i < colorData.length - 4; i += 4) {
    const r1 = colorData[i];
    const r2 = colorData[i + 4];

    const diff = Math.abs(r1 - r2);

    // If difference is exactly a small integer (like 1, 2, 3), might be banding
    if (diff > 0 && diff <= threshold && diff === Math.floor(diff)) {
      bandingCount++;
    }
  }

  const bandingRatio = bandingCount / (colorData.length / 4);
  const passed = bandingRatio < 0.1;

  return {
    name: 'No banding artifacts',
    passed,
    expected: '< 10% banding',
    actual: `${(bandingRatio * 100).toFixed(2)}% potential banding`,
    message: passed ? 'No banding detected' : 'Banding artifacts present',
  };
}

// ============================================================================
// Utilities
// ============================================================================

/**
 * Read depth texture from GPU to CPU
 */
async function readDepthTexture(
  device: GPUDevice,
  depthTexture: GPUTexture,
  width: number,
  height: number
): Promise<Float32Array> {
  // Create staging buffer
  const bytesPerRow = Math.ceil((width * 4) / 256) * 256; // Align to 256 bytes
  const bufferSize = bytesPerRow * height;

  const stagingBuffer = device.createBuffer({
    size: bufferSize,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    label: 'depth-readback',
  });

  // Copy texture to buffer
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer(
    { texture: depthTexture },
    { buffer: stagingBuffer, bytesPerRow },
    { width, height, depthOrArrayLayers: 1 }
  );
  device.queue.submit([encoder.finish()]);

  // Read buffer
  await stagingBuffer.mapAsync(GPUMapMode.READ);
  const data = new Float32Array(stagingBuffer.getMappedRange().slice(0));
  stagingBuffer.unmap();
  stagingBuffer.destroy();

  return data;
}

/**
 * Calculate SSIM (Structural Similarity Index) between two images
 * Higher is better, 1.0 = identical
 */
export function calculateSSIM(img1: Uint8ClampedArray, img2: Uint8ClampedArray, width: number): number {
  // Simplified SSIM - just for demonstration
  // Full SSIM requires Gaussian weighting and multiple scales

  let sumX = 0,
    sumY = 0,
    sumXX = 0,
    sumYY = 0,
    sumXY = 0;
  const N = img1.length / 4;

  for (let i = 0; i < img1.length; i += 4) {
    // Use luminance
    const x = 0.2126 * img1[i] + 0.7152 * img1[i + 1] + 0.0722 * img1[i + 2];
    const y = 0.2126 * img2[i] + 0.7152 * img2[i + 1] + 0.0722 * img2[i + 2];

    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumYY += y * y;
    sumXY += x * y;
  }

  const meanX = sumX / N;
  const meanY = sumY / N;
  const varX = sumXX / N - meanX * meanX;
  const varY = sumYY / N - meanY * meanY;
  const covar = sumXY / N - meanX * meanY;

  const C1 = 6.5025; // (0.01 * 255)^2
  const C2 = 58.5225; // (0.03 * 255)^2

  const ssim = ((2 * meanX * meanY + C1) * (2 * covar + C2)) / ((meanX * meanX + meanY * meanY + C1) * (varX + varY + C2));

  return ssim;
}
