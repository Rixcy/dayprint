import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import worker from './worker.js'

const endpoint = new URL('https://paper.example/mcp')
const noon = Date.parse('2026-04-17T12:00:00Z')

test('a filtered selection still prints the same public stories after the next refresh', async t => {
  let now = noon + 30 * 60000
  t.mock.method(Date, 'now', () => now)
  const storage = new Map(), edge = new Map()
  globalThis.caches = { default: {
    match: async key => edge.get(key)?.clone(),
    put: async (key, value) => { edge.set(key, value) },
  } }
  t.after(() => { delete globalThis.caches })
  const env = {
    WIRE: {
      get: async (key, type) => type === 'json' ? JSON.parse(storage.get(key) ?? 'null') : storage.get(key),
      put: async (key, value) => { storage.set(key, value) },
    },
    ASSETS: { fetch: async () => new Response(await readFile(new URL('./read.html', import.meta.url))) },
    LIMITER: { limit: async () => ({ success: true }) },
  }
  const fetch = (input, init) => worker.fetch(new Request(input, init), env, { waitUntil() {} })
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(endpoint, { fetch }))
  t.after(() => client.close())
  const call = (name, args = {}) => client.callTool({ name, arguments: args })
  assert.equal((await call('dayprint_headlines')).isError, true)

  // A public RSS story, two Atom releases and several entries that must not reach the reader.
  let lead = 'Railway reopens'
  t.mock.method(globalThis, 'fetch', async url => {
    if (new URL(url).hostname === 'github.com') {
      const entry = (version, hour) => `<entry><title>${version}</title><updated>2026-04-17T${hour}:00:00Z</updated>
        <link href="https://github.com/example/releases/${version}"/><content>&lt;li&gt;New tools&lt;/li&gt;</content></entry>`
      return new Response(`<feed>${entry('v1', '09')}${entry('v2', '10')}</feed>`)
    }
    const item = (link, day) => `<item><title>${lead}</title><link>${link}</link><pubDate>${day} Apr 2026 11:00:00 GMT</pubDate>
      <description><![CDATA[<p>Trains can now cross the viaduct in both directions. From Apr. 17 they wi…</p>]]></description></item>`
    return new Response(`<rss><channel>${item('https://news.un.org/rail', 17)}${item('https://news.un.org/rail', 17)}
      ${item('https://news.un.org/old', 9)}${item('https://news.un.org/future', 18)}
      ${item('https://news.un.org.example/other', 17)}${item('javascript:alert(1)', 17)}</channel></rss>`)
  })
  for (let minute = 0; minute < 30; minute += 5) {
    await worker.scheduled({ scheduledTime: noon + minute * 60000 }, env)
  }
  const { snapshot, headlines } = (await call('dayprint_headlines')).structuredContent
  assert.deepEqual(headlines.map(h => h.title), ['Railway reopens', 'Claude Code v2', 'Claude Code v1'])
  const filtered = await call('dayprint_headlines', { topics: ['ai'] })
  assert.deepEqual(filtered.structuredContent.headlines.map(h => h.id), [2, 3])

  lead = 'A later headline'
  await worker.scheduled({ scheduledTime: now }, env)
  edge.clear()
  assert.equal((await call('dayprint_headlines')).structuredContent.headlines[0].title, lead)
  const input = { snapshot, ids: [3, 1], layout: 'comic' }
  const paper = await call('print_dayprint', input)
  const link = `https://paper.example/read#${snapshot}/comic/3,1`
  assert.equal(paper.structuredContent.url, link)
  assert.ok(paper.content[0].text.includes(link))
  const { tools } = await client.listTools()
  const uri = tools.find(tool => tool.name === 'print_dayprint')._meta.ui.resourceUri
  const { contents: [resource] } = await client.readResource({ uri })
  assert.equal(resource.mimeType, 'text/html;profile=mcp-app')
  assert.deepEqual(resource._meta.ui.csp.resourceDomains, [endpoint.origin])

  storage.clear() // A warm edge can still serve the same issue without its backing store.
  const url = new URL(`/wire/${snapshot}`, endpoint)
  const wire = await fetch(url)
  assert.match(wire.headers.get('Cache-Control'), /immutable/)
  const { stories } = await wire.json()
  assert.deepEqual(input.ids.map(id => stories[id - 1].title), ['Claude Code v1', 'Railway reopens'])
  assert.equal(stories[0].text, 'Trains can now cross the viaduct in both directions.')
  for (const invalid of [{ ids: [3, 3] }, { ids: [4] }, { ids: [] }, { layout: 'custom' }, { url: 'https://example.org' }]) {
    assert.equal((await call('print_dayprint', { ...input, ...invalid })).isError, true)
  }
  assert.equal((await call('dayprint_headlines', { topics: ['slack'] })).isError, true)
  now = (Number(snapshot) + 7 * 86400) * 1000
  assert.equal((await fetch(url)).status, 404)
  assert.equal((await call('print_dayprint', input)).isError, true)
})

test('the public Worker limits requests and exposes no local reader API', async () => {
  const env = { LIMITER: { limit: async () => ({ success: true }) } }
  const post = (body, origin = endpoint.origin) => worker.fetch(new Request(endpoint, {
    method: 'POST', body, headers: { origin, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
  }), env)
  assert.equal((await post('{}', 'https://other.example')).status, 403)
  assert.equal((await post('x'.repeat(16385))).status, 413)
  assert.equal((await worker.fetch(new Request(new URL('/api/state', endpoint)), env)).status, 404)
  env.LIMITER.limit = async () => ({ success: false })
  assert.equal((await post('{}')).status, 429)
})
