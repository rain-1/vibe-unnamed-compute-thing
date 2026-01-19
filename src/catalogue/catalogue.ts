/**
 * Function Catalogue
 *
 * Registry of pre-built compute functions that can be invoked through the auction system.
 * Think of this as a marketplace of capabilities: LLM completions, data transformations,
 * remote sensing, media processing, etc.
 */

import type { CatalogueFunction, FunctionCategory, ResourceRequirements } from '../types.js';

/** In-memory catalogue storage */
class FunctionCatalogue {
  private functions: Map<string, CatalogueFunction> = new Map();

  register(fn: CatalogueFunction): void {
    this.functions.set(fn.id, fn);
  }

  get(id: string): CatalogueFunction | undefined {
    return this.functions.get(id);
  }

  getByCategory(category: FunctionCategory): CatalogueFunction[] {
    return Array.from(this.functions.values()).filter((f) => f.category === category);
  }

  search(query: string): CatalogueFunction[] {
    const lowerQuery = query.toLowerCase();
    return Array.from(this.functions.values()).filter(
      (f) =>
        f.name.toLowerCase().includes(lowerQuery) ||
        f.description.toLowerCase().includes(lowerQuery) ||
        f.tags.some((t) => t.toLowerCase().includes(lowerQuery))
    );
  }

  list(): CatalogueFunction[] {
    return Array.from(this.functions.values());
  }

  listCategories(): { category: FunctionCategory; count: number }[] {
    const counts = new Map<FunctionCategory, number>();

    for (const fn of this.functions.values()) {
      counts.set(fn.category, (counts.get(fn.category) ?? 0) + 1);
    }

    return Array.from(counts.entries()).map(([category, count]) => ({
      category,
      count,
    }));
  }
}

export const catalogue = new FunctionCatalogue();

/**
 * Helper to create resource requirements with sensible defaults
 */
function resources(
  partial: Partial<ResourceRequirements> & { estimatedDurationMs: number }
): ResourceRequirements {
  return {
    memoryMb: 256,
    ...partial,
  };
}

// =============================================================================
// Pre-built Functions
// =============================================================================

// --- AI/LLM Functions ---

