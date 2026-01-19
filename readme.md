# Compute Auction System

A marketplace for serverless compute that matches tasks to providers based on price/performance preferences.

## Concept

Clients submit compute specifications with:
- **Resource requirements**: CPU, memory, duration, GPU needs
- **Preference weighting**: 0 = cheapest price, 1 = fastest performance, or anywhere between

The system collects quotes from multiple providers (AWS Lambda, Azure Functions, Cloudflare Workers, GCP, GPU providers), scores them using multi-objective optimization, and executes on the best match.

## Quick Start

```bash
npm install
npm run dev
```

## API

### Run an Auction

```bash
curl -X POST http://localhost:3000/api/auctions \
  -H "Content-Type: application/json" \
  -d '{
    "function": {
      "type": "catalogue",
      "functionId": "llm.completion.claude"
    },
    "input": {
      "prompt": "Hello, world!"
    },
    "resources": {
      "estimatedDurationMs": 2000,
      "memoryMb": 256
    },
    "preference": 0.5
  }'
```

### Auction + Execute in One Call

```bash
curl -X POST http://localhost:3000/api/compute \
  -H "Content-Type: application/json" \
  -d '{
    "function": {
      "type": "catalogue",
      "functionId": "geo.sensing.optical"
    },
    "input": {
      "latitude": 37.7749,
      "longitude": -122.4194,
      "bands": ["red", "green", "blue"]
    },
    "resources": {
      "estimatedDurationMs": 5000,
      "memoryMb": 512
    },
    "preference": 0.3
  }'
```

### Get Price Quotes (Preview)

```bash
curl -X POST http://localhost:3000/api/quote \
  -H "Content-Type: application/json" \
  -d '{
    "function": { "type": "catalogue", "functionId": "llm.embedding" },
    "input": { "text": "test" },
    "resources": { "estimatedDurationMs": 500, "memoryMb": 64 },
    "preference": 0
  }'
```

### List Available Functions

```bash
curl http://localhost:3000/api/functions
```

### List Providers

```bash
curl http://localhost:3000/api/providers
```

## Preference Weighting

The `preference` parameter controls the price/performance trade-off:

| Value | Behavior |
|-------|----------|
| 0.0 | Optimize purely for cheapest price |
| 0.3 | Mostly price-focused |
| 0.5 | Balanced |
| 0.7 | Mostly performance-focused |
| 1.0 | Optimize purely for fastest execution |

## Function Catalogue

Pre-built functions available:

**AI/LLM**
- `llm.completion.gpt4` - GPT-4 completions
- `llm.completion.claude` - Claude completions
- `llm.embedding` - Text embeddings

**AI/Vision**
- `vision.ocr` - OCR text extraction
- `vision.classify` - Image classification

**Geo/Sensing**
- `geo.sensing.optical` - Satellite imagery
- `geo.sensing.ndvi` - Vegetation index
- `geo.geocode` - Geocoding

**Data**
- `data.transform.json` - JSON transformation
- `data.fetch.http` - HTTP fetching

**Media**
- `media.image.resize` - Image resizing
- `media.pdf.extract` - PDF text extraction

**Crypto**
- `crypto.hash` - Cryptographic hashing

## Providers

Mock implementations included for:
- AWS Lambda
- Azure Functions
- Cloudflare Workers
- Google Cloud Functions
- GPU Compute (Modal-style)

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌────────────────┐
│   Client    │────▶│   Auction    │────▶│   Providers    │
│             │     │   Matcher    │     │ (AWS, Azure..) │
└─────────────┘     └──────────────┘     └────────────────┘
                           │
                           ▼
                    ┌──────────────┐
                    │   Function   │
                    │  Catalogue   │
                    └──────────────┘
```

## Programmatic Usage

```typescript
import { runAuction, executeAuctionResult, catalogue } from 'compute-auction';

// Run auction
const result = await runAuction({
  id: 'my-task',
  function: { type: 'catalogue', functionId: 'llm.completion.claude' },
  input: { prompt: 'Hello!' },
  resources: { estimatedDurationMs: 2000, memoryMb: 256 },
  preference: 0.5,
});

// Execute on winner
const execution = await executeAuctionResult(result);
console.log(execution.output);
```

## License

MIT
