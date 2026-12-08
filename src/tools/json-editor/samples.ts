export const SAMPLE_LEFT = JSON.stringify(
  {
    service: 'edge-router',
    version: '2.4.0',
    updatedAt: 1764518400000,
    features: {
      compression: true,
      requestLog: true,
      maxRetries: 3,
    },
    endpoints: [
      { id: 'api-core', host: 'api.example.com', timeoutMs: 3000, enabled: true },
      { id: 'api-cdn', host: 'cdn.example.com', timeoutMs: 1500, enabled: true },
      { id: 'api-canary', host: 'canary.example.com', timeoutMs: 5000, enabled: false },
    ],
    owner: {
      team: 'platform-net',
      oncall: 'oncall-net@example.com',
      regions: ['cn-north-1', 'ap-southeast-1', 'us-west-2'],
    },
  },
  null,
  2,
)

export const SAMPLE_RIGHT = JSON.stringify(
  {
    service: 'edge-router',
    version: '2.5.0',
    updatedAt: 1767225600000,
    features: {
      compression: true,
      requestLog: false,
      maxRetries: 5,
      circuitBreaker: true,
    },
    endpoints: [
      { id: 'api-core', host: 'api.example.com', timeoutMs: 2500, enabled: true },
      { id: 'api-cdn', host: 'cdn.example.com', timeoutMs: 1500, enabled: true },
      { id: 'api-edge', host: 'edge.example.com', timeoutMs: 1200, enabled: true },
    ],
    owner: {
      team: 'platform-net',
      oncall: 'sre-edge@example.com',
      regions: ['cn-north-1', 'ap-southeast-1', 'eu-central-1'],
    },
  },
  null,
  2,
)
