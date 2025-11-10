/**
 * Simulation layer validators
 *
 * Validates physics correctness for MLS-MPM and SPH algorithms
 */

import type { CheckResult, ParticleBuffer, GridBuffer } from '../../types.js';

// ============================================================================
// Conservation Laws
// ============================================================================

/**
 * Validate mass conservation in MLS-MPM P2G transfer
 *
 * Total mass should remain constant before and after transfer
 */
export async function validateMassConservation(
  device: GPUDevice,
  particlesBefore: Float32Array,
  particlesAfter: Float32Array,
  massStride: number = 1
): Promise<CheckResult> {
  let massBefore = 0;
  let massAfter = 0;

  for (let i = 0; i < particlesBefore.length; i += massStride) {
    massBefore += particlesBefore[i];
  }

  for (let i = 0; i < particlesAfter.length; i += massStride) {
    massAfter += particlesAfter[i];
  }

  const relativeDiff = Math.abs(massAfter - massBefore) / massBefore;
  const tolerance = 1e-5; // 0.001% error tolerance

  return {
    name: 'Mass conservation',
    passed: relativeDiff < tolerance,
    expected: massBefore,
    actual: massAfter,
    tolerance,
    message: `Relative difference: ${(relativeDiff * 100).toFixed(6)}%`,
  };
}

/**
 * Validate momentum conservation (in absence of external forces)
 */
export async function validateMomentumConservation(
  momentumBefore: Float32Array,
  momentumAfter: Float32Array
): Promise<CheckResult> {
  let pxBefore = 0,
    pyBefore = 0,
    pzBefore = 0;
  let pxAfter = 0,
    pyAfter = 0,
    pzAfter = 0;

  for (let i = 0; i < momentumBefore.length; i += 3) {
    pxBefore += momentumBefore[i];
    pyBefore += momentumBefore[i + 1];
    pzBefore += momentumBefore[i + 2];
  }

  for (let i = 0; i < momentumAfter.length; i += 3) {
    pxAfter += momentumAfter[i];
    pyAfter += momentumAfter[i + 1];
    pzAfter += momentumAfter[i + 2];
  }

  const diffX = Math.abs(pxAfter - pxBefore);
  const diffY = Math.abs(pyAfter - pyBefore);
  const diffZ = Math.abs(pzAfter - pzBefore);
  const totalDiff = Math.sqrt(diffX * diffX + diffY * diffY + diffZ * diffZ);

  const tolerance = 1e-4;

  return {
    name: 'Momentum conservation',
    passed: totalDiff < tolerance,
    expected: [pxBefore, pyBefore, pzBefore],
    actual: [pxAfter, pyAfter, pzAfter],
    tolerance,
    message: `Total momentum difference: ${totalDiff.toExponential(3)}`,
  };
}

// ============================================================================
// Numerical Stability
// ============================================================================

/**
 * Check for NaN or Inf values in particle data
 */
export function validateNumericalStability(data: Float32Array, fieldName: string): CheckResult {
  let nanCount = 0;
  let infCount = 0;

  for (let i = 0; i < data.length; i++) {
    if (isNaN(data[i])) nanCount++;
    if (!isFinite(data[i])) infCount++;
  }

  return {
    name: `${fieldName} numerical stability`,
    passed: nanCount === 0 && infCount === 0,
    expected: { nan: 0, inf: 0 },
    actual: { nan: nanCount, inf: infCount },
    message: nanCount > 0 || infCount > 0 ? `Found ${nanCount} NaN, ${infCount} Inf` : 'All values finite',
  };
}

/**
 * Validate particle positions are within bounds
 */
export function validatePositionBounds(
  positions: Float32Array,
  bounds: { min: [number, number, number]; max: [number, number, number] }
): CheckResult {
  let outOfBoundsCount = 0;
  const violations: number[] = [];

  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];

    if (
      x < bounds.min[0] ||
      x > bounds.max[0] ||
      y < bounds.min[1] ||
      y > bounds.max[1] ||
      z < bounds.min[2] ||
      z > bounds.max[2]
    ) {
      outOfBoundsCount++;
      if (violations.length < 10) {
        // Store first 10 violations
        violations.push(i / 3);
      }
    }
  }

  return {
    name: 'Position bounds',
    passed: outOfBoundsCount === 0,
    expected: 'All particles within bounds',
    actual: `${outOfBoundsCount} particles out of bounds`,
    message:
      violations.length > 0 ? `First violations at particles: ${violations.join(', ')}` : 'All particles in bounds',
  };
}

