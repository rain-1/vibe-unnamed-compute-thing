/**
 * REST API Routes
 *
 * API endpoints for the compute auction system
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { runAuction, explainAuctionResult } from '../auction/matcher.js';
import { executeAuctionResult, executeWithFallback } from '../auction/executor.js';
import { catalogue } from '../catalogue/index.js';
import { providerRegistry } from '../providers/provider.js';
import type { ComputeSpec, FunctionRef } from '../types.js';

export const router = Router();

// =============================================================================
// Request Validation Schemas
// =============================================================================

const ResourceRequirementsSchema = z.object({
  estimatedDurationMs: z.number().positive(),
  memoryMb: z.number().positive(),
  cpuCores: z.number().positive().optional(),
  gpu: z
    .object({
      type: z.enum(['any', 'nvidia', 'amd']),
      vramMb: z.number().positive().optional(),
    })
    .optional(),
  networkEgressMb: z.number().positive().optional(),
  preferredRegions: z.array(z.string()).optional(),
});

const FunctionRefSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('catalogue'),
    functionId: z.string(),
    version: z.string().optional(),
  }),
  z.object({
    type: z.literal('inline'),
    code: z.string(),
    runtime: z.enum(['nodejs20', 'python3.11', 'python3.12', 'go1.21', 'rust', 'deno']),
  }),
]);

const ComputeSpecSchema = z.object({
  function: FunctionRefSchema,
  input: z.unknown(),
  resources: ResourceRequirementsSchema,
  preference: z.number().min(0).max(1),
  maxPriceUsd: z.number().positive().optional(),
  maxLatencyMs: z.number().positive().optional(),
  deadline: z.string().datetime().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// =============================================================================
// Auction Endpoints
// =============================================================================

/**
 * POST /auctions
 * Submit a compute specification and run an auction
 */
