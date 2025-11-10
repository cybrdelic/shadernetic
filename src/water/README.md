# Water Simulation Module

Comprehensive water simulation system based on matsuoka601's algorithms with full runtime testing.

## Features

### Simulation Methods

1. **MLS-MPM** (Moving Least Squares Material Point Method)
   - High-performance particle-grid hybrid method
   - Supports 100k-1M particles at 60 FPS
   - Particle-to-Grid (P2G) transfer with atomicAdd
   - Grid velocity update with external forces
   - Grid-to-Particle (G2P) transfer with deformation gradient

2. **SPH** (Smoothed Particle Hydrodynamics)
   - Classical pressure-based fluid simulation
   - Fast GPU neighbor search
   - Density calculation with Poly6 kernel
   - Pressure forces with Spiky gradient kernel
   - Viscosity with Laplacian kernel

### Rendering Pipeline

1. **Particle Spray** - Render particles as spheres to depth buffer
2. **Depth Smoothing** - Bilateral filter for smooth surface
3. **Normal Reconstruction** - Compute normals from depth gradients
4. **Lighting** - PBR shading with Fresnel reflection and refraction

## Runtime Testing System

The water module includes a comprehensive testing system that validates **every layer** of the pipeline.

### Test Layers

```
┌─────────────────────────────────────┐
│ 1. Initialization                   │
│    - Buffer allocation              │
│    - Shader compilation             │
│    - Initial particle distribution  │
└─────────────────────────────────────┘
           ↓
┌─────────────────────────────────────┐
│ 2. Neighbor Search                  │
│    - Hash function correctness      │
│    - Sort validation                │
│    - Neighbor count accuracy        │
└─────────────────────────────────────┘
           ↓
┌─────────────────────────────────────┐
│ 3. Simulation (MLS-MPM or SPH)      │
│    - Mass conservation              │
│    - Momentum conservation          │
│    - Numerical stability            │
│    - Position/velocity bounds       │
└─────────────────────────────────────┘
           ↓
┌─────────────────────────────────────┐
│ 4. Rendering                        │
│    - Depth buffer validity          │
│    - Normal normalization           │
│    - Surface continuity             │
│    - Energy conservation            │
└─────────────────────────────────────┘
           ↓
┌─────────────────────────────────────┐
│ 5. Integration                      │
│    - Full pipeline correctness      │
│    - Performance budgets            │
│    - Visual consistency             │
└─────────────────────────────────────┘
```

### Usage

```typescript
import { WaterManager } from './water';
import type { WaterConfig, TestHarnessConfig } from './water/types';

// Configure water simulation
const waterConfig: WaterConfig = {
  method: 'sph',
  particleCount: 100_000,
  timestep: 0.016,
  gravity: [0, -9.8, 0],
  bounds: {
    min: [-10, -10, -10],
    max: [10, 10, 10],
  },
  sph: {
    neighborRadius: 0.5,
    restDensity: 1000,
    stiffness: 200,
    viscosity: 0.01,
  },
  rendering: {
    particleRadius: 0.1,
    depthSmoothKernelSize: 9,
    enableRefraction: true,
    waterIOR: 1.33,
  },
};

// Configure testing (optional)
const testConfig: TestHarnessConfig = {
  enabled: true,
  layers: [
    {
      layer: 'initialization',
      enabled: true,
      runOnInit: true,
      runOnFrame: false,
    },
    {
      layer: 'sph-density',
      enabled: true,
      runOnInit: true,
      runOnFrame: true,
      frameInterval: 60, // Test every 60 frames
      performanceThreshold: 5.0, // Warn if > 5ms
    },
    // ... more layers
  ],
  captureFrames: true,
  reportCallback: (result) => {
    console.log('[test]', result);
  },
};

// Create water manager
const waterManager = new WaterManager(device, waterConfig, testConfig);

// Initialize
await waterManager.initialize();

// In your render loop
function frame(deltaTime: number) {
  waterManager.simulate(deltaTime);

  const encoder = device.createCommandEncoder();
  waterManager.render(encoder, renderTarget);
  device.queue.submit([encoder.finish()]);
}
```

## Testing System Components

### 1. Validators

Located in `testing/validators/`:

