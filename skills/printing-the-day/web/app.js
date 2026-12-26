const $ = selector => document.querySelector(selector)
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`
const form = $('#wizard')
const fields = form.elements
const scopes = {
  github: 'e.g. my pull requests in org/app',
  slack: 'e.g. #design and #release',
  notion: 'e.g. the Roadmap page',
  calendar: 'e.g. my Work calendar',
  threads: 'e.g. my threads in the web project',
  other: 'e.g. Linear issues assigned to me',
}
const actions = {
  update: ['Update today’s paper', 'Replace the latest edition for today.', 'Update my latest Dayprint for today.'],
  new: ['Another edition', 'Keep today’s paper and print a new one.', 'Print a separate new Dayprint for today.'],
  tomorrow: ['Tomorrow’s preview', 'Use only what’s known now.', 'Print a Dayprint preview for tomorrow.'],
  today: ['Today’s paper', 'Print the first edition for today.', 'Print my Dayprint for today.'],
}

let state, part, design, current, proof, sample = 0

async function api(path, body) {
  const response = await fetch(`/api/${path}`, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {})
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function settings() {
  const sources = {}
  for (const input of form.querySelectorAll('[name=source]:checked')) {
    sources[input.value] = $(`#scope-${input.value}`)?.value.trim() || ''
  }
  return {
    layout: part === 'custom' ? 'custom' : fields.layout.value,
    custom: part === 'custom' ? {
      lead: fields.lead.value, mast: fields.mast.value, ink: fields.ink.value, columns: Number(fields.columns.value),
    } : design,
    title: $('#paper-title').value.trim(), focus: $('#focus').value.trim(),
    timezone: $('#zone').value, window: fields.window.value, sources,
  }
}

// Fictional proofs live only in the browser. They cannot enter the archive.
const firstSample = () => ({ magazine: 1, brief: 2 })[fields.layout.value] || 0

async function preview() {
  const paper = settings()
  if (!paper.title) paper.title = 'The Daily Dispatch'
  const leads = [
    { art: 'train', section: 'On the move', title: 'The return of the night train',
      text: 'From the Alps to the Adriatic, a new generation of sleeper trains is putting the romance back into rail travel.', byline: 'The travel desk' },
    { art: 'dish', section: 'Discovery', title: 'Listening for the first stars',
      text: 'In a quiet valley, a new array of radio dishes is tuning in to the earliest days of the universe.', byline: 'Science weekly' },
    { art: 'beacon', section: 'Field notes', title: 'A new life for the last lighthouse',
      text: 'On a remote stretch of coast, the old keeper’s cottage is opening its doors to a new crew of ocean scientists.', byline: 'The coastal review' },
  ]
  const briefs = [
    { section: 'Your desk', title: 'One last fix before launch',
      text: 'The search redesign is ready. A small keyboard fix made it into the final build, with one review left to go.', byline: 'GitHub' },
    { section: 'AI watch', title: 'Small models find their voice',
      text: 'A new wave of speech models runs entirely on a phone, even when the nearest cell tower is miles away.', byline: 'The research desk' },
    { section: 'In the world', title: 'A river sees daylight again',
      text: 'After a century beneath the streets, a city’s forgotten waterway flows through a new public park.', byline: 'City journal' },
  ]
  const last = { section: 'One for later', title: 'The quiet art of doing one thing',
    text: 'A short read on why the best ideas often arrive in the minutes between tasks.', byline: 'The reading list' }
  const layout = paper.layout === 'custom' ? paper.custom : layouts[paper.layout]
  const lead = leads[sample]
  const count = layout.columns === 3 ? 3 : 2
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: paper.timezone })
  const next = $('#proof').cloneNode(false)
  next.innerHTML = paperPage({ paper, id: sample + 1, day, edition: 1, art: lead.art,
    stories: [lead, ...briefs.slice(0, count), last] })
  // Keep the last page in view while the art decodes. A faster click supersedes this proof.
  proof = next
  await Promise.allSettled(Array.from(next.querySelectorAll('img'), image => image.decode()))
  if (proof !== next) return
  $('#proof').replaceWith(next)
  $('#sample-number').textContent = `Sample edition ${sample + 1} of 3`
}

function showStep(step, focus = true) {
  part = step
  const index = ['layout', 'sources', 'details'].indexOf(step === 'custom' ? 'layout' : step)
  $('#wizard').hidden = step === 'finish'
  for (const page of document.querySelectorAll('.step')) page.hidden = page.id !== step
  document.querySelectorAll('.steps li').forEach((li, i) => {
    li.classList.toggle('complete', i < index)
    li.setAttribute('aria-current', index === i ? 'step' : 'false')
    li.querySelector('b').innerHTML = i < index ? icon('check') : i + 1
  })
  $('#error').textContent = ''
  $('#back').hidden = !state.config && step === 'layout'
  $('#back').textContent = step === 'layout' ? 'Cancel' : 'Back'
  const label = { details: 'Save setup', custom: 'Use this layout' }[step] || 'Continue'
  $('#continue').innerHTML = `${label} ${icon(step === 'details' ? 'check' : 'next')}`
  $('#own-layout').hidden = !design
  if (design) {
    $('#own-summary').textContent = `${design.mast} · ${design.columns} column${design.columns > 1 ? 's' : ''} · ${design.ink} ink`
    $('#customize').innerHTML = `${icon('pen')} Edit my layout`
  } else {
    $('#customize').innerHTML = `${icon('plus')} Create your own layout`
  }
  if (step === 'details') {
    const work = Object.keys(settings().sources).filter(key => scopes[key]).map(key => desks[key])
    $('#consent').textContent = work.length
      ? `For future editions, your agent may read ${new Intl.ListFormat('en-GB').format(work)} only within the scopes you chose. No passwords or keys.`
      : 'Only public news is enabled. Your setup is saved locally.'
  }
  if (focus) {
    $(`#${step} h1`).focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }
  preview()
}