router.post('/auctions', async (req: Request, res: Response) => {
  try {
    const body = ComputeSpecSchema.parse(req.body);

    const spec: ComputeSpec = {
      id: `spec_${nanoid(10)}`,
      ...body,
    };

    const result = await runAuction(spec);

    res.status(200).json({
      success: true,
      auction: result,
      explanation: explainAuctionResult(result),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request body',
        details: error.errors,
      });
      return;
    }

    console.error('Auction error:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * POST /auctions/:id/execute
 * Execute a previously run auction
 */
router.post('/auctions/:id/execute', async (req: Request, res: Response) => {
  try {
    const { auction } = req.body;

    if (!auction) {
      res.status(400).json({
        success: false,
        error: 'Missing auction object in request body',
      });
      return;
    }

    const useFallback = req.query.fallback === 'true';
    const execution = useFallback
      ? await executeWithFallback(auction)
      : await executeAuctionResult(auction);

    res.status(200).json({
      success: execution.status === 'completed',
      execution,
    });
  } catch (error) {
    console.error('Execution error:', error);
    res.status(500).json({
      success: false,
      error: 'Execution failed',
    });
  }
});

/**
 * POST /compute
 * Convenience endpoint: run auction and execute in one call
 */
router.post('/compute', async (req: Request, res: Response) => {
  try {
    const body = ComputeSpecSchema.parse(req.body);

    const spec: ComputeSpec = {
      id: `spec_${nanoid(10)}`,
      ...body,
    };

    // Run auction
    const auctionResult = await runAuction(spec);

    if (!auctionResult.selectedQuote) {
      res.status(422).json({
        success: false,
        error: 'No provider available',
        auction: auctionResult,
        explanation: explainAuctionResult(auctionResult),
      });
      return;
    }

    // Execute on winner
    const execution = await executeAuctionResult(auctionResult);

    res.status(200).json({
      success: execution.status === 'completed',
      auction: auctionResult,
      execution,
      explanation: explainAuctionResult(auctionResult),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request body',
        details: error.errors,
      });
      return;
    }

    console.error('Compute error:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

// =============================================================================
// Catalogue Endpoints
// =============================================================================

/**
 * GET /functions
 * List all functions in the catalogue
 */
router.get('/functions', (_req: Request, res: Response) => {
  const functions = catalogue.list();

  res.json({
    count: functions.length,
    functions: functions.map((f) => ({
      id: f.id,
      name: f.name,
      description: f.description,
      category: f.category,
      tags: f.tags,
      typicalResources: f.typicalResources,
    })),
  });
});

/**
 * GET /functions/:id
 * Get details of a specific function
 */
router.get('/functions/:id', (req: Request, res: Response) => {
  const fn = catalogue.get(req.params.id);

  if (!fn) {
    res.status(404).json({
      success: false,
      error: `Function ${req.params.id} not found`,
    });
    return;
  }

  res.json({
    success: true,
    function: fn,
  });
});

/**
 * GET /functions/search
 * Search functions by query
 */
router.get('/functions/search', (req: Request, res: Response) => {
  const query = req.query.q as string;

  if (!query) {
    res.status(400).json({
      success: false,
      error: 'Missing query parameter: q',
    });
    return;
  }

  const results = catalogue.search(query);

  res.json({
    query,
    count: results.length,
    functions: results.map((f) => ({
      id: f.id,
      name: f.name,
      description: f.description,
      category: f.category,
    })),
  });
});

/**
 * GET /categories
 * List function categories
 */
router.get('/categories', (_req: Request, res: Response) => {
  const categories = catalogue.listCategories();

  res.json({
    categories,
  });
});

// =============================================================================
// Provider Endpoints
// =============================================================================

/**
 * GET /providers
 * List all registered providers
 */
router.get('/providers', (_req: Request, res: Response) => {
  const providers = providerRegistry.getAll();

  res.json({
    count: providers.length,
    providers: providers.map((p) => p.info),
  });
});

/**
 * GET /providers/:id
 * Get details of a specific provider
 */
router.get('/providers/:id', (req: Request, res: Response) => {
  const provider = providerRegistry.get(req.params.id);

  if (!provider) {
    res.status(404).json({
      success: false,
      error: `Provider ${req.params.id} not found`,
    });
    return;
  }

  res.json({
    success: true,
    provider: provider.info,
  });
});

/**
 * GET /providers/:id/health
 * Check provider health
 */
router.get('/providers/:id/health', async (req: Request, res: Response) => {
  const provider = providerRegistry.get(req.params.id);

  if (!provider) {
    res.status(404).json({
      success: false,
      error: `Provider ${req.params.id} not found`,
    });
    return;
  }

  const healthy = await provider.healthCheck();

  res.json({
    providerId: req.params.id,
    healthy,
    status: provider.info.status,
  });
});

// =============================================================================
// Utility Endpoints
// =============================================================================

/**
 * POST /quote
 * Get quotes without running a full auction (for preview/estimation)
 */
router.post('/quote', async (req: Request, res: Response) => {
  try {
    const body = ComputeSpecSchema.parse(req.body);

    const spec: ComputeSpec = {
      id: `quote_preview_${nanoid(10)}`,
      ...body,
    };

    const providers = providerRegistry.getForFunction(spec.function as FunctionRef);
    const quotes = await Promise.all(providers.map((p) => p.getQuote(spec)));

    const validQuotes = quotes.filter((q) => q !== null);

    res.json({
      count: validQuotes.length,
      quotes: validQuotes.sort((a, b) => a!.priceUsd - b!.priceUsd),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request body',
        details: error.errors,
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

/**
 * GET /health
 * System health check
 */
router.get('/health', (_req: Request, res: Response) => {
  const providers = providerRegistry.getAll();
  const healthy = providerRegistry.getHealthy();

  res.json({
    status: 'ok',
    providers: {
      total: providers.length,
      healthy: healthy.length,
    },
    functions: {
      total: catalogue.list().length,
    },
  });
});