catalogue.register({
  id: 'llm.completion.gpt4',
  name: 'GPT-4 Completion',
  description:
    'Generate text completions using OpenAI GPT-4. Supports system prompts, temperature control, and structured output.',
  category: 'ai/llm',
  inputSchema: {
    type: 'object',
    properties: {
      prompt: { type: 'string', description: 'The user prompt' },
      systemPrompt: { type: 'string', description: 'Optional system prompt' },
      temperature: { type: 'number', minimum: 0, maximum: 2, default: 0.7 },
      maxTokens: { type: 'number', default: 1000 },
    },
    required: ['prompt'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      completion: { type: 'string' },
      usage: {
        type: 'object',
        properties: {
          promptTokens: { type: 'number' },
          completionTokens: { type: 'number' },
        },
      },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 3000,
    memoryMb: 128,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://llm.completion.gpt4@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['llm', 'gpt4', 'openai', 'text-generation', 'chat'],
});

catalogue.register({
  id: 'llm.completion.claude',
  name: 'Claude Completion',
  description:
    'Generate text completions using Anthropic Claude. Excellent for analysis, coding, and nuanced responses.',
  category: 'ai/llm',
  inputSchema: {
    type: 'object',
    properties: {
      prompt: { type: 'string' },
      systemPrompt: { type: 'string' },
      model: {
        type: 'string',
        enum: ['claude-3-opus', 'claude-3-sonnet', 'claude-3-haiku'],
        default: 'claude-3-sonnet',
      },
      maxTokens: { type: 'number', default: 1000 },
    },
    required: ['prompt'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      completion: { type: 'string' },
      stopReason: { type: 'string' },
      usage: { type: 'object' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 2500,
    memoryMb: 128,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://llm.completion.claude@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['llm', 'claude', 'anthropic', 'text-generation', 'chat'],
});

catalogue.register({
  id: 'llm.embedding',
  name: 'Text Embedding',
  description: 'Generate vector embeddings for text using OpenAI or open-source models.',
  category: 'ai/llm',
  inputSchema: {
    type: 'object',
    properties: {
      text: { type: 'string' },
      model: {
        type: 'string',
        enum: ['text-embedding-3-small', 'text-embedding-3-large'],
        default: 'text-embedding-3-small',
      },
    },
    required: ['text'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      embedding: { type: 'array', items: { type: 'number' } },
      dimensions: { type: 'number' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 500,
    memoryMb: 64,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://llm.embedding@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['embedding', 'vectors', 'semantic-search', 'rag'],
});

// --- AI/Vision Functions ---

catalogue.register({
  id: 'vision.ocr',
  name: 'OCR Text Extraction',
  description: 'Extract text from images using advanced OCR. Supports multiple languages.',
  category: 'ai/vision',
  inputSchema: {
    type: 'object',
    properties: {
      imageUrl: { type: 'string', format: 'uri' },
      imageBase64: { type: 'string' },
      languages: { type: 'array', items: { type: 'string' }, default: ['en'] },
    },
  },
  outputSchema: {
    type: 'object',
    properties: {
      text: { type: 'string' },
      blocks: { type: 'array' },
      confidence: { type: 'number' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 2000,
    memoryMb: 512,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'python3.11',
      codeRef: 'catalogue://vision.ocr@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['ocr', 'image', 'text-extraction', 'document'],
});

catalogue.register({
  id: 'vision.classify',
  name: 'Image Classification',
  description: 'Classify images into categories using pre-trained or custom models.',
  category: 'ai/vision',
  inputSchema: {
    type: 'object',
    properties: {
      imageUrl: { type: 'string', format: 'uri' },
      imageBase64: { type: 'string' },
      topK: { type: 'number', default: 5 },
    },
  },
  outputSchema: {
    type: 'object',
    properties: {
      classifications: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            confidence: { type: 'number' },
          },
        },
      },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 1500,
    memoryMb: 1024,
    gpu: { type: 'any' },
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'python3.11',
      codeRef: 'catalogue://vision.classify@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['classification', 'image', 'computer-vision', 'ml'],
});

// --- Geo/Sensing Functions ---

catalogue.register({
  id: 'geo.sensing.optical',
  name: 'Optical Band Remote Sensing',
  description:
    'Retrieve optical band satellite imagery for specified coordinates. Returns RGB, NIR, and other bands.',
  category: 'geo/sensing',
  inputSchema: {
    type: 'object',
    properties: {
      latitude: { type: 'number', minimum: -90, maximum: 90 },
      longitude: { type: 'number', minimum: -180, maximum: 180 },
      bands: {
        type: 'array',
        items: { type: 'string', enum: ['red', 'green', 'blue', 'nir', 'swir'] },
        default: ['red', 'green', 'blue'],
      },
      resolution: { type: 'number', description: 'Meters per pixel', default: 10 },
      dateRange: {
        type: 'object',
        properties: {
          start: { type: 'string', format: 'date' },
          end: { type: 'string', format: 'date' },
        },
      },
      cloudCoverMax: { type: 'number', minimum: 0, maximum: 100, default: 20 },
    },
    required: ['latitude', 'longitude'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      imageUrl: { type: 'string' },
      metadata: {
        type: 'object',
        properties: {
          captureDate: { type: 'string' },
          satellite: { type: 'string' },
          cloudCover: { type: 'number' },
          bounds: { type: 'object' },
        },
      },
      bands: { type: 'object' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 5000,
    memoryMb: 512,
    networkEgressMb: 50,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'python3.11',
      codeRef: 'catalogue://geo.sensing.optical@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['satellite', 'imagery', 'remote-sensing', 'geospatial', 'sentinel', 'landsat'],
});

catalogue.register({
  id: 'geo.sensing.ndvi',
  name: 'NDVI Vegetation Index',
  description:
    'Calculate Normalized Difference Vegetation Index from satellite imagery. Useful for agriculture and environmental monitoring.',
  category: 'geo/sensing',
  inputSchema: {
    type: 'object',
    properties: {
      latitude: { type: 'number' },
      longitude: { type: 'number' },
      radius: { type: 'number', description: 'Area radius in meters', default: 1000 },
      dateRange: { type: 'object' },
    },
    required: ['latitude', 'longitude'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      ndviMean: { type: 'number' },
      ndviMin: { type: 'number' },
      ndviMax: { type: 'number' },
      heatmapUrl: { type: 'string' },
      healthAssessment: { type: 'string' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 8000,
    memoryMb: 1024,
    networkEgressMb: 20,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'python3.11',
      codeRef: 'catalogue://geo.sensing.ndvi@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['ndvi', 'vegetation', 'agriculture', 'environmental', 'geospatial'],
});

catalogue.register({
  id: 'geo.geocode',
  name: 'Geocoding',
  description: 'Convert addresses to coordinates or coordinates to addresses.',
  category: 'geo/mapping',
  inputSchema: {
    type: 'object',
    properties: {
      address: { type: 'string' },
      latitude: { type: 'number' },
      longitude: { type: 'number' },
      mode: { type: 'string', enum: ['forward', 'reverse'], default: 'forward' },
    },
  },
  outputSchema: {
    type: 'object',
    properties: {
      latitude: { type: 'number' },
      longitude: { type: 'number' },
      formattedAddress: { type: 'string' },
      components: { type: 'object' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 200,
    memoryMb: 64,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://geo.geocode@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['geocoding', 'address', 'coordinates', 'location'],
});

// --- Data Transform Functions ---

catalogue.register({
  id: 'data.transform.json',
  name: 'JSON Transform',
  description: 'Transform JSON data using JSONata or JMESPath expressions.',
  category: 'data/transform',
  inputSchema: {
    type: 'object',
    properties: {
      data: { type: 'object' },
      expression: { type: 'string' },
      language: { type: 'string', enum: ['jsonata', 'jmespath'], default: 'jsonata' },
    },
    required: ['data', 'expression'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      result: {},
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 100,
    memoryMb: 128,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://data.transform.json@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['json', 'transform', 'etl', 'data-processing'],
});

catalogue.register({
  id: 'data.fetch.http',
  name: 'HTTP Fetch',
  description: 'Fetch data from HTTP endpoints with retry, auth, and transformation support.',
  category: 'data/fetch',
  inputSchema: {
    type: 'object',
    properties: {
      url: { type: 'string', format: 'uri' },
      method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'], default: 'GET' },
      headers: { type: 'object' },
      body: {},
      retries: { type: 'number', default: 3 },
    },
    required: ['url'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      status: { type: 'number' },
      headers: { type: 'object' },
      body: {},
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 1000,
    memoryMb: 128,
    networkEgressMb: 10,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://data.fetch.http@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['http', 'fetch', 'api', 'webhook'],
});

// --- Media Functions ---

catalogue.register({
  id: 'media.image.resize',
  name: 'Image Resize',
  description: 'Resize images with various algorithms and output formats.',
  category: 'media/image',
  inputSchema: {
    type: 'object',
    properties: {
      imageUrl: { type: 'string' },
      imageBase64: { type: 'string' },
      width: { type: 'number' },
      height: { type: 'number' },
      fit: { type: 'string', enum: ['cover', 'contain', 'fill', 'inside', 'outside'] },
      format: { type: 'string', enum: ['jpeg', 'png', 'webp', 'avif'] },
      quality: { type: 'number', minimum: 1, maximum: 100 },
    },
    required: ['width'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      imageBase64: { type: 'string' },
      imageUrl: { type: 'string' },
      width: { type: 'number' },
      height: { type: 'number' },
      format: { type: 'string' },
      sizeBytes: { type: 'number' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 500,
    memoryMb: 256,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://media.image.resize@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['image', 'resize', 'thumbnail', 'processing'],
});

catalogue.register({
  id: 'media.pdf.extract',
  name: 'PDF Text Extraction',
  description: 'Extract text and metadata from PDF documents.',
  category: 'media/image',
  inputSchema: {
    type: 'object',
    properties: {
      pdfUrl: { type: 'string' },
      pdfBase64: { type: 'string' },
      pages: { type: 'array', items: { type: 'number' } },
    },
  },
  outputSchema: {
    type: 'object',
    properties: {
      text: { type: 'string' },
      pages: { type: 'array' },
      metadata: { type: 'object' },
      pageCount: { type: 'number' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 2000,
    memoryMb: 512,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'python3.11',
      codeRef: 'catalogue://media.pdf.extract@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['pdf', 'text-extraction', 'document', 'parsing'],
});

// --- Crypto Functions ---

catalogue.register({
  id: 'crypto.hash',
  name: 'Cryptographic Hash',
  description: 'Generate cryptographic hashes (SHA-256, SHA-512, etc.) for data.',
  category: 'crypto',
  inputSchema: {
    type: 'object',
    properties: {
      data: { type: 'string' },
      algorithm: {
        type: 'string',
        enum: ['sha256', 'sha512', 'sha3-256', 'blake3'],
        default: 'sha256',
      },
      encoding: { type: 'string', enum: ['hex', 'base64'], default: 'hex' },
    },
    required: ['data'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      hash: { type: 'string' },
      algorithm: { type: 'string' },
    },
  },
  typicalResources: resources({
    estimatedDurationMs: 50,
    memoryMb: 64,
  }),
  versions: [
    {
      version: '1.0.0',
      runtime: 'nodejs20',
      codeRef: 'catalogue://crypto.hash@1.0.0',
      deployments: [],
      createdAt: '2024-01-01T00:00:00Z',
    },
  ],
  tags: ['hash', 'cryptography', 'security', 'checksum'],
});
