// Run `node build.mjs` here, then serve dist/ or publish it with `cf deploy ./dist`.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

process.chdir(import.meta.dirname)
const skill = '../skills/printing-the-day'
const read = path => readFileSync(path, 'utf8')

// Typeset the fictional proofs at build time with the same browser script as the reader.
const paperPage = runInNewContext(`${read(`${skill}/web/paper.js`)}\npaperPage`)
const sample = JSON.parse(read('../examples/edition.json'))
const proofs = [
  ['broadsheet', sample.title, sample.art, [0, 1, 2, 3, 4]],
  ['magazine', 'Signal', 'dish', [4, 0, 2, 3]],
  ['comic', 'The Scoop!', 'train', [2, 1, 4, 3]],
  ['brief', 'The Brief', 'beacon', [3, 2, 4, 1]],
].map(([layout, title, art, order], index) => {
  // Sample bylines have no real articles to link to.
  const stories = order.map(i => ({ ...sample.stories[i], url: null }))
  const page = paperPage({ paper: { layout, title }, day: sample.day, id: 107, edition: 1, art, stories })
  return `<div class="paper" data-layout="${layout}" data-position="${index}">
    <div class="proof" inert>${page}</div>
    <button type="button" aria-haspopup="dialog" aria-label="Read ${layout} sample"></button>
  </div>`
})

// Only this directory goes to Cloudflare. Never copy a reader, archive or working directory.
rmSync('dist', { recursive: true, force: true })
mkdirSync('dist/assets', { recursive: true })
writeFileSync('dist/index.html', read('index.html').replace('<!-- proofs -->', () => proofs.join('\n')))
for (const file of ['site.css', 'site.js', '_headers', `${skill}/web/mark.svg`, `${skill}/web/paper.css`,
  '../docs/dayprint.jpg', '../docs/setup.jpg']) {
  copyFileSync(file, `dist/${file.split('/').at(-1)}`)
}
// The Brief uses only a small round crop of the full-size illustration.
copyFileSync('beacon.webp', 'dist/assets/beacon.webp')
for (const file of ['stock.png', 'newsreader.woff2', 'italic-light.woff2', 'dmsans.woff2', 'bangers.woff2',
  'unifraktur.woff2', 'train.webp', 'coffee.webp', 'cover-dish.webp',
  'panel-1.webp', 'panel-2.webp', 'panel-3.webp', 'panel-4.webp']) {
  copyFileSync(`${skill}/assets/${file}`, `dist/assets/${file}`)
}
const fonts = ['newsreader', 'dmsans', 'unifrakturmaguntia', 'bangers']
writeFileSync('dist/licenses.txt', [read('../LICENSE'), ...fonts.map(f => read(`${skill}/assets/${f}-OFL.txt`))].join('\n'))
