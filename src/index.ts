/**
 * Compute Auction System
 *
 * A marketplace for compute tasks that matches client preferences (price vs performance)
 * to available compute providers (AWS Lambda, Azure Functions, Cloudflare Workers, etc.)
 */

import express from 'express';
import { router } from './api/index.js';
import { providerRegistry } from './providers/provider.js';
import { createMockProviders } from './providers/mock-providers.js';

// Import catalogue to trigger registration of functions
import './catalogue/catalogue.js';

const PORT = process.env.PORT ?? 3000;

async function main() {
  const app = express();

  // Middleware
  app.use(express.json({ limit: '10mb' }));

  // Register mock providers
  console.log('Registering compute providers...');
  const providers = createMockProviders();
  providers.forEach((p) => {
    providerRegistry.register(p);
    console.log(`  ✓ ${p.info.name} (${p.info.id})`);
  });

  // Mount API routes
  app.use('/api', router);

  // Root endpoint
  app.get('/', (_req, res) => {
    res.json({
      name: 'Compute Auction System',
      version: '0.1.0',
      description:
        'Match compute tasks to providers based on price/performance preferences',
      endpoints: {
        health: 'GET /api/health',
        providers: 'GET /api/providers',
        functions: 'GET /api/functions',
        quote: 'POST /api/quote',
        auction: 'POST /api/auctions',
        compute: 'POST /api/compute',
      },
      docs: 'See README.md for API documentation',
    });
  });

  // Start server
  app.listen(PORT, () => {
    console.log(`\nCompute Auction System running on http://localhost:${PORT}`);
    console.log('\nEndpoints:');
    console.log(`  GET  /                    - API info`);
    console.log(`  GET  /api/health          - System health`);
    console.log(`  GET  /api/providers       - List providers`);
    console.log(`  GET  /api/functions       - List catalogue functions`);
    console.log(`  POST /api/quote           - Get quotes (preview)`);
    console.log(`  POST /api/auctions        - Run auction`);
    console.log(`  POST /api/compute         - Auction + execute`);
    console.log('');
  });
}

main().catch(console.error);

// Re-export public API for programmatic use
export * from './types.js';
export { runAuction, explainAuctionResult } from './auction/matcher.js';
export { executeAuctionResult, executeWithFallback, auctionAndExecute } from './auction/executor.js';
export { providerRegistry, type ComputeProvider } from './providers/provider.js';
export { catalogue } from './catalogue/index.js';
