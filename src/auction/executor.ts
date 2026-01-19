/**
 * Execution Orchestrator
 *
 * Handles the execution of compute tasks on the winning provider
 * after an auction completes
 */

import type { AuctionResult, ExecutionResult, ComputeSpec } from '../types.js';
import { providerRegistry } from '../providers/provider.js';

export interface ExecutionOptions {
  /** Retry failed executions */
  retryOnFailure: boolean;
  /** Max retry attempts */
  maxRetries: number;
  /** Delay between retries (ms) */
  retryDelayMs: number;
  /** Timeout for execution (ms) */
  timeoutMs: number;
}

const DEFAULT_OPTIONS: ExecutionOptions = {
  retryOnFailure: true,
  maxRetries: 2,
  retryDelayMs: 1000,
  timeoutMs: 60000,
};

/**
 * Execute a compute task using the auction winner
 */
export async function executeAuctionResult(
  result: AuctionResult,
  options: Partial<ExecutionOptions> = {}
): Promise<ExecutionResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  if (!result.selectedQuote) {
    return {
      id: `exec_failed_${Date.now()}`,
      auctionId: result.auctionId,
      providerId: 'none',
      status: 'failed',
      error: {
        code: 'NO_WINNER',
        message: 'Auction did not select a winning quote',
        details: { rejectionReason: result.rejectionReason },
      },
    };
  }

  const provider = providerRegistry.get(result.selectedQuote.providerId);

  if (!provider) {
    return {
      id: `exec_failed_${Date.now()}`,
      auctionId: result.auctionId,
      providerId: result.selectedQuote.providerId,
      status: 'failed',
      error: {
        code: 'PROVIDER_NOT_FOUND',
        message: `Provider ${result.selectedQuote.providerId} not found in registry`,
      },
    };
  }

  let lastError: Error | null = null;
  let attempts = 0;

  while (attempts <= opts.maxRetries) {
    try {
      const executionPromise = provider.execute(
        result.spec,
        result.selectedQuote.id
      );

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Execution timeout')),
          opts.timeoutMs
        )
      );

      const executionResult = await Promise.race([
        executionPromise,
        timeoutPromise,
      ]);

      return executionResult;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      attempts++;

      if (opts.retryOnFailure && attempts <= opts.maxRetries) {
        await delay(opts.retryDelayMs * attempts); // Exponential backoff
        continue;
      }

      break;
    }
  }

  return {
    id: `exec_failed_${Date.now()}`,
    auctionId: result.auctionId,
    providerId: result.selectedQuote.providerId,
    status: 'failed',
    error: {
      code: 'EXECUTION_FAILED',
      message: lastError?.message ?? 'Unknown execution error',
      details: { attempts },
    },
  };
}

/**
 * Execute with fallback to next-best providers if winner fails
 */
export async function executeWithFallback(
  result: AuctionResult,
  options: Partial<ExecutionOptions> = {}
): Promise<ExecutionResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  if (!result.selectedQuote || result.quotes.length === 0) {
    return executeAuctionResult(result, opts);
  }

  // Sort quotes by their implicit ranking (winner first, then by price+performance)
  const sortedQuotes = [...result.quotes].sort((a, b) => {
    if (a.id === result.selectedQuote?.id) return -1;
    if (b.id === result.selectedQuote?.id) return 1;
    // Fallback ordering: prefer cheaper, then faster
    const aScore = a.priceUsd + a.estimatedDurationMs / 10000;
    const bScore = b.priceUsd + b.estimatedDurationMs / 10000;
    return aScore - bScore;
  });

  for (const quote of sortedQuotes) {
    const provider = providerRegistry.get(quote.providerId);
    if (!provider) continue;

    try {
      const executionResult = await Promise.race([
        provider.execute(result.spec, quote.id),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Timeout')), opts.timeoutMs)
        ),
      ]);

      if (executionResult.status === 'completed') {
        return executionResult;
      }
    } catch {
      // Try next provider
      continue;
    }
  }

  return {
    id: `exec_failed_${Date.now()}`,
    auctionId: result.auctionId,
    providerId: 'all',
    status: 'failed',
    error: {
      code: 'ALL_PROVIDERS_FAILED',
      message: 'All providers failed to execute the task',
    },
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * High-level function: run auction and execute in one call
 */
export async function auctionAndExecute(
  spec: ComputeSpec,
  options: Partial<ExecutionOptions> = {}
): Promise<{
  auction: AuctionResult;
  execution: ExecutionResult;
}> {
  const { runAuction } = await import('./matcher.js');

  const auction = await runAuction(spec);
  const execution = await executeAuctionResult(auction, options);

  return { auction, execution };
}
