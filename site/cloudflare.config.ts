export default {
  worker: {
    name: 'dayprint',
    compatibilityDate: '2026-12-26',
    domains: ['dayprint.rickbooth.me'],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, traces: { enabled: true } },
  },
}
