/**
 * Auction Matching Algorithm
 *
 * Implements multi-objective optimization for selecting the best compute provider
 * based on client preferences (price vs performance trade-off)
 */

import { nanoid } from 'nanoid';
import type {
  ComputeSpec,
  Quote,
  AuctionResult,
  ScoreBreakdown,
  PreferenceWeight,
} from '../types.js';
import { providerRegistry } from '../providers/provider.js';

export interface MatcherConfig {
  /** Timeout for collecting quotes (ms) */
  quoteTimeoutMs: number;
  /** Minimum number of quotes required to proceed */
  minQuotes: number;
  /** Maximum quotes to consider (for performance) */
  maxQuotes: number;
}

const DEFAULT_CONFIG: MatcherConfig = {
  quoteTimeoutMs: 5000,
  minQuotes: 1,
  maxQuotes: 20,
};

/**
 * Collect quotes from all eligible providers
 */
async function collectQuotes(
  spec: ComputeSpec,
  config: MatcherConfig
): Promise<Quote[]> {
  const providers = providerRegistry.getForFunction(spec.function);

  if (providers.length === 0) {
    return [];
  }

  // Request quotes in parallel with timeout
  const quotePromises = providers.map(async (provider) => {
    try {
      const quote = await Promise.race([
        provider.getQuote(spec),
        new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error('Quote timeout')), config.quoteTimeoutMs)
        ),
      ]);
      return quote;
    } catch {
      // Provider failed to respond in time or errored
      return null;
    }
  });

  const results = await Promise.all(quotePromises);

  // Filter out nulls and apply constraints
  return results
    .filter((q): q is Quote => q !== null)
    .filter((q) => {
      // Apply max price constraint
      if (spec.maxPriceUsd !== undefined && q.priceUsd > spec.maxPriceUsd) {
        return false;
      }
      // Apply max latency constraint
      if (
        spec.maxLatencyMs !== undefined &&
        q.estimatedDurationMs > spec.maxLatencyMs
      ) {
        return false;
      }
      return true;
    })
    .slice(0, config.maxQuotes);
}

/**
 * Calculate normalized scores for a set of quotes
 *
 * Normalization ensures fair comparison regardless of absolute values
 */
function normalizeQuotes(quotes: Quote[]): {
  quote: Quote;
  normalizedPrice: number;
  normalizedPerformance: number;
}[] {
  if (quotes.length === 0) return [];
  if (quotes.length === 1) {
    return [
      {
        quote: quotes[0],
        normalizedPrice: 1,
        normalizedPerformance: 1,
      },
    ];
  }

  // Find min/max for normalization
  const prices = quotes.map((q) => q.priceUsd);
  const durations = quotes.map((q) => q.estimatedDurationMs);

  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const minDuration = Math.min(...durations);
  const maxDuration = Math.max(...durations);

  const priceRange = maxPrice - minPrice || 1;
  const durationRange = maxDuration - minDuration || 1;

  return quotes.map((quote) => ({
    quote,
    // Price score: lower price = higher score (inverted)
    normalizedPrice: 1 - (quote.priceUsd - minPrice) / priceRange,
    // Performance score: lower duration = higher score (inverted)
    normalizedPerformance:
      1 - (quote.estimatedDurationMs - minDuration) / durationRange,
  }));
}

/**
 * Apply preference weighting to calculate final scores
 *
 * preference = 0: optimize purely for price (cheapest)
 * preference = 1: optimize purely for performance (fastest)
 * preference = 0.5: balanced consideration
 */
function calculateFinalScores(
  normalizedQuotes: {
    quote: Quote;
    normalizedPrice: number;
    normalizedPerformance: number;
  }[],
  preference: PreferenceWeight
): {
  quote: Quote;
  breakdown: ScoreBreakdown;
}[] {
  // Clamp preference to valid range
  const clampedPreference = Math.max(0, Math.min(1, preference));

  return normalizedQuotes.map(({ quote, normalizedPrice, normalizedPerformance }) => {
    // Weighted combination
    // preference=0 → 100% price, 0% performance
    // preference=1 → 0% price, 100% performance
    const priceWeight = 1 - clampedPreference;
    const performanceWeight = clampedPreference;

    const finalScore =
      normalizedPrice * priceWeight + normalizedPerformance * performanceWeight;

    return {
      quote,
      breakdown: {
        priceScore: normalizedPrice,
        performanceScore: normalizedPerformance,
        finalScore,
        preferenceWeight: clampedPreference,
      },
    };
  });
}