/**
 * Validate velocity magnitude is reasonable
 */
export function validateVelocityMagnitude(velocities: Float32Array, maxExpected: number): CheckResult {
  let maxMagnitude = 0;
  let maxIndex = -1;

  for (let i = 0; i < velocities.length; i += 3) {
    const vx = velocities[i];
    const vy = velocities[i + 1];
    const vz = velocities[i + 2];
    const magnitude = Math.sqrt(vx * vx + vy * vy + vz * vz);

    if (magnitude > maxMagnitude) {
      maxMagnitude = magnitude;
      maxIndex = i / 3;
    }
  }

  return {
    name: 'Velocity magnitude',
    passed: maxMagnitude <= maxExpected,
    expected: `<= ${maxExpected}`,
    actual: maxMagnitude.toFixed(3),
    message: maxMagnitude > maxExpected ? `Max at particle ${maxIndex}` : 'Within expected range',
  };
}

// ============================================================================
// MLS-MPM Specific
// ============================================================================

/**
 * Validate deformation gradient det(F) > 0
 * (no inverted elements)
 */
export function validateDeformationGradient(defGrad: Float32Array): CheckResult {
  let negativeDetCount = 0;
  const violations: number[] = [];

  for (let i = 0; i < defGrad.length; i += 9) {
    // Extract 3x3 matrix
    const F = [
      [defGrad[i], defGrad[i + 1], defGrad[i + 2]],
      [defGrad[i + 3], defGrad[i + 4], defGrad[i + 5]],
      [defGrad[i + 6], defGrad[i + 7], defGrad[i + 8]],
    ];

    // Compute determinant
    const det =
      F[0][0] * (F[1][1] * F[2][2] - F[1][2] * F[2][1]) -
      F[0][1] * (F[1][0] * F[2][2] - F[1][2] * F[2][0]) +
      F[0][2] * (F[1][0] * F[2][1] - F[1][1] * F[2][0]);

    if (det <= 0) {
      negativeDetCount++;
      if (violations.length < 10) {
        violations.push(i / 9);
      }
    }
  }

  return {
    name: 'Deformation gradient validity',
    passed: negativeDetCount === 0,
    expected: 'det(F) > 0 for all particles',
    actual: `${negativeDetCount} particles with det(F) <= 0`,
    message: violations.length > 0 ? `Violations at particles: ${violations.join(', ')}` : 'All gradients valid',
  };
}

/**
 * Validate grid cell occupancy is reasonable
 */
export function validateGridOccupancy(
  gridMass: Float32Array,
  particleCount: number,
  gridResolution: [number, number, number]
): CheckResult {
  let occupiedCells = 0;
  const totalCells = gridResolution[0] * gridResolution[1] * gridResolution[2];

  for (let i = 0; i < gridMass.length; i++) {
    if (gridMass[i] > 1e-10) {
      occupiedCells++;
    }
  }

  const occupancyRatio = occupiedCells / totalCells;

  // Expected: ~1-10 cells per particle (due to kernel support)
  const expectedOccupied = particleCount * 5; // rough estimate
  const lowerBound = particleCount;
  const upperBound = particleCount * 27; // worst case: all in separate cells with full support

  const passed = occupiedCells >= lowerBound && occupiedCells <= upperBound;

  return {
    name: 'Grid occupancy',
    passed,
    expected: `${lowerBound} - ${upperBound} cells`,
    actual: `${occupiedCells} cells (${(occupancyRatio * 100).toFixed(2)}%)`,
    message: passed ? 'Occupancy within expected range' : 'Unusual occupancy pattern',
  };
}

// ============================================================================
// SPH Specific
// ============================================================================

/**
 * Validate SPH density field smoothness
 */
