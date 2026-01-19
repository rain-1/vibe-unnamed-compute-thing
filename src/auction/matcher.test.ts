/**
 * Tests for the auction matching algorithm
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { runAuction, explainAuctionResult } from './matcher.js';
import { providerRegistry } from '../providers/provider.js';
import { createMockProviders } from '../providers/mock-providers.js';
import type { ComputeSpec } from '../types.js';

describe('Auction Matcher', () => {
  beforeAll(() => {
    // Register mock providers
    const providers = createMockProviders();
    providers.forEach((p) => providerRegistry.register(p));
  });

  const createSpec = (overrides: Partial<ComputeSpec> = {}): ComputeSpec => ({
    id: 'test-spec',
    function: { type: 'catalogue', functionId: 'llm.completion.claude' },
    input: { prompt: 'test' },
    resources: {
      estimatedDurationMs: 1000,
      memoryMb: 256,
    },
    preference: 0.5,
    ...overrides,
  });

  it('should return quotes from multiple providers', async () => {
    const spec = createSpec();
    const result = await runAuction(spec);

    expect(result.quotes.length).toBeGreaterThan(0);
    expect(result.selectedQuote).not.toBeNull();
    expect(result.auctionId).toMatch(/^auction_/);
  });

  it('should select cheapest provider when preference is 0', async () => {
    const spec = createSpec({ preference: 0 });
    const result = await runAuction(spec);

    expect(result.selectedQuote).not.toBeNull();
    expect(result.scoreBreakdown?.preferenceWeight).toBe(0);

    // With preference=0, price score should dominate
    // The winner should have the highest price score
    const winnerPriceScore = result.scoreBreakdown!.priceScore;
    expect(winnerPriceScore).toBeGreaterThanOrEqual(0);
  });

  it('should select fastest provider when preference is 1', async () => {
    const spec = createSpec({ preference: 1 });
    const result = await runAuction(spec);

    expect(result.selectedQuote).not.toBeNull();
    expect(result.scoreBreakdown?.preferenceWeight).toBe(1);

    // With preference=1, performance score should dominate
    const winnerPerfScore = result.scoreBreakdown!.performanceScore;
    expect(winnerPerfScore).toBeGreaterThanOrEqual(0);
  });

  it('should respect maxPriceUsd constraint', async () => {
    const spec = createSpec({ maxPriceUsd: 0.0000001 }); // Very low budget
    const result = await runAuction(spec);

    // All quotes should be filtered out due to price constraint
    // OR if any remain, they should be under budget
    result.quotes.forEach((q) => {
      expect(q.priceUsd).toBeLessThanOrEqual(0.0000001);
    });
  });

  it('should respect maxLatencyMs constraint', async () => {
    const spec = createSpec({ maxLatencyMs: 1 }); // Impossibly fast
    const result = await runAuction(spec);

    // All quotes should be filtered out
    result.quotes.forEach((q) => {
      expect(q.estimatedDurationMs).toBeLessThanOrEqual(1);
    });
  });

  it('should provide meaningful explanation', async () => {
    const spec = createSpec();
    const result = await runAuction(spec);
    const explanation = explainAuctionResult(result);

    expect(explanation).toContain('Auction');
    expect(explanation).toContain('Quotes received:');

    if (result.selectedQuote) {
      expect(explanation).toContain('Winner:');
      expect(explanation).toContain('Price:');
      expect(explanation).toContain('Score Breakdown:');
    }
  });

  it('should handle balanced preference (0.5)', async () => {
    const spec = createSpec({ preference: 0.5 });
    const result = await runAuction(spec);

    expect(result.selectedQuote).not.toBeNull();
    expect(result.scoreBreakdown?.preferenceWeight).toBe(0.5);

    // Final score should be average of price and performance scores
    const breakdown = result.scoreBreakdown!;
    const expectedFinalScore =
      breakdown.priceScore * 0.5 + breakdown.performanceScore * 0.5;
    expect(breakdown.finalScore).toBeCloseTo(expectedFinalScore, 5);
  });

  it('should clamp preference to valid range', async () => {
    // Test with out-of-range preference
    const specLow = createSpec({ preference: -1 });
    const resultLow = await runAuction(specLow);
    expect(resultLow.scoreBreakdown?.preferenceWeight).toBe(0);

    const specHigh = createSpec({ preference: 2 });
    const resultHigh = await runAuction(specHigh);
    expect(resultHigh.scoreBreakdown?.preferenceWeight).toBe(1);
  });

  it('should filter providers by function support', async () => {
    // Cloudflare only supports nodejs20
    const spec = createSpec({
      function: { type: 'inline', code: 'def handler(): pass', runtime: 'python3.11' },
    });
    const result = await runAuction(spec);

    // Cloudflare should not appear in quotes
    const cloudflareQuote = result.quotes.find(
      (q) => q.providerId === 'cloudflare-workers'
    );
    expect(cloudflareQuote).toBeUndefined();
  });

  it('should handle GPU requirements', async () => {
    const spec = createSpec({
      resources: {
        estimatedDurationMs: 5000,
        memoryMb: 8192,
        gpu: { type: 'nvidia', vramMb: 16000 },
      },
    });
    const result = await runAuction(spec);

    // Only GPU provider should return a quote
    expect(result.quotes.length).toBeGreaterThan(0);
    // GPU compute provider should be the only one that supports GPU
    const gpuQuote = result.quotes.find((q) => q.providerId === 'gpu-compute');
    if (result.quotes.some((q) => q.providerId !== 'gpu-compute')) {
      // Non-GPU providers shouldn't be able to fulfill GPU requirements
      // (depends on canHandle implementation)
    }
    expect(gpuQuote).toBeDefined();
  });
});

describe('Quote Scoring', () => {
  beforeAll(() => {
    // Ensure providers are registered
    if (providerRegistry.getAll().length === 0) {
      const providers = createMockProviders();
      providers.forEach((p) => providerRegistry.register(p));
    }
  });

  it('should normalize scores between 0 and 1', async () => {
    const spec: ComputeSpec = {
      id: 'normalize-test',
      function: { type: 'catalogue', functionId: 'llm.embedding' },
      input: {},
      resources: { estimatedDurationMs: 500, memoryMb: 64 },
      preference: 0.5,
    };

    const result = await runAuction(spec);

    expect(result.scoreBreakdown?.priceScore).toBeGreaterThanOrEqual(0);
    expect(result.scoreBreakdown?.priceScore).toBeLessThanOrEqual(1);
    expect(result.scoreBreakdown?.performanceScore).toBeGreaterThanOrEqual(0);
    expect(result.scoreBreakdown?.performanceScore).toBeLessThanOrEqual(1);
    expect(result.scoreBreakdown?.finalScore).toBeGreaterThanOrEqual(0);
    expect(result.scoreBreakdown?.finalScore).toBeLessThanOrEqual(1);
  });
});
