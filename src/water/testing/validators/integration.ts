/**
 * Integration validators
 *
 * End-to-end tests that validate the entire water pipeline
 */

import type { CheckResult } from '../../types.js';

// ============================================================================
// End-to-End Pipeline Tests
// ============================================================================

/**
 * Validate full simulation→render pipeline produces reasonable output
 */
export function validateFullPipeline(
  particleCountBefore: number,
  particleCountAfter: number,
  depthCoverage: number,
  frameTime: number,
  targetFPS: number
): CheckResult {
  const checks: string[] = [];
  let passed = true;

  // Check particle count conservation
  if (particleCountBefore !== particleCountAfter) {
    checks.push(`Particle count changed: ${particleCountBefore} → ${particleCountAfter}`);
    passed = false;
  } else {
    checks.push('Particle count conserved ✓');
  }

  // Check depth coverage (particles visible)
  if (depthCoverage < 0.01) {
    checks.push(`Depth coverage too low: ${(depthCoverage * 100).toFixed(2)}%`);
    passed = false;
  } else {
    checks.push(`Depth coverage OK: ${(depthCoverage * 100).toFixed(2)}% ✓`);
  }

  // Check frame time budget
  const targetFrameTime = 1000 / targetFPS;
  if (frameTime > targetFrameTime) {
    checks.push(`Frame time exceeded: ${frameTime.toFixed(2)}ms > ${targetFrameTime.toFixed(2)}ms`);
    passed = false;
  } else {
    checks.push(`Frame time OK: ${frameTime.toFixed(2)}ms ✓`);
  }

  return {
    name: 'Full pipeline validation',
    passed,
    expected: 'All checks pass',
    actual: checks.join(', '),
    message: passed ? 'Pipeline healthy' : 'Pipeline issues detected',
  };
}

/**
 * Validate simulation stability over multiple frames
 */
export function validateSimulationStability(
  energyHistory: number[],
  maxEnergyGrowth: number
): CheckResult {
  if (energyHistory.length < 2) {
    return {
      name: 'Simulation stability',
      passed: true,
      expected: 'Energy bounded',
      actual: 'Insufficient history',
      message: 'Need more frames',
    };
  }

  const initialEnergy = energyHistory[0];
  const currentEnergy = energyHistory[energyHistory.length - 1];
  const energyRatio = currentEnergy / initialEnergy;

  // Energy should not grow unbounded (indicates instability)
  const passed = energyRatio < maxEnergyGrowth;

  return {
    name: 'Simulation stability',
    passed,
    expected: `Energy ratio < ${maxEnergyGrowth}`,
    actual: `Energy ratio = ${energyRatio.toFixed(3)}`,
    message: passed ? 'Stable simulation' : 'Unstable: energy growing',
  };
}

/**
 * Validate visual consistency across frames (no flickering)
 */
export function validateVisualConsistency(frameDiffs: number[], maxDiff: number): CheckResult {
  if (frameDiffs.length === 0) {
    return {
      name: 'Visual consistency',
      passed: true,
      expected: 'No flickering',
      actual: 'No frames to compare',
    };
  }

  const avgDiff = frameDiffs.reduce((a, b) => a + b, 0) / frameDiffs.length;
  const maxObservedDiff = Math.max(...frameDiffs);

  const passed = maxObservedDiff < maxDiff;

  return {
    name: 'Visual consistency',
    passed,
    expected: `Frame diff < ${maxDiff}`,
    actual: `Max diff = ${maxObservedDiff.toFixed(2)}, Avg = ${avgDiff.toFixed(2)}`,
    message: passed ? 'No flickering' : 'Visual instability detected',
  };
}

// ============================================================================
// Performance Regression Tests
// ============================================================================

/**
 * Validate performance hasn't regressed
 */
export function validatePerformance(
  currentMetrics: {
    neighborSearch: number;
    simulation: number;
    rendering: number;
    total: number;
  },
  baselineMetrics: {
    neighborSearch: number;
    simulation: number;
    rendering: number;
    total: number;
  },
  toleranceRatio: number
): CheckResult {
  const checks: string[] = [];
  let passed = true;

  const checkMetric = (name: string, current: number, baseline: number) => {
    const ratio = current / baseline;
    if (ratio > 1 + toleranceRatio) {
      checks.push(`${name}: ${current.toFixed(2)}ms vs ${baseline.toFixed(2)}ms (${((ratio - 1) * 100).toFixed(1)}% slower)`);
      passed = false;
    } else {
      checks.push(`${name}: OK`);
    }
  };

  checkMetric('Neighbor search', currentMetrics.neighborSearch, baselineMetrics.neighborSearch);
  checkMetric('Simulation', currentMetrics.simulation, baselineMetrics.simulation);
  checkMetric('Rendering', currentMetrics.rendering, baselineMetrics.rendering);
  checkMetric('Total', currentMetrics.total, baselineMetrics.total);

  return {
    name: 'Performance regression',
    passed,
    expected: `Within ${(toleranceRatio * 100).toFixed(0)}% of baseline`,
    actual: checks.join(', '),
    message: passed ? 'No regression' : 'Performance regression detected',
  };
}

