import { bindings, defineConfig, triggers } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'dayprint',
    entrypoint: './worker.js',
    compatibilityDate: '2026-12-26',
    domains: ['dayprint.rickbooth.me'],
    workersDev: false,
    previewUrls: false,
    env: {
      ASSETS: bindings.assets(),
      WIRE: bindings.kv(),
      LIMITER: bindings.rateLimit({ namespace: '31415', simple: { limit: 120, period: 60 } }),
    },
    triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
    observability: { enabled: true, traces: { enabled: true } },
  },
})
