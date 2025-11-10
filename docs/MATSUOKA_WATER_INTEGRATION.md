# Matsuoka601's Water Algorithms Integration Guide

## Overview

This document explains how to integrate matsuoka601's water simulation algorithms into the Tesselarity WebGPU engine and provides a comprehensive runtime testing system for every layer of the water pipeline.

## Matsuoka601's Algorithms

Based on the [WebGPU-Ocean](https://github.com/matsuoka-601/WebGPU-Ocean) repository, matsuoka601 implements three key technologies:

### 1. **Moving Least Squares Material Point Method (MLS-MPM)**
- **Reference**: Hu et al.'s MLS-MPM algorithm
- **Performance**: ~100,000 particles on integrated graphics, ~300,000 on decent GPUs
- **Use Case**: High-performance real-time fluid simulation
- **Key Features**:
  - Particle-to-Grid (P2G) transfer using `atomicAdd`
  - Grid-to-Particle (G2P) transfer
  - Momentum conservation
  - Support for multiple material types (fluid, elastic, snow)

### 2. **Smoothed Particle Hydrodynamics (SPH)**
- **Reference**: Müller et al.'s "Particle-Based Fluid Simulation for Interactive Applications"
- **Use Case**: Classical fluid simulation with pressure forces
- **Key Features**:
  - Density calculation
  - Pressure force computation
  - Viscosity forces
  - Surface tension (optional)
  - Fast neighborhood search on GPU

### 3. **Screen-Space Fluid Rendering**
- **Reference**: GDC 2010 presentation
- **Use Case**: Real-time photorealistic fluid rendering
- **Pipeline**:
  1. Render particles as spheres to depth buffer
  2. Smooth depth using bilateral filter
  3. Reconstruct surface normals from depth
  4. Apply lighting and refraction

## Integration Architecture

### High-Level Structure

```
┌─────────────────────────────────────────────────────────────┐
│                      WaterManager                            │
│  - State machine (init → simulate → render → ready)         │
│  - Algorithm selection (MLS-MPM, SPH)                        │
│  - Lifecycle management                                      │
│  - Runtime testing hooks                                     │
└─────────────────────────────────────────────────────────────┘
                            ↓
         ┌──────────────────┴──────────────────┐
         ↓                                      ↓
┌────────────────────┐               ┌────────────────────┐
│  Simulation Layer  │               │   Rendering Layer  │
│  - MLS-MPM kernel  │               │  - Particle spray  │
│  - SPH kernel      │               │  - Depth smooth    │
│  - Neighbor search │               │  - Normal recon    │
│  - Integration     │               │  - Lighting        │
└────────────────────┘               └────────────────────┘
         ↓                                      ↓
┌────────────────────────────────────────────────────────────┐
│                    Runtime Testing System                   │
│  - Layer validators (simulation, render, integration)      │
│  - Performance profilers (GPU timings, memory)             │
│  - Correctness checks (physics, particle counts)           │
│  - Visual regression (frame comparison)                    │
└────────────────────────────────────────────────────────────┘
```

### Directory Structure

```
src/
├── water/
│   ├── WaterManager.ts          # Main lifecycle manager
│   ├── types.ts                 # Water-specific types
│   ├── simulation/
│   │   ├── mls-mpm.ts          # MLS-MPM implementation
│   │   ├── sph.ts              # SPH implementation
│   │   ├── neighbor-search.ts  # Fast GPU neighbor search
│   │   └── integration.ts      # Time integration
│   ├── rendering/
│   │   ├── particle-spray.ts   # Particle → depth buffer
│   │   ├── depth-smooth.ts     # Bilateral filter
│   │   ├── normal-recon.ts     # Normal reconstruction
│   │   └── lighting.ts         # PBR lighting
│   ├── testing/
│   │   ├── WaterTestHarness.ts # Main testing system
│   │   ├── validators/
│   │   │   ├── simulation.ts   # Physics validation
│   │   │   ├── rendering.ts    # Visual validation
│   │   │   └── integration.ts  # End-to-end tests
│   │   ├── profilers/
│   │   │   ├── gpu-timing.ts   # Timestamp queries
│   │   │   └── memory.ts       # Buffer/texture tracking
│   │   └── fixtures/
│   │       └── test-scenarios.ts # Predefined test cases
│   └── index.ts
```

## Water Pipeline Layers

### Layer 1: Initialization
**Purpose**: Set up GPU resources, shaders, and initial particle state

**Testing Points**:
- Buffer allocation validation
- Shader compilation success
- Initial particle distribution (uniform, jittered, etc.)
- Bind group layout correctness

### Layer 2: Neighbor Search
**Purpose**: Find particles within interaction radius for SPH/MLS-MPM

**Algorithm** (from matsuoka601):
```
1. Assign particles to spatial hash grid cells
2. Sort particles by cell ID (radix sort on GPU)
3. Build cell start/end indices
4. Query neighbors in 27 adjacent cells (3D) or 9 cells (2D)
```

**Testing Points**:
- Hash function collision rate
- Sort correctness (verify monotonic cell IDs)
- Neighbor count validation (should match brute force)
- Performance (should be O(n) vs O(n²))

### Layer 3: MLS-MPM Simulation
**Purpose**: Particle → Grid → Particle transfer for fluid dynamics

**Steps**:
1. **P2G Transfer** (Particle to Grid):
   - Splat particle mass/momentum to grid using atomicAdd
   - Apply quadratic B-spline weights (smooth kernel)
2. **Grid Update**:
   - Compute velocities (momentum / mass)
   - Apply external forces (gravity)
   - Enforce boundary conditions
3. **G2P Transfer** (Grid to Particle):
   - Interpolate velocities back to particles
   - Update positions
   - Compute deformation gradient

**Testing Points**:
- Mass conservation (Σ mass_before == Σ mass_after)
- Momentum conservation (in absence of external forces)
- Particle position bounds (no NaN/Inf)
- Grid velocity magnitude (reasonable range)
- Deformation gradient det(F) > 0 (no inverted elements)

### Layer 4: SPH Simulation
**Purpose**: Classical pressure-based fluid simulation

**Steps**:
1. **Density Calculation**:
   - For each particle, sum contributions from neighbors
   - Use Poly6 kernel: W(r, h) = (315/(64πh⁹)) * (h² - r²)³
2. **Pressure Calculation**:
   - Equation of state: p = k * (ρ - ρ₀)
   - k = stiffness parameter, ρ₀ = rest density
3. **Force Accumulation**:
   - Pressure force (Spiky gradient kernel)
   - Viscosity force (Laplacian kernel)
4. **Integration**:
   - Semi-implicit Euler or Leapfrog
   - Update velocities and positions

**Testing Points**:
- Density field smoothness (no spikes)
- Pressure non-negativity (or allow small negatives)
- Velocity damping over time (without external forces)
- Incompressibility (density variance < threshold)
- Particle count conservation

### Layer 5: Rendering - Particle Spray
**Purpose**: Render particles as oriented spheres to depth buffer

**Implementation**:
- Instance each particle as billboard quad
- Vertex shader: expand to screen-space ellipse
- Fragment shader: ray-sphere intersection for depth

**Testing Points**:
- All particles within viewport rendered
- Depth buffer monotonicity (front-to-back)
- No z-fighting artifacts

### Layer 6: Rendering - Depth Smoothing
**Purpose**: Bilateral filter to create smooth fluid surface

**Algorithm**:
- Gaussian blur weighted by depth similarity
- Kernel size: 9×9 or 13×13 pixels
- Preserve depth discontinuities (avoid bleeding)

**Testing Points**:
- Surface continuity (no gaps)
- Depth range preservation (min/max unchanged)
- Edge preservation (sharp boundaries maintained)

### Layer 7: Rendering - Normal Reconstruction
**Purpose**: Compute surface normals from smoothed depth

**Method**:
```
∂z/∂x = (depth[x+1] - depth[x-1]) / 2
∂z/∂y = (depth[y+1] - depth[y-1]) / 2
normal = normalize((-∂z/∂x, -∂z/∂y, 1))
```

**Testing Points**:
- Normal magnitude == 1 (normalization correct)
- Normal orientation (pointing away from surface)
- No NaN normals at depth discontinuities

### Layer 8: Rendering - Lighting & Composite
**Purpose**: Apply PBR shading and composite with environment

**Components**:
- Fresnel reflection (Schlick approximation)
- Environment map sampling (from existing PMREM)
- Refraction (Snell's law, IOR ≈ 1.33 for water)
- Subsurface scattering (optional)

**Testing Points**:
- Energy conservation (reflected + transmitted ≈ 1)
- View-dependent highlights
- Environment integration (no seams)

## Runtime Testing System

### Philosophy
- **Test every layer independently** before integration
- **Continuous validation** during runtime (not just unit tests)
- **Performance budgets** (flag if frame time > threshold)
- **Visual regression** (compare screenshots against golden images)

### Test Harness API

```typescript
interface WaterTestHarness {
  // Layer testing
  testNeighborSearch(particles: ParticleBuffer): TestResult;
  testMLSMPM_P2G(particles: ParticleBuffer, grid: GridBuffer): TestResult;
  testMLSMPM_G2P(particles: ParticleBuffer, grid: GridBuffer): TestResult;
  testSPH_Density(particles: ParticleBuffer): TestResult;
  testSPH_Pressure(particles: ParticleBuffer): TestResult;
  testRenderDepth(particles: ParticleBuffer): TestResult;
  testDepthSmooth(depthTexture: GPUTexture): TestResult;
  testNormalRecon(depthTexture: GPUTexture): TestResult;

  // Integration tests
  testFullPipeline(config: WaterConfig): TestResult;

  // Performance profiling
  profileLayer(layerName: string): PerformanceReport;

  // Visual regression
  captureFrame(): ImageData;
  compareFrames(a: ImageData, b: ImageData): DiffResult;
}

interface TestResult {
  passed: boolean;
  duration: number;  // milliseconds
  checks: CheckResult[];
  errors: string[];
  warnings: string[];
}

interface CheckResult {
  name: string;
  passed: boolean;
  expected: any;
  actual: any;
  tolerance?: number;
}

interface PerformanceReport {
  gpuTime: number;  // from timestamp queries
  cpuTime: number;
  memoryUsed: number;
  particleCount: number;
  throughput: number;  // particles/ms
}
```

### Example Test: Mass Conservation

```typescript
async testMLSMPM_MassConservation(): Promise<TestResult> {
  const checks: CheckResult[] = [];

  // Read particle masses before simulation
  const massBefore = await this.readParticleMasses();
  const totalMassBefore = massBefore.reduce((a, b) => a + b, 0);

  // Run one simulation step
  await this.runMLSMPMStep();

  // Read particle masses after simulation
  const massAfter = await this.readParticleMasses();
  const totalMassAfter = massAfter.reduce((a, b) => a + b, 0);

  // Check conservation
  const massDiff = Math.abs(totalMassAfter - totalMassBefore);
  const tolerance = totalMassBefore * 1e-5;  // 0.001% error allowed

  checks.push({
    name: 'Mass conservation',
    passed: massDiff < tolerance,
    expected: totalMassBefore,
    actual: totalMassAfter,
    tolerance
  });

  return {
    passed: checks.every(c => c.passed),
    duration: performance.now() - startTime,
    checks,
    errors: [],
    warnings: massDiff > tolerance * 0.5 ? ['Mass drift detected'] : []
  };
}
```

### Integration with Engine

The testing system integrates with the existing engine diagnostics:

```typescript
// In engine.ts, add water testing
const waterTestHarness = new WaterTestHarness(device, waterManager);

if (config.debug) {
  // Run layer tests on init
  const results = await waterTestHarness.testAllLayers();

  // Add to debug snapshot
  debugSnapshot.waterTests = results;

  // Profile on every frame (or every N frames)
  if (frameCount % 60 === 0) {
    const perf = waterTestHarness.profileLayer('simulation');
    if (perf.gpuTime > BUDGET_MS) {
      console.warn(`[water] Simulation exceeded budget: ${perf.gpuTime}ms`);
    }
  }
}
```

## Performance Targets

Based on matsuoka601's benchmarks:

| Hardware | Particles | Target FPS |
|----------|-----------|------------|
| Integrated GPU (Intel Iris) | 100,000 | 60 |
| Mid-range GPU (GTX 1660) | 300,000 | 60 |
| High-end GPU (RTX 3080) | 1,000,000 | 60 |

**Frame Budget** (at 60 FPS = 16.67ms/frame):
- Neighbor search: 2ms
- MLS-MPM or SPH: 5ms
- Rendering (all layers): 5ms
- Other (engine overhead): 4.67ms

## Next Steps

1. ✅ Architecture design
2. Implement core water types and manager
3. Implement neighbor search with tests
4. Implement MLS-MPM with layer tests
5. Implement SPH with layer tests
6. Implement rendering pipeline with tests
7. Integration testing and visual regression
8. Performance profiling and optimization
9. Documentation and examples

## References

- [WebGPU-Ocean](https://github.com/matsuoka-601/WebGPU-Ocean)
- [WaterBall](https://github.com/matsuoka-601/WaterBall)
- Hu et al., "A Moving Least Squares Material Point Method"
- Müller et al., "Particle-Based Fluid Simulation for Interactive Applications"
- GDC 2010, "Screen Space Fluid Rendering"
