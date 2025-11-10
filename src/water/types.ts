/**
 * Water simulation types and contracts
 */

// ============================================================================
// Simulation Algorithms
// ============================================================================

export enum SimulationMethod {
  MLS_MPM = 'mls-mpm',
  SPH = 'sph',
}

// ============================================================================
// Particle Data Structures
// ============================================================================

export interface ParticleData {
  position: Float32Array; // [x, y, z] per particle
  velocity: Float32Array; // [vx, vy, vz] per particle
  mass: Float32Array; // scalar per particle
  // MLS-MPM specific
  deformationGradient?: Float32Array; // 3x3 matrix per particle
  // SPH specific
  density?: Float32Array; // scalar per particle
  pressure?: Float32Array; // scalar per particle
}

export interface ParticleBuffer {
  position: GPUBuffer;
  velocity: GPUBuffer;
  mass: GPUBuffer;
  count: number;
  // Optional buffers
  deformationGradient?: GPUBuffer;
  density?: GPUBuffer;
  pressure?: GPUBuffer;
}

// ============================================================================
// Grid Data Structures (for MLS-MPM)
// ============================================================================

export interface GridConfig {
  resolution: [number, number, number]; // cells in x, y, z
  spacing: number; // cell size in world units
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
  };
}

export interface GridBuffer {
  mass: GPUBuffer; // scalar per cell
  momentum: GPUBuffer; // [px, py, pz] per cell
  velocity: GPUBuffer; // [vx, vy, vz] per cell
  config: GridConfig;
}

// ============================================================================
// Simulation Configuration
// ============================================================================

export interface WaterConfig {
  method: SimulationMethod;
  particleCount: number;
  timestep: number; // seconds
  gravity: [number, number, number];
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
  };

  // MLS-MPM parameters
  mlsMpm?: {
    gridResolution: [number, number, number];
    gridSpacing: number;
    E: number; // Young's modulus
    nu: number; // Poisson's ratio
  };

  // SPH parameters
  sph?: {
    neighborRadius: number;
    restDensity: number;
    stiffness: number; // pressure constant k
    viscosity: number;
    surfaceTension?: number;
  };

  // Rendering parameters
  rendering: {
    particleRadius: number;
    depthSmoothKernelSize: number; // 9, 13, etc.
    enableRefraction: boolean;
    waterIOR: number; // ~1.33
  };
}

// ============================================================================
// Testing Types
// ============================================================================

export interface TestResult {
  passed: boolean;
  duration: number; // milliseconds
  checks: CheckResult[];
  errors: string[];
  warnings: string[];
  timestamp: number;
}

export interface CheckResult {
  name: string;
  passed: boolean;
  expected: any;
  actual: any;
  tolerance?: number;
  message?: string;
}

export interface PerformanceReport {
  layerName: string;
  gpuTime: number; // milliseconds (from timestamp queries)
  cpuTime: number; // milliseconds
  memoryUsed: number; // bytes
  particleCount: number;
  throughput: number; // particles/ms
  timestamp: number;
}

export interface DiffResult {
  pixelDiff: number; // number of different pixels
  maxDelta: number; // max color channel difference [0-255]
  avgDelta: number; // average color channel difference
  psnr: number; // Peak Signal-to-Noise Ratio (higher is better)
  passed: boolean; // based on thresholds
}

// ============================================================================
// Test Layer Definitions
// ============================================================================

export enum TestLayer {
  INITIALIZATION = 'initialization',
  NEIGHBOR_SEARCH = 'neighbor-search',
  MLS_MPM_P2G = 'mls-mpm-p2g',
  MLS_MPM_GRID_UPDATE = 'mls-mpm-grid-update',
  MLS_MPM_G2P = 'mls-mpm-g2p',
  SPH_DENSITY = 'sph-density',
  SPH_PRESSURE = 'sph-pressure',
  SPH_FORCES = 'sph-forces',
  SPH_INTEGRATION = 'sph-integration',
  RENDER_PARTICLE_SPRAY = 'render-particle-spray',
  RENDER_DEPTH_SMOOTH = 'render-depth-smooth',
  RENDER_NORMAL_RECON = 'render-normal-recon',
  RENDER_LIGHTING = 'render-lighting',
  FULL_PIPELINE = 'full-pipeline',
}

export interface LayerTestConfig {
  layer: TestLayer;
  enabled: boolean;
  runOnInit: boolean; // run once on initialization
  runOnFrame: boolean; // run every frame
  frameInterval?: number; // run every N frames (if runOnFrame)
  performanceThreshold?: number; // milliseconds
}

// ============================================================================
// Test Harness Configuration
// ============================================================================

export interface TestHarnessConfig {
  enabled: boolean;
  layers: LayerTestConfig[];
  captureFrames: boolean; // enable visual regression
  goldenImagePath?: string; // path to golden images
  reportCallback?: (result: TestResult | PerformanceReport) => void;
}

// ============================================================================
// Water Manager State
// ============================================================================

export enum WaterState {
  UNINITIALIZED = 'uninitialized',
  INITIALIZING = 'initializing',
  READY = 'ready',
  SIMULATING = 'simulating',
  ERROR = 'error',
}

export interface WaterManagerSnapshot {
  state: WaterState;
  config: WaterConfig;
  frameCount: number;
  particleCount: number;
  lastSimulationTime: number;
  lastRenderTime: number;
  testResults?: Map<TestLayer, TestResult>;
  performanceReports?: Map<TestLayer, PerformanceReport>;
}
