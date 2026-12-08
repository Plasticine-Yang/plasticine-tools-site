export const SAMPLE_LEFT = JSON.stringify(
  {
    app: 'Plasticine Workspace',
    version: '2.4.0',
    updatedAt: 1764518400000,
    features: {
      darkMode: true,
      autoSave: true,
      maxHistory: 50,
    },
    endpoints: [
      { id: 'api-core', host: 'api.example.com', timeoutMs: 3000, enabled: true },
      { id: 'api-cdn', host: 'cdn.example.com', timeoutMs: 1500, enabled: true },
      { id: 'api-beta', host: 'beta.example.com', timeoutMs: 5000, enabled: false },
    ],
    maintainer: {
      name: 'Alex Chen',
      role: 'Frontend Engineer',
      tags: ['typescript', 'react', 'design-system'],
    },
  },
  null,
  2,
)

export const SAMPLE_RIGHT = JSON.stringify(
  {
    app: 'Plasticine Workspace',
    version: '2.5.0',
    updatedAt: 1767225600000,
    features: {
      darkMode: true,
      autoSave: false,
      maxHistory: 100,
      shortcuts: true,
    },
    endpoints: [
      { id: 'api-core', host: 'api.example.com', timeoutMs: 2500, enabled: true },
      { id: 'api-cdn', host: 'cdn.example.com', timeoutMs: 1500, enabled: true },
      { id: 'api-edge', host: 'edge.example.com', timeoutMs: 1200, enabled: true },
    ],
    maintainer: {
      name: 'Alex Chen',
      role: 'Staff Engineer',
      tags: ['typescript', 'react', 'webgl'],
    },
  },
  null,
  2,
)
