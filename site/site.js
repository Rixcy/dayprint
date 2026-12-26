const layouts = [...document.querySelectorAll('[name=layout]')]
const papers = [...document.querySelectorAll('.paper')]
// Load the reader's artwork alongside the covers, before the first layout switch.
const samples = papers.map(paper => paper.querySelector('.sheet').cloneNode(true))
const dialog = document.querySelector('dialog')
const [previous, next, closeSample] = dialog.querySelectorAll('button')
const demo = document.querySelector('#demo')
const topics = document.querySelector('#topics')
const choices = layouts.map((layout, i) => {
  const label = layout.parentElement.cloneNode(true)
  const choice = label.querySelector('input')
  choice.name = 'prompt-layout'
  layout.onchange = choice.onchange = () => arrange(i)
  demo.querySelector('.switch').append(label)
  return choice
})
let reading

function arrange(front) {
  layouts[front].checked = choices[front].checked = true
  papers.forEach((paper, i) => {
    const position = (i - front + papers.length) % papers.length
    paper.dataset.position = position
    paper.inert = position === 3
    paper.querySelector('button').tabIndex = i === front ? 0 : -1
  })

  const { layout } = papers[front].dataset
  const title = samples[front].querySelector('h1').textContent
  const name = layouts[front].parentElement.textContent.trim()
  document.querySelector('#request span').textContent = name.toLowerCase()
  demo.querySelector('.slip').dataset.layout = layout
  demo.querySelector('.mast').textContent = title
  demo.querySelector('#paper-name').textContent = title
  demo.querySelector('#prompt-layout').textContent = name
  for (const style of demo.querySelectorAll('#prompt [data-layout]')) {
    style.hidden = style.dataset.layout !== layout
  }
  demo.querySelector('[role=status]').textContent = ''
}

function read(index) {
  reading = (index + papers.length) % papers.length
  dialog.querySelector('#sample-title span').textContent = layouts[reading].parentElement.textContent.trim()
  dialog.querySelector('.reading').replaceChildren(samples[reading])
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}

arrange(layouts.findIndex(input => input.checked))
topics.oninput = () => {
  demo.querySelector('#coverage').textContent = topics.value.trim() || topics.placeholder
}
papers.forEach((paper, i) => {
  paper.querySelector('button').onclick = () => read(i)
})
for (const button of document.querySelectorAll('.read, .layout-row button')) {
  button.onclick = () => read(layouts.findIndex(input => input.checked))
}
previous.onclick = () => read(reading - 1)
next.onclick = () => read(reading + 1)
closeSample.onclick = () => dialog.close()
dialog.querySelector('a').onclick = () => {
  dialog.close()
  arrange(reading)
}
dialog.onclick = event => {
  if (event.target === dialog) dialog.close()
}
dialog.onkeydown = event => {
  if (event.key === 'ArrowLeft') previous.click()
  if (event.key === 'ArrowRight') next.click()
}

for (const section of document.querySelectorAll('section:has([data-copy])')) {
  const statusLine = section.querySelector('[role=status]')
  let reset
  const clear = () => {
    statusLine.textContent = ''
    section.querySelector('[data-copied]')?.removeAttribute('data-copied')
  }
  section.oninput = clear
  for (const button of section.querySelectorAll('[data-copy]')) {
    const target = document.querySelector(button.dataset.copy)
    button.onclick = async () => {
      clearTimeout(reset)
      clear()
      try {
        // Only the visible prompt paragraphs belong on the clipboard.
        await navigator.clipboard.writeText(target.innerText)
        button.setAttribute('data-copied', '')
        statusLine.textContent = 'Copied to clipboard.'
      } catch {
        window.getSelection().selectAllChildren(target)
        statusLine.textContent = 'Copy the selected text to your clipboard.'
      }
      reset = setTimeout(clear, 3000)
    }
  }
}
