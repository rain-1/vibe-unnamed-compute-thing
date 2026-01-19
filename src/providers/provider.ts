/**
 * Provider abstraction layer
 *
 * Each cloud provider implements this interface to participate in auctions
 */

import type {
  ComputeSpec,
  Quote,
  ExecutionResult,
  ProviderInfo,
  FunctionRef,
} from '../types.js';

/** Abstract interface for compute providers */
export interface ComputeProvider {
  /** Provider information */
  readonly info: ProviderInfo;

  /**
   * Get a quote for executing the given compute spec
   * Provider should return null if it cannot fulfill the request
   */
  getQuote(spec: ComputeSpec): Promise<Quote | null>;

  /**
   * Execute the compute task
   * Should only be called after winning an auction
   */
  execute(spec: ComputeSpec, quoteId: string): Promise<ExecutionResult>;

  /**
   * Check if this provider supports the given function
   */
  supportsFunction(fn: FunctionRef): boolean;

  /**
   * Health check
   */
  healthCheck(): Promise<boolean>;
}

/** Registry of available providers */
export class ProviderRegistry {
  private providers: Map<string, ComputeProvider> = new Map();

  register(provider: ComputeProvider): void {
    this.providers.set(provider.info.id, provider);
  }

  unregister(providerId: string): void {
    this.providers.delete(providerId);
  }

  get(providerId: string): ComputeProvider | undefined {
    return this.providers.get(providerId);
  }

  getAll(): ComputeProvider[] {
    return Array.from(this.providers.values());
  }

  getHealthy(): ComputeProvider[] {
    return this.getAll().filter((p) => p.info.status === 'healthy');
  }

  /** Get providers that support a specific function */
  getForFunction(fn: FunctionRef): ComputeProvider[] {
    return this.getHealthy().filter((p) => p.supportsFunction(fn));
  }
}

/** Singleton registry instance */
export const providerRegistry = new ProviderRegistry();