/**
 * Select the best quote based on scores
 *
 * Uses secondary criteria for tie-breaking:
 * 1. Higher confidence score
 * 2. Lower cold start
 * 3. Quote ID (deterministic)
 */
function selectWinner(
  scoredQuotes: { quote: Quote; breakdown: ScoreBreakdown }[]
): { quote: Quote; breakdown: ScoreBreakdown } | null {
  if (scoredQuotes.length === 0) return null;

  return scoredQuotes.reduce((best, current) => {
    // Primary: highest final score
    if (current.breakdown.finalScore > best.breakdown.finalScore) {
      return current;
    }
    if (current.breakdown.finalScore < best.breakdown.finalScore) {
      return best;
    }

    // Tie-breaker 1: higher confidence
    if (current.quote.confidence > best.quote.confidence) {
      return current;
    }
    if (current.quote.confidence < best.quote.confidence) {
      return best;
    }

    // Tie-breaker 2: lower cold start
    const currentCold = current.quote.coldStartMs ?? Infinity;
    const bestCold = best.quote.coldStartMs ?? Infinity;
    if (currentCold < bestCold) {
      return current;
    }
    if (currentCold > bestCold) {
      return best;
    }

    // Tie-breaker 3: deterministic by ID
    return current.quote.id < best.quote.id ? current : best;
  });
}

/**
 * Run the auction matching algorithm
 */
export async function runAuction(
  spec: ComputeSpec,
  config: Partial<MatcherConfig> = {}
): Promise<AuctionResult> {
  const fullConfig = { ...DEFAULT_CONFIG, ...config };
  const auctionId = `auction_${nanoid(10)}`;

  // Step 1: Collect quotes from providers
  const quotes = await collectQuotes(spec, fullConfig);

  // Step 2: Check if we have enough quotes
  if (quotes.length < fullConfig.minQuotes) {
    return {
      auctionId,
      spec,
      quotes,
      selectedQuote: null,
      rejectionReason:
        quotes.length === 0
          ? 'No providers returned valid quotes'
          : `Insufficient quotes: got ${quotes.length}, need ${fullConfig.minQuotes}`,
      completedAt: new Date().toISOString(),
    };
  }

  // Step 3: Normalize and score quotes
  const normalized = normalizeQuotes(quotes);
  const scored = calculateFinalScores(normalized, spec.preference);

  // Step 4: Select winner
  const winner = selectWinner(scored);

  return {
    auctionId,
    spec,
    quotes,
    selectedQuote: winner?.quote ?? null,
    scoreBreakdown: winner?.breakdown,
    completedAt: new Date().toISOString(),
  };
}

/**
 * Explain the auction result in human-readable terms
 */
export function explainAuctionResult(result: AuctionResult): string {
  const lines: string[] = [];

  lines.push(`Auction ${result.auctionId}`);
  lines.push(`Preference: ${describePreference(result.spec.preference)}`);
  lines.push(`Quotes received: ${result.quotes.length}`);

  if (result.selectedQuote) {
    const q = result.selectedQuote;
    const b = result.scoreBreakdown!;

    lines.push('');
    lines.push(`Winner: ${q.providerName} (${q.region})`);
    lines.push(`  Price: $${q.priceUsd.toFixed(6)}`);
    lines.push(`  Est. Duration: ${q.estimatedDurationMs}ms`);
    lines.push(`  Score Breakdown:`);
    lines.push(`    Price Score: ${(b.priceScore * 100).toFixed(1)}%`);
    lines.push(`    Performance Score: ${(b.performanceScore * 100).toFixed(1)}%`);
    lines.push(`    Final Score: ${(b.finalScore * 100).toFixed(1)}%`);

    lines.push('');
    lines.push('All quotes:');
    result.quotes.forEach((quote, i) => {
      const isWinner = quote.id === result.selectedQuote?.id;
      lines.push(
        `  ${i + 1}. ${quote.providerName}: $${quote.priceUsd.toFixed(6)}, ${quote.estimatedDurationMs}ms ${isWinner ? '← WINNER' : ''}`
      );
    });
  } else {
    lines.push('');
    lines.push(`No winner selected: ${result.rejectionReason}`);
  }

  return lines.join('\n');
}

function describePreference(pref: PreferenceWeight): string {
  if (pref <= 0.1) return 'Cheapest price';
  if (pref <= 0.3) return 'Mostly price-focused';
  if (pref <= 0.7) return 'Balanced price/performance';
  if (pref <= 0.9) return 'Mostly performance-focused';
  return 'Fastest performance';
}