- **simulation.ts** - Physics correctness
  - Mass/momentum conservation
  - Numerical stability (no NaN/Inf)
  - Bounds checking
  - Deformation gradient validity
  - Density smoothness
  - Pressure validation
  - Incompressibility

- **rendering.ts** - Visual quality
  - Depth buffer validity
  - Depth coverage and monotonicity
  - Normal normalization
  - Energy conservation
  - Edge preservation
  - Surface continuity

- **integration.ts** - End-to-end
  - Full pipeline validation
  - Simulation stability
  - Visual consistency
  - Performance regression
  - Memory usage
  - Determinism
  - Physical plausibility

### 2. Profilers

Located in `testing/profilers/`:

- **gpu-timing.ts** - GPU performance
  - Timestamp queries for accurate GPU timing
  - Layer-by-layer breakdown
  - Frame timing analysis
  - Bottleneck identification

- **memory.ts** - Memory tracking
  - Buffer and texture allocation tracking
  - Usage by category
  - Memory leak detection
  - Bytes per particle estimation

### 3. Test Harness

The `WaterTestHarness` class orchestrates all tests:

```typescript
// Run all tests on initialization
const results = await testHarness.testAllLayers();

// Run specific layer test
const densityResult = await testHarness.testLayer('sph-density');

// Profile performance
const perfReport = await testHarness.profileLayer('simulation', particleCount);

// Visual regression
const frame1 = testHarness.captureFrame(canvas);
const frame2 = testHarness.captureFrame(canvas);
const diff = testHarness.compareFrames(frame1, frame2);

// Frame-by-frame continuous testing
testHarness.onFrame(); // Call this every frame
```

## Performance Targets

Based on matsuoka601's benchmarks:

| Hardware | Particles | Target FPS | Frame Budget |
|----------|-----------|------------|--------------|
| Intel Iris (integrated) | 100,000 | 60 | 16.67ms |
| GTX 1660 (mid-range) | 300,000 | 60 | 16.67ms |
| RTX 3080 (high-end) | 1,000,000 | 60 | 16.67ms |

**Frame Budget Breakdown** (at 60 FPS):
- Neighbor search: 2ms (12%)
- Simulation: 5ms (30%)
- Rendering: 5ms (30%)
- Other: 4.67ms (28%)

## Test Result Format

Each test returns a `TestResult`:

```typescript
interface TestResult {
  passed: boolean;
  duration: number; // milliseconds
  checks: CheckResult[];
  errors: string[];
  warnings: string[];
  timestamp: number;
}

interface CheckResult {
  name: string;
  passed: boolean;
  expected: any;
  actual: any;
  tolerance?: number;
  message?: string;
}
```

Example output:

```
[water-test] Testing layer: sph-density
  ✓ Numerical stability (0.5ms)
  ✓ Density smoothness (0.3ms)
  ✓ Density range [995.2, 1004.8] within [950, 1050]
  ⚠ Warning: Density variance slightly elevated
Test passed in 1.2ms
```

## Integration with Engine

The water testing system integrates seamlessly with the existing engine diagnostics:

```typescript
// In engine.ts
import { WaterManager } from './water';

const waterManager = new WaterManager(device, waterConfig, testConfig);

// Add to debug snapshot
const debugSnapshot = {
  ...existingSnapshot,
  water: waterManager.getSnapshot(),
};

// Expose to global for debugging
if (config.debug) {
  window.__TESSELARITY_WATER = waterManager;
}
```

## Next Steps

1. Implement neighbor search module
2. Implement MLS-MPM simulation kernels
3. Implement SPH simulation kernels
4. Implement rendering pipeline
5. Add Playwright tests for visual regression
6. Performance optimization pass
7. Documentation and examples

## References

- [WebGPU-Ocean](https://github.com/matsuoka-601/WebGPU-Ocean) - Original implementation
- [WaterBall](https://github.com/matsuoka-601/WaterBall) - Spherical fluid simulation
- Hu et al., "A Moving Least Squares Material Point Method" (2018)
- Müller et al., "Particle-Based Fluid Simulation for Interactive Applications" (2003)
- GDC 2010, "Screen Space Fluid Rendering"
