/**
 * Mock provider implementations for testing and development
 *
 * These simulate real cloud providers with realistic pricing and latency characteristics
 */

import { nanoid } from 'nanoid';
import type {
  ComputeSpec,
  Quote,
  ExecutionResult,
  ProviderInfo,
  FunctionRef,
} from '../types.js';
import type { ComputeProvider } from './provider.js';

/** Base class for mock providers with common logic */
abstract class MockProvider implements ComputeProvider {
  abstract readonly info: ProviderInfo;

  async getQuote(spec: ComputeSpec): Promise<Quote | null> {
    // Check if we can handle this spec
    if (!this.canHandle(spec)) {
      return null;
    }

    const basePrice = this.calculatePrice(spec);
    const estimatedDuration = this.estimateDuration(spec);

    // Add some variance to simulate real-world conditions
    const priceVariance = 1 + (Math.random() - 0.5) * 0.1; // ±5%
    const durationVariance = 1 + (Math.random() - 0.5) * 0.2; // ±10%

    return {
      id: `quote_${nanoid(10)}`,
      providerId: this.info.id,
      providerName: this.info.name,
      priceUsd: basePrice * priceVariance,
      estimatedDurationMs: Math.round(estimatedDuration * durationVariance),
      coldStartMs: this.info.typicalColdStartMs,
      region: this.selectRegion(spec),
      validUntil: new Date(Date.now() + 5 * 60 * 1000).toISOString(), // 5 min validity
      confidence: 0.85 + Math.random() * 0.1,
    };
  }

  async execute(spec: ComputeSpec, quoteId: string): Promise<ExecutionResult> {
    const startTime = Date.now();

    // Simulate execution delay
    const duration = this.estimateDuration(spec);
    await this.simulateDelay(duration);

    const endTime = Date.now();
    const actualDuration = endTime - startTime;

    return {
      id: `exec_${nanoid(10)}`,
      auctionId: spec.id,
      providerId: this.info.id,
      status: 'completed',
      output: { result: 'mock_execution_result', quoteId },
      metrics: {
        durationMs: actualDuration,
        billedDurationMs: Math.ceil(actualDuration / 100) * 100, // Round up to 100ms
        memoryUsedMb: spec.resources.memoryMb * 0.7,
        actualPriceUsd: this.calculatePrice(spec),
      },
      startedAt: new Date(startTime).toISOString(),
      completedAt: new Date(endTime).toISOString(),
    };
  }

  supportsFunction(fn: FunctionRef): boolean {
    if (fn.type === 'inline') {
      return this.info.runtimes.includes(fn.runtime);
    }
    // Catalogue functions - assume supported for now
    return true;
  }

  async healthCheck(): Promise<boolean> {
    return this.info.status === 'healthy';
  }

  protected canHandle(spec: ComputeSpec): boolean {
    const { capabilities } = this.info;
    const { resources } = spec;

    if (resources.memoryMb > capabilities.maxMemoryMb) return false;
    if (resources.estimatedDurationMs > capabilities.maxDurationMs) return false;
    if (resources.gpu && !capabilities.supportsGpu) return false;

    return true;
  }

  protected calculatePrice(spec: ComputeSpec): number {
    const { pricing } = this.info;
    const { resources } = spec;

    const computeCost = resources.estimatedDurationMs * pricing.computePerMsUsd;
    const memoryCost = resources.memoryMb * pricing.memoryPerMbUsd;

    return pricing.requestBaseUsd + computeCost + memoryCost;
  }

  protected estimateDuration(spec: ComputeSpec): number {
    // Add provider-specific overhead
    return spec.resources.estimatedDurationMs + this.info.typicalColdStartMs * 0.3;
  }

  protected selectRegion(spec: ComputeSpec): string {
    const preferred = spec.resources.preferredRegions;
    if (preferred && preferred.length > 0) {
      // Find first matching region
      for (const region of preferred) {
        if (this.info.regions.includes(region)) {
          return region;
        }
      }
    }
    // Default to first available region
    return this.info.regions[0];
  }

  private simulateDelay(ms: number): Promise<void> {
    // Cap simulation delay for testing
    const cappedDelay = Math.min(ms, 100);
    return new Promise((resolve) => setTimeout(resolve, cappedDelay));
  }
}

/** AWS Lambda mock provider */
export class AWSLambdaProvider extends MockProvider {
  readonly info: ProviderInfo = {
    id: 'aws-lambda',
    name: 'AWS Lambda',
    runtimes: ['nodejs20', 'python3.11', 'python3.12', 'go1.21', 'rust'],
    regions: [
      'us-east-1',
      'us-west-2',
      'eu-west-1',
      'eu-central-1',
      'ap-northeast-1',
      'ap-southeast-1',
    ],
    pricing: {
      computePerMsUsd: 0.0000000167, // ~$0.0000167 per GB-second
      memoryPerMbUsd: 0.0000000167 / 1024,
      requestBaseUsd: 0.0000002, // $0.20 per million requests
    },
    typicalColdStartMs: 200,
    status: 'healthy',
    capabilities: {
      maxMemoryMb: 10240,
      maxDurationMs: 900000, // 15 minutes
      supportsGpu: false,
      supportsStreaming: true,
    },
  };
}

