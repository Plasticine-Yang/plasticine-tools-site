export const DIFF_SAMPLE_LEFT = JSON.stringify(
  {
    service: 'notification-gateway',
    env: 'staging',
    replicas: 2,
    timeoutMs: 3000,
    retry: {
      enabled: true,
      maxAttempts: 3,
      backoffMs: 500,
    },
    channels: [
      { id: 'email', provider: 'ses', rateLimit: 120, active: true },
      { id: 'sms', provider: 'twilio', rateLimit: 60, active: true },
      { id: 'webhook', provider: 'internal', rateLimit: 300, active: false },
    ],
    tags: ['v1', 'core', 'alerts'],
  },
  null,
  2,
)

export const DIFF_SAMPLE_RIGHT = JSON.stringify(
  {
    service: 'notification-gateway',
    env: 'production',
    replicas: 4,
    timeoutMs: 2500,
    retry: {
      enabled: true,
      maxAttempts: 5,
      backoffMs: 500,
      jitter: true,
    },
    channels: [
      { id: 'sms', provider: 'twilio', rateLimit: 80, active: true },
      { id: 'email', provider: 'ses', rateLimit: 120, active: true },
      { id: 'push', provider: 'apns', rateLimit: 500, active: true },
    ],
    tags: ['v2', 'core', 'alerts'],
  },
  null,
  2,
)