/**
 * Validate memory usage is within bounds
 */
export function validateMemoryUsage(
  currentMemory: number,
  maxMemory: number,
  particleCount: number
): CheckResult {
  const memoryPerParticle = currentMemory / particleCount;
  const passed = currentMemory <= maxMemory;

  return {
    name: 'Memory usage',
    passed,
    expected: `<= ${(maxMemory / 1024 / 1024).toFixed(1)} MB`,
    actual: `${(currentMemory / 1024 / 1024).toFixed(1)} MB (${memoryPerParticle.toFixed(0)} bytes/particle)`,
    message: passed ? 'Within budget' : 'Memory exceeded',
  };
}

// ============================================================================
// Smoke Tests
// ============================================================================

/**
 * Basic smoke test: does the pipeline run without crashing?
 */
export async function runSmokeTest(
  runPipeline: () => Promise<void>,
  iterations: number
): Promise<CheckResult> {
  let crashes = 0;
  const errors: string[] = [];

  for (let i = 0; i < iterations; i++) {
    try {
      await runPipeline();
    } catch (err) {
      crashes++;
      errors.push(`Iteration ${i}: ${(err as Error).message}`);
    }
  }

  const passed = crashes === 0;

  return {
    name: 'Smoke test',
    passed,
    expected: `${iterations} successful iterations`,
    actual: `${iterations - crashes} succeeded, ${crashes} crashed`,
    message: passed ? 'All iterations passed' : errors.join('; '),
  };
}

/**
 * Validate pipeline handles edge cases gracefully
 */
export interface EdgeCaseTest {
  name: string;
  setup: () => Promise<void>;
  expectedBehavior: string;
}

export async function validateEdgeCases(
  tests: EdgeCaseTest[]
): Promise<CheckResult[]> {
  const results: CheckResult[] = [];

  for (const test of tests) {
    try {
      await test.setup();
      results.push({
        name: `Edge case: ${test.name}`,
        passed: true,
        expected: test.expectedBehavior,
        actual: 'Handled correctly',
      });
    } catch (err) {
      results.push({
        name: `Edge case: ${test.name}`,
        passed: false,
        expected: test.expectedBehavior,
        actual: `Error: ${(err as Error).message}`,
      });
    }
  }

  return results;
}

// ============================================================================
// Determinism Tests
// ============================================================================

/**
 * Validate simulation is deterministic (same input → same output)
 */
export function validateDeterminism(
  run1Results: Float32Array,
  run2Results: Float32Array,
  tolerance = 1e-6
): CheckResult {
  if (run1Results.length !== run2Results.length) {
    return {
      name: 'Determinism',
      passed: false,
      expected: 'Same length arrays',
      actual: `Length mismatch: ${run1Results.length} vs ${run2Results.length}`,
    };
  }

  let maxDiff = 0;
  let diffCount = 0;

  for (let i = 0; i < run1Results.length; i++) {
    const diff = Math.abs(run1Results[i] - run2Results[i]);
    if (diff > tolerance) {
      diffCount++;
      maxDiff = Math.max(maxDiff, diff);
    }
  }

  const passed = diffCount === 0;

  return {
    name: 'Determinism',
    passed,
    expected: 'Identical results',
    actual: `${diffCount} differences, max diff = ${maxDiff.toExponential(3)}`,
    message: passed ? 'Deterministic' : 'Non-deterministic behavior',
  };
}

// ============================================================================
// Convergence Tests
// ============================================================================

/**
 * Validate simulation converges to steady state
 */