export function validateDensitySmoothness(density: Float32Array, restDensity: number): CheckResult {
  let minDensity = Infinity;
  let maxDensity = -Infinity;
  let sumDensity = 0;

  for (let i = 0; i < density.length; i++) {
    const rho = density[i];
    minDensity = Math.min(minDensity, rho);
    maxDensity = Math.max(maxDensity, rho);
    sumDensity += rho;
  }

  const avgDensity = sumDensity / density.length;
  const densityRange = maxDensity - minDensity;
  const relativeRange = densityRange / restDensity;

  // Expect density to be within 50% of rest density
  const passed = relativeRange < 0.5;

  return {
    name: 'Density smoothness',
    passed,
    expected: `Range < ${(restDensity * 0.5).toFixed(2)}`,
    actual: `Range = ${densityRange.toFixed(2)} (${(relativeRange * 100).toFixed(1)}%)`,
    message: `Min: ${minDensity.toFixed(2)}, Max: ${maxDensity.toFixed(2)}, Avg: ${avgDensity.toFixed(2)}`,
  };
}

/**
 * Validate pressure values are reasonable
 */
export function validatePressure(pressure: Float32Array, allowNegative = false): CheckResult {
  let minPressure = Infinity;
  let maxPressure = -Infinity;
  let negativeCount = 0;

  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    minPressure = Math.min(minPressure, p);
    maxPressure = Math.max(maxPressure, p);
    if (p < 0) negativeCount++;
  }

  const passed = allowNegative ? true : negativeCount === 0;

  return {
    name: 'Pressure values',
    passed,
    expected: allowNegative ? 'Any value' : 'p >= 0',
    actual: `${negativeCount} negative pressures`,
    message: `Min: ${minPressure.toFixed(2)}, Max: ${maxPressure.toFixed(2)}`,
  };
}

/**
 * Validate neighbor count distribution
 */
export function validateNeighborCounts(neighborCounts: Uint32Array, expectedAvg: number): CheckResult {
  let minCount = Infinity;
  let maxCount = -Infinity;
  let sumCount = 0;
  let zeroCount = 0;

  for (let i = 0; i < neighborCounts.length; i++) {
    const count = neighborCounts[i];
    minCount = Math.min(minCount, count);
    maxCount = Math.max(maxCount, count);
    sumCount += count;
    if (count === 0) zeroCount++;
  }

  const avgCount = sumCount / neighborCounts.length;
  const deviation = Math.abs(avgCount - expectedAvg) / expectedAvg;

  const passed = deviation < 0.5 && zeroCount === 0;

  return {
    name: 'Neighbor count distribution',
    passed,
    expected: `Avg ~${expectedAvg}, no isolated particles`,
    actual: `Avg = ${avgCount.toFixed(1)}, ${zeroCount} isolated`,
    message: `Min: ${minCount}, Max: ${maxCount}`,
  };
}

/**
 * Validate incompressibility (low density variance)
 */
export function validateIncompressibility(density: Float32Array, restDensity: number): CheckResult {
  let sumSquaredError = 0;

  for (let i = 0; i < density.length; i++) {
    const error = density[i] - restDensity;
    sumSquaredError += error * error;
  }

  const rmse = Math.sqrt(sumSquaredError / density.length);
  const relativeError = rmse / restDensity;

  // Good incompressibility: RMSE < 1% of rest density
  const passed = relativeError < 0.01;

  return {
    name: 'Incompressibility',
    passed,
    expected: `RMSE < ${(restDensity * 0.01).toFixed(4)}`,
    actual: `RMSE = ${rmse.toFixed(4)} (${(relativeError * 100).toFixed(3)}%)`,
    message: passed ? 'Good incompressibility' : 'Compressibility too high',
  };
}

// ============================================================================
// Particle Count
// ============================================================================

/**
 * Validate particle count remains constant
 */
export function validateParticleCount(
  countBefore: number,
  countAfter: number,
  allowCreation = false,
  allowDestruction = false
): CheckResult {
  const passed =
    countBefore === countAfter ||
    (allowCreation && countAfter >= countBefore) ||
    (allowDestruction && countAfter <= countBefore);

  return {
    name: 'Particle count conservation',
    passed,
    expected: countBefore,
    actual: countAfter,
    message:
      countBefore === countAfter ? 'Count preserved' : `${countAfter > countBefore ? 'Increased' : 'Decreased'} by ${Math.abs(countAfter - countBefore)}`,
  };
}
