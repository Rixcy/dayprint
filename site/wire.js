import { DomUtils, parseDocument, parseFeed } from 'htmlparser2'

// Only the cron handler contacts publishers. One feed per five-minute slot.
const feeds = [
  ['world', 'UN News', 'https://news.un.org/feed/subscribe/en/news/all/rss.xml'],
  ['ai', 'OpenAI', 'https://openai.com/news/rss.xml'],
  ['science', 'NASA', 'https://www.nasa.gov/news-release/feed/'],
  ['tech', 'GitHub Changelog', 'https://blog.github.com/changelog/feed/'],
  ['ai', 'Google', 'https://blog.google/products-and-platforms/products/gemini/rss/'],
  ['ai', 'Claude Code', 'https://github.com/anthropics/claude-code/releases.atom'],
]
export const topics = [...new Set(feeds.map(([topic]) => topic))]
export const week = 7 * 86400

function plain(html, limit) {
  const text = DomUtils.textContent(parseDocument(html.slice(0, 4096))).replace(/\s+/g, ' ').trim()
  if (text.length <= limit && !text.endsWith('…')) return text
  // Keep complete sentences in cut-off teasers without stopping halfway through dates like Dec. 17.
  const excerpt = text.slice(0, limit - 1).replace(/\s+\S*$/, '')
  return excerpt.match(/^(.{35,}[.!?][”’"]?)(?=\s+[A-Z“‘"]|$)/)?.[1] || `${excerpt}…`
}

async function readFeed([source, byline, url], now) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Dayprint/1.0 (+https://dayprint.rickbooth.me)' },
    redirect: 'error', signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)

  // Some feeds include years of history. Never parse a partial last entry.
  const decoder = new TextDecoder()
  const closingTag = /<\/(?:item|entry)>/g
  let xml = '', remaining = 256 * 1024, end = 0, count = 0
  for await (const chunk of response.body) {
    xml += decoder.decode(chunk.subarray(0, remaining), { stream: true })
    remaining -= chunk.byteLength
    closingTag.lastIndex = end
    while (count < 8 && closingTag.test(xml)) {
      end = closingTag.lastIndex
      count++
    }
    if (remaining <= 0 || count === 8) break
  }
  if (!count) throw new Error('No complete RSS or Atom entries')
  const feed = parseFeed(xml.slice(0, end))
  if (!feed?.items.length) throw new Error('Unreadable feed')

  const hosts = [new URL(url).host]
  if (byline === 'NASA') hosts.push('science.nasa.gov')
  const stories = []
  for (const item of feed.items) {
    if (!(item.pubDate <= now && item.pubDate > now - week * 1000)) continue
    if (!item.link || item.link.length > 2048 || !URL.canParse(item.link)) continue
    const link = new URL(item.link)
    if (link.protocol !== 'https:' || link.username || link.password || !hosts.includes(link.host)) continue
    if (stories.some(story => story.url === link.href)) continue

    const title = plain(item.title || '', 138)
    const body = (item.description || '').slice(0, 4096)
    const first = body.match(/<(?:li|p)\b[^>]*>(.*?)<\/(?:li|p)>/is)
    const text = plain(first?.[1] || body, 260)
    // Skip navigation menus, empty list introductions and boilerplate release notes.
    if (!title || !text || text.endsWith(':') || title.startsWith('APOD:') || text === 'Bug fixes and reliability improvements') continue
    stories.push({
      source, byline, url: link.href, published: item.pubDate.toISOString(),
      title: byline === 'Claude Code' ? `Claude Code ${title}` : title, text,
    })
    if (stories.length === 5) break
  }
  return stories
}

export async function scheduled({ scheduledTime }, { WIRE }) {
  const slot = Math.floor(scheduledTime / 300000)
  const feed = feeds[slot % feeds.length]
  const previous = await WIRE.get('latest', 'json')
  const snapshot = String(slot * 300)
  if (previous && previous.snapshot >= snapshot) return

  let fresh
  try {
    fresh = await readFeed(feed, scheduledTime)
  } catch (error) {
    console.warn({ publisher: feed[1], error: error.message })
    return
  }
  const stories = (previous?.stories ?? []).filter(story =>
    story.byline !== feed[1] && Date.parse(story.published) > scheduledTime - week * 1000)
  stories.push(...fresh)
  stories.sort((a, b) => Date.parse(b.published) - Date.parse(a.published) || (a.url < b.url ? -1 : 1))
  const day = new Date(scheduledTime).toISOString().slice(0, 10)
  if (previous?.day === day && JSON.stringify(previous.stories) === JSON.stringify(stories)) return

  // Publish the immutable issue first. Never point a reader at a different set of IDs.
  const expiration = Number(snapshot) + week
  const data = JSON.stringify({ snapshot, day, stories })
  await WIRE.put(snapshot, data, { expiration })
  await WIRE.put('latest', data, { expiration })
}
