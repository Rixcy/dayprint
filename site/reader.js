import { papers } from './editions.js'

// In MCP Apps the document itself lives on the chat's sandbox origin.
const origin = new URL(import.meta.url).origin
const notice = document.querySelector('#notice')
const reading = document.querySelector('.reading')
const open = document.querySelector('#open')
const print = document.querySelector('#reader button')
const embedded = document.body.hasAttribute('data-app')

async function show(hash) {
  reading.replaceChildren()
  open.hidden = print.hidden = true
  notice.textContent = 'Opening your paper…'
  const match = hash.match(/^#(\d{10})\/([a-z]+)\/([1-9]\d?(?:,[1-9]\d?){0,9})$/)
  if (!match || !Object.hasOwn(papers, match[2])) {
    notice.textContent = 'This link is incomplete. Open the full link from your Dayprint chat, including the part after #.'
    return
  }
  const [, snapshot, layout, order] = match
  const ids = order.split(',').map(Number)
  const expires = new Date((Number(snapshot) + 7 * 86400) * 1000)
  if (expires <= new Date()) {
    notice.textContent = 'This edition has expired. Ask your chat to print a fresh Dayprint.'
    return
  }
  try {
    const response = await fetch(`${origin}/wire/${snapshot}`, { credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!response.ok) throw new Error()
    const wire = await response.json()
    if (wire.snapshot !== snapshot || new Set(ids).size !== ids.length || ids.some(id => !wire.stories[id - 1])) {
      notice.textContent = 'These headlines don’t match this edition. Check the link in your chat.'
      return
    }
    const stories = ids.map(id => {
      const story = wire.stories[id - 1]
      return { ...story, date: story.published.slice(0, 10) }
    })
    const { day } = wire
    const { title, art } = papers[layout]
    const id = (Date.parse(day) - Date.UTC(Number(day.slice(0, 4)), 0, 0)) / 86400000
    const page = document.createElement('template')
    page.innerHTML = paperPage({ paper: { title, layout }, day, id, art, stories })
    for (const img of page.content.querySelectorAll('img')) img.src = `${origin}/${img.getAttribute('src')}`
    reading.replaceChildren(page.content)
    document.title = `${title} · ${day} · Dayprint`
    notice.textContent = `Public edition · Link expires ${expires.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`
    print.hidden = embedded
    open.hidden = !embedded
    open.href = `${origin}/read${hash}`
  } catch {
    notice.textContent = 'We couldn’t load this edition. Try the link again in a minute.'
  }
}

if (embedded) {
  try {
    const { App } = await import('./mcp-app.js')
    const app = new App({ name: 'Dayprint', version: '1.0.0' }, {})
    app.ontoolresult = result => {
      if (result.isError || !result.structuredContent?.url) {
        notice.textContent = 'No paper to show. Check the selection in your chat.'
        return
      }
      show(new URL(result.structuredContent.url).hash)
    }
    document.addEventListener('click', async event => {
      const link = event.target.closest('a[href]')
      if (!link) return
      event.preventDefault()
      try {
        if (!(await app.openLink({ url: link.href })).isError) return
      } catch { /* Hosts can decline external links. */ }
      notice.textContent = 'Open the Dayprint link in your chat to read in a browser.'
    })
    await app.connect()
  } catch {
    notice.textContent = 'Open the Dayprint link in your chat to read in a browser.'
  }
} else {
  print.onclick = () => window.print()
  window.onhashchange = () => location.reload()
  show(location.hash)
}