function setup() {
  const cfg = state.config
  const selected = cfg?.sources || { ai: '', world: '' }
  design = cfg?.custom
  fields.layout.value = cfg?.layout || 'broadsheet'
  fields.window.value = cfg?.window || 'today'
  $('#paper-title').value = cfg?.title || 'The Daily Dispatch'
  $('#focus').value = cfg?.focus || ''
  $('#zone').replaceChildren(...state.zones.map(zone => new Option(zone.replaceAll('_', ' '), zone)))
  const zone = cfg?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone
  $('#zone').value = state.zones.includes(zone) ? zone : 'UTC'
  $('#inks').innerHTML = ['blue', 'red', 'green', 'black', 'plum'].map(ink =>
    `<label class="ink-${ink}" title="${ink}"><input type="radio" name="ink" value="${ink}" aria-label="${ink}"><span>${icon('check')}</span></label>`).join('')
  for (const id of ['public', 'private', 'scopes']) $(`#${id}`).replaceChildren()
  for (const [key, name] of Object.entries(desks)) {
    const personal = key in scopes
    const checked = key in selected
    const tile = document.createElement('label')
    tile.className = 'tile'
    tile.innerHTML = `<input type="checkbox" value="${key}" name="source" ${checked ? 'checked' : ''}>
      ${icon(key)}<span>${name}${personal ? `<small>${escapeText(state.tools[key] || 'Via agent')}</small>` : ''}</span>
      <span class="tick">${icon('check')}</span>`
    $(personal ? '#private' : '#public').append(tile)
    if (personal) {
      const scope = document.createElement('label')
      scope.className = 'field'
      scope.hidden = !checked
      scope.innerHTML = `${name} access<input type="text" autocomplete="off" id="scope-${key}" maxlength="250" required>`
      const input = scope.querySelector('input')
      input.placeholder = scopes[key]
      input.value = selected[key] || ''
      tile.querySelector('input').onchange = e => { scope.hidden = !e.target.checked }
      $('#scopes').append(scope)
    }
  }
  $('#reader').hidden = true
  $('#studio').hidden = false
  sample = firstSample()
  showStep('layout', false)
  window.scrollTo(0, 0)
}

$('#customize').onclick = () => {
  for (const [key, value] of Object.entries(design || layouts[fields.layout.value])) fields[key].value = String(value)
  showStep('custom')
}
$('#back').onclick = () => {
  if (part === 'layout') {
    history.replaceState(null, '', location.pathname)
    return home()
  }
  showStep(part === 'details' ? 'sources' : 'layout')
}
form.oninput = event => {
  $('#error').textContent = ''
  if (event.target.name === 'layout') sample = firstSample()
  if (part !== 'sources') preview()
}
form.onsubmit = async event => {
  event.preventDefault()
  const cfg = settings()
  if (part === 'custom') {
    design = cfg.custom
    fields.layout.value = 'custom'
    return showStep('layout')
  }
  if (part === 'layout') return showStep('sources')
  if (part === 'sources') {
    if (!Object.keys(cfg.sources).length) {
      $('#error').textContent = 'Choose at least one source for your newspaper.'
      return
    }
    for (const [key, scope] of Object.entries(cfg.sources)) {
      if (scopes[key] && !scope) {
        $('#error').textContent = `Tell your agent what it can read in ${desks[key]}, or uncheck that source.`
        $(`#scope-${key}`).focus()
        return
      }
    }
    return showStep('details')
  }
  if (!cfg.title) {
    $('#error').textContent = 'Name your paper first.'
    return $('#paper-title').focus()
  }
  $('#continue').disabled = true
  try {
    await api('setup', cfg)
    history.replaceState(null, '', location.pathname)
    await home()
    if (state.archive.length) chooseEdition('Setup saved. Your changes apply to the next paper you print.')
  } catch (err) {
    $('#error').textContent = err.message
  } finally {
    $('#continue').disabled = false
  }
}