export function validateConvergence(
  stateHistory: Float32Array[],
  convergenceThreshold: number
): CheckResult {
  if (stateHistory.length < 10) {
    return {
      name: 'Convergence',
      passed: true,
      expected: 'Converges to steady state',
      actual: 'Insufficient history',
      message: 'Need more frames',
    };
  }

  // Check if state is no longer changing significantly
  const recent = stateHistory.slice(-10);
  let maxChange = 0;

  for (let i = 1; i < recent.length; i++) {
    const prev = recent[i - 1];
    const curr = recent[i];

    for (let j = 0; j < prev.length; j++) {
      const change = Math.abs(curr[j] - prev[j]);
      maxChange = Math.max(maxChange, change);
    }
  }

  const passed = maxChange < convergenceThreshold;

  return {
    name: 'Convergence',
    passed,
    expected: `Max change < ${convergenceThreshold}`,
    actual: `Max change = ${maxChange.toExponential(3)}`,
    message: passed ? 'Converged' : 'Still evolving',
  };
}

// ============================================================================
// Physical Plausibility
// ============================================================================

/**
 * Validate results are physically plausible
 */
export function validatePhysicalPlausibility(
  velocities: Float32Array,
  densities: Float32Array,
  config: {
    maxVelocity: number;
    minDensity: number;
    maxDensity: number;
  }
): CheckResult {
  const checks: string[] = [];
  let passed = true;

  // Check velocity bounds
  let maxVel = 0;
  for (let i = 0; i < velocities.length; i += 3) {
    const v = Math.sqrt(
      velocities[i] * velocities[i] +
      velocities[i + 1] * velocities[i + 1] +
      velocities[i + 2] * velocities[i + 2]
    );
    maxVel = Math.max(maxVel, v);
  }

  if (maxVel > config.maxVelocity) {
    checks.push(`Max velocity ${maxVel.toFixed(2)} > ${config.maxVelocity}`);
    passed = false;
  } else {
    checks.push('Velocities OK');
  }

  // Check density bounds
  let minDens = Infinity;
  let maxDens = -Infinity;
  for (let i = 0; i < densities.length; i++) {
    minDens = Math.min(minDens, densities[i]);
    maxDens = Math.max(maxDens, densities[i]);
  }

  if (minDens < config.minDensity || maxDens > config.maxDensity) {
    checks.push(`Density range [${minDens.toFixed(2)}, ${maxDens.toFixed(2)}] outside [${config.minDensity}, ${config.maxDensity}]`);
    passed = false;
  } else {
    checks.push('Densities OK');
  }

  return {
    name: 'Physical plausibility',
    passed,
    expected: 'All physical quantities within bounds',
    actual: checks.join(', '),
    message: passed ? 'Physically plausible' : 'Unphysical values detected',
  };
}

// ============================================================================
// Statistical Tests
// ============================================================================

/**
 * Validate particle distribution is uniform (for initialization test)
 */
export function validateUniformDistribution(
  positions: Float32Array,
  bounds: { min: [number, number, number]; max: [number, number, number] },
  bins: number
): CheckResult {
  const histX = new Array(bins).fill(0);
  const histY = new Array(bins).fill(0);
  const histZ = new Array(bins).fill(0);

  const rangeX = bounds.max[0] - bounds.min[0];
  const rangeY = bounds.max[1] - bounds.min[1];
  const rangeZ = bounds.max[2] - bounds.min[2];

  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];

    const binX = Math.floor(((x - bounds.min[0]) / rangeX) * bins);
    const binY = Math.floor(((y - bounds.min[1]) / rangeY) * bins);
    const binZ = Math.floor(((z - bounds.min[2]) / rangeZ) * bins);

    if (binX >= 0 && binX < bins) histX[binX]++;
    if (binY >= 0 && binY < bins) histY[binY]++;
    if (binZ >= 0 && binZ < bins) histZ[binZ]++;
  }

  const expectedCount = positions.length / 3 / bins;

  // Calculate chi-square statistic
  const chiSquare = (hist: number[]) => {
    return hist.reduce((sum, count) => {
      const diff = count - expectedCount;
      return sum + (diff * diff) / expectedCount;
    }, 0);
  };

  const chiX = chiSquare(histX);
  const chiY = chiSquare(histY);
  const chiZ = chiSquare(histZ);

  // Chi-square critical value for bins-1 degrees of freedom, p=0.05
  // Approximate: critical ≈ bins * 1.5 for reasonable bins
  const critical = bins * 1.5;

  const passed = chiX < critical && chiY < critical && chiZ < critical;

  return {
    name: 'Uniform distribution',
    passed,
    expected: `Chi-square < ${critical.toFixed(1)}`,
    actual: `χ²: X=${chiX.toFixed(2)}, Y=${chiY.toFixed(2)}, Z=${chiZ.toFixed(2)}`,
    message: passed ? 'Distribution is uniform' : 'Distribution is non-uniform',
  };
}
