// npm run build prepares public assets here, then bundles the Worker with Cloudflare.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { papers } from './editions.js'

process.chdir(import.meta.dirname)
const skill = '../skills/printing-the-day'
const read = path => readFileSync(path, 'utf8')

// Typeset the fictional proofs at build time with the same browser script as the reader.
const paperPage = runInNewContext(`${read(`${skill}/web/paper.js`)}\npaperPage`)
const sample = JSON.parse(read('../examples/edition.json'))
const proofs = [
  ['broadsheet', [0, 1, 2, 3, 4]],
  ['magazine', [4, 0, 2, 3]],
  ['comic', [2, 1, 4, 3]],
  ['brief', [3, 2, 4, 1]],
].map(([layout, order], index) => {
  const { title, art } = papers[layout]
  // Sample bylines have no real articles to link to.
  const stories = order.map(i => ({ ...sample.stories[i], url: null }))
  const page = paperPage({ paper: { layout, title }, day: sample.day, id: 107, edition: 1, art, stories })
  return `<div class="paper" data-layout="${layout}" data-position="${index}">
    <div class="proof" inert>${page}</div>
    <button type="button" aria-haspopup="dialog" aria-label="Read ${layout} sample"></button>
  </div>`
})

// Never copy the local wizard, archive or working directory into the public assets.
rmSync('dist', { recursive: true, force: true })
mkdirSync('dist/assets', { recursive: true })
writeFileSync('dist/index.html', read('home.html').replace('<!-- proofs -->', () => proofs.join('\n')))
for (const file of ['read.html', 'site.css', 'site.js', '_headers', `${skill}/web/mark.svg`, `${skill}/web/paper.css`,
  '../docs/dayprint.jpg', '../docs/setup.jpg']) {
  copyFileSync(file, `dist/${file.split('/').at(-1)}`)
}
copyFileSync(`${skill}/web/paper.js`, 'dist/assets/paper.js')
copyFileSync('editions.js', 'dist/assets/editions.js')
copyFileSync('reader.js', 'dist/assets/reader.js')
copyFileSync(new URL(import.meta.resolve('@modelcontextprotocol/ext-apps/app-with-deps')), 'dist/assets/mcp-app.js')
// The Brief uses only a small round crop of the full-size illustration.
copyFileSync('beacon.webp', 'dist/assets/beacon.webp')
for (const file of ['stock.png', 'newsreader.woff2', 'italic-light.woff2', 'dmsans.woff2', 'bangers.woff2',
  'unifraktur.woff2', 'train.webp', 'coffee.webp', 'cover-dish.webp',
  ...Array.from({ length: 10 }, (_, i) => `panel-${i + 1}.webp`)]) {
  copyFileSync(`${skill}/assets/${file}`, `dist/assets/${file}`)
}
const fonts = ['newsreader', 'dmsans', 'unifrakturmaguntia', 'bangers']
writeFileSync('dist/licenses.txt', [read('../LICENSE'), ...fonts.map(f => read(`${skill}/assets/${f}-OFL.txt`)),
  read('node_modules/@modelcontextprotocol/ext-apps/LICENSE'), read('node_modules/zod/LICENSE')].join('\n'))
