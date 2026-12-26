// The proof, archive and offline copy all use the same typesetting.
const layouts = {
  broadsheet: { mast: 'blackletter', lead: 'split', columns: 3, ink: 'blue' },
  magazine: { mast: 'serif', lead: 'cover', columns: 2, ink: 'red' },
  comic: { mast: 'sans', lead: 'split', columns: 2, ink: 'blue' },
  brief: { mast: 'sans', lead: 'compact', columns: 1, ink: 'green' },
}

const desks = {
  ai: 'AI watch', world: 'World news', tech: 'Technology', science: 'Science',
  github: 'GitHub', slack: 'Slack', notion: 'Notion', calendar: 'Calendar', threads: 'Agent threads', other: 'Other',
}

const plates = {
  train: 'Train crossing an alpine viaduct',
  dish: 'Radio telescope under the stars',
  beacon: 'Lighthouse overlooking the sea',
}

const escapeText = value => String(value).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const dayLabel = (day, options) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', options)

function credit({ byline, source, url }) {
  const label = escapeText(byline || desks[source])
  return url ? `<a href="${escapeText(url)}" target="_blank" rel="noreferrer noopener">${label} <span aria-hidden="true">↗</span></a>` : label
}

function storyText(story) {
  const via = story.via ? ` via ${credit(story.via)}` : ''
  const date = story.date ? ` · ${dayLabel(story.date, { day: 'numeric', month: 'short' })}` : ''
  return `${story.text ? `<p>${escapeText(story.text)}</p>` : ''}
    ${story.note ? `<p class="angle">${escapeText(story.note)}</p>` : ''}
    <div class="credit">${credit(story)}${via}${date}</div>`
}

function sourceNotes(issue) {
  const missing = Object.values(issue.sources).filter(status => ['agent required', 'unavailable'].includes(status)).length
  const list = Object.entries({ ...issue.sources, ...issue.feeds }).map(([key, status]) =>
    `<div><dt>${escapeText(desks[key] || key)}</dt><dd>${escapeText(status)}</dd></div>`).join('')
  return `<details class="source-notes"><summary>Sources${missing ? ` · ${missing} not included` : ''}</summary>
    <dl>${list}</dl><p>Quiet means no fresh coverage. Unavailable sources could not be verified. Private sources need your agent.</p>
    <p>Printed ${escapeText(issue.printed.replace('T', ' '))} · Illustrations are editorial.</p></details>`
}

function paperPage(issue, images = {}) {
  const { title, layout, custom } = issue.paper
  const { mast, lead, columns, ink } = layout === 'custom' ? custom : layouts[layout]
  const date = dayLabel(issue.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const edition = issue.preview ? 'Advance edition' : issue.edition > 1 ? `Edition ${issue.edition}` : 'Daily edition'
  const size = title.length > 22 ? 'long' : title.length > 18 ? 'medium' : title.length < 11 ? 'short' : ''
  const masthead = `<h1 class="${size}" style="--letters:${title.length}">${escapeText(title)}</h1>
    <div class="folio"><span>No. ${String(issue.id).padStart(3, '0')}</span>
      <time datetime="${issue.day}">${date}</time><span>${edition}</span></div>`
  const advance = issue.preview ? `<p class="advance">A preview based on information available on ${dayLabel(issue.printed.slice(0, 10), { day: 'numeric', month: 'long' })}. Plans may change.</p>` : ''
  const notes = issue.sources ? sourceNotes(issue) : ''
  const section = s => escapeText(s.section || desks[s.source])
  const image = id => images[id] || `assets/${id}.webp`
  const headline = s => `<h2 class="${s.title.length > 72 ? 'long' : s.title.length > 40 ? 'medium' : ''}">${escapeText(s.title)}</h2>`

  if (layout === 'comic') {
    return `<article class="sheet comic ink-${ink}">
      <header>${masthead}</header>${advance}
      <div class="strip">${issue.stories.map((s, i) => `<article>
        <div class="scene"><img src="${image(`panel-${i + 1}`)}" alt="">${headline(s)}</div>
        <div class="caption"><div class="rubric"><b>${i + 1}</b>${section(s)}</div>${storyText(s)}</div>
      </article>`).join('')}</div>
      ${notes}
    </article>`
  }

  const magazine = layout === 'magazine'
  const plate = `<img class="plate" src="${image(magazine ? `cover-${issue.art}` : issue.art)}" alt="${plates[issue.art]}">`
  if (layout === 'brief') {
    return `<article class="sheet brief ${mast} ink-${ink}">
      <header>${plate}${masthead}</header>${advance}
      <div class="columns cols-1">${issue.stories.map((s, i) => `<article>
        <div class="rubric"><b>${String(i + 1).padStart(2, '0')}</b>${section(s)}</div>
        <div>${headline(s)}${storyText(s)}</div>
      </article>`).join('')}</div>
      ${notes}
    </article>`
  }

  const [top, ...more] = issue.stories
  const last = !magazine && more.length > columns && (columns === 1 || more.length % columns === 1) ? more.pop() : null
  const leadTitle = `<div class="rubric">${section(top)}</div>${headline(top)}`
  return `<article class="sheet ${layout} ${mast} ${lead} ink-${ink}">
    <header>${magazine ? `${plate}${masthead}<div class="cover-line">${leadTitle}</div>` : masthead}</header>
    ${advance}
    ${magazine ? `<div class="standfirst">${storyText(top)}</div>` : `<article class="feature">
      <div class="feature-text">${leadTitle}${storyText(top)}</div>${plate}
    </article>`}
    ${more.length ? `<section class="columns cols-${Math.min(columns, more.length)}" aria-label="More stories">
      ${more.map((s, i) => `<article>
        <div class="rubric">${columns === 1 ? `<b>${String(i + 1).padStart(2, '0')}</b>` : ''}${section(s)}</div>
        <div><h3>${escapeText(s.title)}</h3>${storyText(s)}</div>
      </article>`).join('')}
    </section>` : ''}
    ${last ? `<article class="postscript"><img src="${image('coffee')}" alt="">
      <div><div class="rubric">${section(last)}</div><h3>${escapeText(last.title)}</h3>${storyText(last)}</div>
    </article>` : ''}
    <div class="endmark" aria-hidden="true"><span>✦</span></div>
    ${notes}
  </article>`
}
