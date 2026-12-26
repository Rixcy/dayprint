const layouts = [...document.querySelectorAll('[name=layout]')]
const papers = [...document.querySelectorAll('.paper')]
// Load the reader's artwork alongside the covers, before the first layout switch.
const samples = papers.map(paper => paper.querySelector('.sheet').cloneNode(true))
const dialog = document.querySelector('dialog')
const [previous, next, closeSample] = dialog.querySelectorAll('button')
let reading

function arrange() {
  const front = layouts.findIndex(input => input.checked)
  papers.forEach((paper, i) => {
    paper.dataset.position = (i - front + papers.length) % papers.length
    paper.querySelector('button').tabIndex = i === front ? 0 : -1
  })
}

function read(index) {
  reading = (index + papers.length) % papers.length
  const layout = layouts[reading].parentElement.textContent.trim()
  dialog.querySelector('#sample-title').textContent = `${layout} · Fictional sample`
  dialog.querySelector('.reading').replaceChildren(samples[reading])
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}

document.querySelector('.layouts').onchange = arrange
arrange()
papers.forEach((paper, i) => {
  paper.querySelector('button').onclick = () => read(i)
})
document.querySelector('.read').onclick = () => read(layouts.findIndex(input => input.checked))
previous.onclick = () => read(reading - 1)
next.onclick = () => read(reading + 1)
closeSample.onclick = () => dialog.close()
dialog.onclick = event => {
  if (event.target === dialog) dialog.close()
}
dialog.onkeydown = event => {
  if (event.key === 'ArrowLeft') previous.click()
  if (event.key === 'ArrowRight') next.click()
}

const statusLine = document.querySelector('[role=status]')
let reset
document.querySelector('.instructions').onchange = () => { statusLine.textContent = '' }
for (const button of document.querySelectorAll('.command button')) {
  button.onclick = async () => {
    const code = button.previousElementSibling
    clearTimeout(reset)
    try {
      await navigator.clipboard.writeText(code.textContent)
      statusLine.textContent = 'Copied to clipboard.'
    } catch {
      window.getSelection().selectAllChildren(code)
      statusLine.textContent = 'Copy the selected text to your clipboard.'
    }
    reset = setTimeout(() => { statusLine.textContent = '' }, 3000)
  }
}