function handoff(where, action) {
  const keys = Object.keys(state.config.sources)
  const work = keys.filter(k => scopes[k]).map(k => desks[k])
  const copy = actions[action][2]
  const box = $(`#${where}-agent`)
  const reason = work.length ? `To include ${new Intl.ListFormat('en-GB').format(work)}` : 'For an edited paper'
  box.innerHTML = `<p>${reason}, ask your agent:</p>
    <button class="secondary" title="Copy request">${icon('copy')} <span>${copy}</span></button>`
  box.querySelector('button').onclick = async e => {
    const button = e.currentTarget
    try {
      await navigator.clipboard.writeText(copy)
      button.innerHTML = `${icon('check')} Copied. Paste into your agent.`
      setTimeout(() => { button.innerHTML = `${icon('copy')} <span>${copy}</span>` }, 2400)
    } catch {
      window.getSelection().selectAllChildren(button.querySelector('span'))
      box.querySelector('p').textContent = 'Copy this request and paste it into your agent:'
    }
  }
  $(`#${where === 'first' ? 'first' : 'quick'}-print`).hidden = !keys.some(key => !scopes[key])
}

async function home() {
  state = await api('state')
  if (state.config && state.archive.length && location.hash !== '#setup') {
    return readEdition(state.latest || state.archive[0].id)
  }
  setup()
  if (state.config && location.hash !== '#setup') {
    $('#saved').textContent = `Your setup for ${state.config.title} is saved. Run Dayprint in this workspace whenever you want an edition.`
    handoff('first', 'today')
    showStep('finish', false)
  }
}

async function readEdition(id) {
  const issue = await api(`editions/${id}`)
  current = state.archive.findIndex(row => row.id === id)
  $('#studio').hidden = true
  $('#reader').hidden = false
  $('#paper').innerHTML = paperPage(issue)
  $('#earlier').disabled = current === state.archive.length - 1
  $('#later').disabled = current === 0
  $('#when').textContent = `${dayLabel(issue.day, { day: 'numeric', month: 'short', year: 'numeric' })} · No. ${issue.id}`
  $('#download-copy').href = `/api/editions/${id}.html`
  $('#editions').replaceChildren(...state.archive.map(row => {
    const btn = document.createElement('button')
    btn.setAttribute('aria-current', String(row.id === id))
    btn.textContent = `${dayLabel(row.day, { day: 'numeric', month: 'long', year: 'numeric' })} · ${row.preview ? 'Preview' : 'Edition'} ${row.edition}`
    btn.onclick = () => { $('#archive').close(); readEdition(row.id) }
    return btn
  }))
  window.scrollTo(0, 0)
}

$('#new').onclick = async () => {
  state = await api('state')
  chooseEdition()
}

function chooseEdition(message = '') {
  $('#print-note').textContent = message
  const choices = state.choices || ['today', 'tomorrow']
  $('#choices').innerHTML = choices.map((key, index) =>
    `<label class="choice"><input type="radio" name="action" value="${key}" ${index ? '' : 'checked'}>
      <span><strong>${actions[key][0]}</strong><small>${actions[key][1]}</small></span></label>`).join('')
  $('#print-dialog .error').textContent = ''
  handoff('next', choices[0])
  $('#print-dialog').showModal()
}
$('#choices').onchange = e => {
  $('#print-dialog .error').textContent = ''
  handoff('next', e.target.value)
}

async function quickPrint(button, action) {
  const error = button.nextElementSibling
  const original = button.innerHTML
  button.disabled = true
  button.textContent = 'Checking the news…'
  error.textContent = ''
  try {
    const result = await api('print', { action: action === 'today' ? null : action, latest: state.latest })
    if (result.state !== 'printed') throw new Error('The archive changed. Refresh to see the latest edition.')
    state = await api('state')
    $('#print-dialog').close()
    await readEdition(result.id)
  } catch (err) {
    error.textContent = err.message
  } finally {
    button.disabled = false
    button.innerHTML = original
  }
}

$('#first-print').onclick = e => quickPrint(e.currentTarget, 'today')
$('#quick-print').onclick = e => quickPrint(e.currentTarget, $('#choices input:checked').value)
$('#to-pdf').onclick = () => window.print()
$('#earlier').onclick = () => readEdition(state.archive[current + 1].id)
$('#later').onclick = () => readEdition(state.archive[current - 1].id)
$('#prev-sample').onclick = () => { sample = (sample + 2) % 3; preview() }
$('#next-sample').onclick = () => { sample = (sample + 1) % 3; preview() }
for (const button of document.querySelectorAll('.edit')) button.onclick = setup
for (const button of document.querySelectorAll('[data-show]')) {
  button.onclick = () => {
    const dialog = document.getElementById(button.dataset.show)
    if (dialog.id === 'sample') $('#sample .reading').innerHTML = proof.innerHTML
    dialog.showModal()
    dialog.scrollTop = 0
  }
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.dismiss').onclick = () => dialog.close()
  dialog.addEventListener('click', event => {
    if (event.target === dialog && !dialog.contains(document.elementFromPoint(event.clientX, event.clientY)?.parentNode)) {
      const box = dialog.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close()
    }
  })
}

window.addEventListener('unhandledrejection', event => {
  $('#fatal').textContent = `Dayprint can’t load this page. Check the local server and refresh. ${event.reason.message}`
})
window.addEventListener('hashchange', home)
home()