/** Azure Functions mock provider */
export class AzureFunctionsProvider extends MockProvider {
  readonly info: ProviderInfo = {
    id: 'azure-functions',
    name: 'Azure Functions',
    runtimes: ['nodejs20', 'python3.11', 'python3.12'],
    regions: [
      'eastus',
      'westus2',
      'westeurope',
      'northeurope',
      'eastasia',
      'southeastasia',
    ],
    pricing: {
      computePerMsUsd: 0.000016 / 1000, // $0.000016 per GB-second
      memoryPerMbUsd: 0.000016 / 1000 / 1024,
      requestBaseUsd: 0.0000002, // $0.20 per million
    },
    typicalColdStartMs: 300,
    status: 'healthy',
    capabilities: {
      maxMemoryMb: 14336,
      maxDurationMs: 600000, // 10 minutes on consumption plan
      supportsGpu: false,
      supportsStreaming: true,
    },
  };

  // Azure tends to have slightly higher cold starts
  protected estimateDuration(spec: ComputeSpec): number {
    return spec.resources.estimatedDurationMs + this.info.typicalColdStartMs * 0.4;
  }
}

/** Cloudflare Workers mock provider */
export class CloudflareWorkersProvider extends MockProvider {
  readonly info: ProviderInfo = {
    id: 'cloudflare-workers',
    name: 'Cloudflare Workers',
    runtimes: ['nodejs20'], // V8 isolates, JS-compatible
    regions: ['global'], // Edge deployment
    pricing: {
      computePerMsUsd: 0.00001 / 1000, // Very cheap for small tasks
      memoryPerMbUsd: 0.00001 / 1000 / 128,
      requestBaseUsd: 0.0000005, // $0.50 per million
    },
    typicalColdStartMs: 5, // Near-zero cold starts
    status: 'healthy',
    capabilities: {
      maxMemoryMb: 128,
      maxDurationMs: 30000, // 30 seconds on paid plan
      supportsGpu: false,
      supportsStreaming: true,
    },
  };

  // Cloudflare is optimized for low-latency, short tasks
  protected estimateDuration(spec: ComputeSpec): number {
    // Much faster for small tasks due to edge deployment
    const baseDuration = spec.resources.estimatedDurationMs;
    return baseDuration * 0.8 + this.info.typicalColdStartMs;
  }
}

/** Google Cloud Functions mock provider */
export class GCPFunctionsProvider extends MockProvider {
  readonly info: ProviderInfo = {
    id: 'gcp-functions',
    name: 'Google Cloud Functions',
    runtimes: ['nodejs20', 'python3.11', 'python3.12', 'go1.21'],
    regions: [
      'us-central1',
      'us-east1',
      'europe-west1',
      'asia-east1',
      'asia-northeast1',
    ],
    pricing: {
      computePerMsUsd: 0.0000025 / 1000, // Competitive pricing
      memoryPerMbUsd: 0.0000025 / 1000 / 256,
      requestBaseUsd: 0.0000004, // $0.40 per million
    },
    typicalColdStartMs: 250,
    status: 'healthy',
    capabilities: {
      maxMemoryMb: 32768,
      maxDurationMs: 540000, // 9 minutes (gen 2)
      supportsGpu: false,
      supportsStreaming: true,
    },
  };
}

/** GPU-enabled provider mock (e.g., Modal, Replicate-style) */
export class GPUComputeProvider extends MockProvider {
  readonly info: ProviderInfo = {
    id: 'gpu-compute',
    name: 'GPU Compute (Modal-style)',
    runtimes: ['python3.11', 'python3.12'],
    regions: ['us-east', 'us-west', 'eu-west'],
    pricing: {
      computePerMsUsd: 0.001 / 1000, // ~$3.60/hr for A10G
      memoryPerMbUsd: 0.0001 / 1000,
      requestBaseUsd: 0.001,
    },
    typicalColdStartMs: 5000, // Container spin-up
    status: 'healthy',
    capabilities: {
      maxMemoryMb: 65536,
      maxDurationMs: 3600000, // 1 hour
      supportsGpu: true,
      supportsStreaming: true,
    },
  };

  protected canHandle(spec: ComputeSpec): boolean {
    // GPU provider primarily for GPU workloads
    if (!spec.resources.gpu) {
      // Can still handle non-GPU but less efficiently
    }
    return super.canHandle(spec);
  }

  protected calculatePrice(spec: ComputeSpec): number {
    let price = super.calculatePrice(spec);

    // Add GPU premium if GPU requested
    if (spec.resources.gpu) {
      const gpuHours = spec.resources.estimatedDurationMs / 3600000;
      price += gpuHours * 1.5; // ~$1.50/hr GPU premium
    }

    return price;
  }
}

/** Create and return all mock providers */
export function createMockProviders(): ComputeProvider[] {
  return [
    new AWSLambdaProvider(),
    new AzureFunctionsProvider(),
    new CloudflareWorkersProvider(),
    new GCPFunctionsProvider(),
    new GPUComputeProvider(),
  ];
}
