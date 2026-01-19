/**
 * Core types for the compute auction system
 */

/** Resource requirements for a compute task */
export interface ResourceRequirements {
  /** Estimated compute time in milliseconds */
  estimatedDurationMs: number;
  /** Memory requirement in MB */
  memoryMb: number;
  /** CPU cores (can be fractional) */
  cpuCores?: number;
  /** GPU requirement */
  gpu?: {
    type: 'any' | 'nvidia' | 'amd';
    vramMb?: number;
  };
  /** Network egress in MB (for data-heavy tasks) */
  networkEgressMb?: number;
  /** Required regions (for latency-sensitive or data-locality tasks) */
  preferredRegions?: string[];
}

/**
 * Preference weighting for auction matching
 * 0 = optimize purely for cheapest price
 * 1 = optimize purely for fastest performance
 * Values in between blend the two objectives
 */
export type PreferenceWeight = number;

/** A compute specification submitted by a client */
export interface ComputeSpec {
  /** Unique identifier for this spec */
  id: string;
  /** The function to execute (from catalogue or inline) */
  function: FunctionRef;
  /** Input data for the function */
  input?: unknown;
  /** Resource requirements */
  resources: ResourceRequirements;
  /** Price vs performance preference (0=cheapest, 1=fastest) */
  preference: PreferenceWeight;
  /** Maximum price willing to pay (in USD) */
  maxPriceUsd?: number;
  /** Maximum acceptable latency in ms */
  maxLatencyMs?: number;
  /** Deadline for completion (ISO timestamp) */
  deadline?: string;
  /** Metadata */
  metadata?: Record<string, unknown>;
}

/** Reference to a function - either from catalogue or inline */
export type FunctionRef =
  | { type: 'catalogue'; functionId: string; version?: string }
  | { type: 'inline'; code: string; runtime: Runtime };

export type Runtime =
  | 'nodejs20'
  | 'python3.11'
  | 'python3.12'
  | 'go1.21'
  | 'rust'
  | 'deno';

/** A quote from a compute provider */
export interface Quote {
  /** Unique quote identifier */
  id: string;
  /** Provider offering this quote */
  providerId: string;
  /** Provider's human-readable name */
  providerName: string;
  /** Estimated price in USD */
  priceUsd: number;
  /** Estimated execution time in ms */
  estimatedDurationMs: number;
  /** Estimated cold start latency (if applicable) */
  coldStartMs?: number;
  /** Region where compute would run */
  region: string;
  /** Quote validity window */
  validUntil: string;
  /** Provider-specific metadata */
  providerMetadata?: Record<string, unknown>;
  /** Confidence score (0-1) in estimate accuracy */
  confidence: number;
}

/** Result of the auction matching algorithm */
export interface AuctionResult {
  /** The auction ID */
  auctionId: string;
  /** Original compute spec */
  spec: ComputeSpec;
  /** All quotes received */
  quotes: Quote[];
  /** The selected quote (winner) */
  selectedQuote: Quote | null;
  /** Score breakdown for the selected quote */
  scoreBreakdown?: ScoreBreakdown;
  /** Reason if no quote was selected */
  rejectionReason?: string;
  /** Timestamp of auction completion */
  completedAt: string;
}

export interface ScoreBreakdown {
  /** Raw price score (0-1, higher = cheaper) */
  priceScore: number;
  /** Raw performance score (0-1, higher = faster) */
  performanceScore: number;
  /** Weighted final score */
  finalScore: number;
  /** Applied preference weight */
  preferenceWeight: PreferenceWeight;
}

/** Execution result after running on a provider */
export interface ExecutionResult {
  /** Execution ID */
  id: string;
  /** The auction that led to this execution */
  auctionId: string;
  /** Provider that executed */
  providerId: string;
  /** Execution status */
  status: 'pending' | 'running' | 'completed' | 'failed';
  /** Function output (if completed) */
  output?: unknown;
  /** Error details (if failed) */
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  /** Actual metrics */
  metrics?: {
    durationMs: number;
    billedDurationMs: number;
    memoryUsedMb: number;
    actualPriceUsd: number;
  };
  /** Timestamps */
  startedAt?: string;
  completedAt?: string;
}

/** Provider capabilities and pricing model */
export interface ProviderInfo {
  id: string;
  name: string;
  /** Supported runtimes */
  runtimes: Runtime[];
  /** Available regions */
  regions: string[];
  /** Base pricing (simplified) */
  pricing: {
    /** Per-ms compute cost in USD */
    computePerMsUsd: number;
    /** Per-MB memory cost in USD */
    memoryPerMbUsd: number;
    /** Per-request base cost */
    requestBaseUsd: number;
  };
  /** Typical cold start latency */
  typicalColdStartMs: number;
  /** Provider health status */
  status: 'healthy' | 'degraded' | 'unavailable';
  /** Capabilities */
  capabilities: {
    maxMemoryMb: number;
    maxDurationMs: number;
    supportsGpu: boolean;
    supportsStreaming: boolean;
  };
}

/** Catalogue function definition */
export interface CatalogueFunction {
  id: string;
  name: string;
  description: string;
  /** Category for organization */
  category: FunctionCategory;
  /** Input schema (JSON Schema) */
  inputSchema: object;
  /** Output schema (JSON Schema) */
  outputSchema: object;
  /** Typical resource profile */
  typicalResources: ResourceRequirements;
  /** Available versions */
  versions: FunctionVersion[];
  /** Tags for discovery */
  tags: string[];
}

export type FunctionCategory =
  | 'ai/llm'
  | 'ai/vision'
  | 'ai/audio'
  | 'data/transform'
  | 'data/fetch'
  | 'geo/sensing'
  | 'geo/mapping'
  | 'media/image'
  | 'media/video'
  | 'crypto'
  | 'utility';

export interface FunctionVersion {
  version: string;
  runtime: Runtime;
  /** Code location or reference */
  codeRef: string;
  /** Provider-specific deployments */
  deployments: {
    providerId: string;
    deploymentId: string;
    region: string;
  }[];
  createdAt: string;
  deprecated?: boolean;
}
