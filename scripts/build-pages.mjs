import assert from 'node:assert/strict'
import { appendFile, copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { JSDOM } from 'jsdom'

await mkdir('out', { recursive: true })
const output = await mkdtemp('out/pages-')
const html = await readFile('.next/server/app/index.html', 'utf8')
const dom = new JSDOM(html)
const { document } = dom.window
const repository = 'https://github.com/luisgabrieltech/estagio-projeto'
const liveRoutes = new Set(['/login', '/register', '/forgot-password', '/validar'])

assert.ok(document.querySelector('main h1'))
for (const element of document.querySelectorAll('script, link:not([rel="stylesheet"])')) {
  element.remove()
}

for (const element of document.querySelectorAll('[style]')) {
  if (element.style.opacity === '0' && element.style.transform.startsWith('translate')) {
    element.style.removeProperty('opacity')
    element.style.removeProperty('transform')
    if (!element.getAttribute('style')?.trim()) element.removeAttribute('style')
  }
}

for (const link of document.querySelectorAll('a[href]')) {
  const href = new URL(link.getAttribute('href'), 'https://preview.invalid')
  if (href.origin !== 'https://preview.invalid') continue

  if (liveRoutes.has(href.pathname)) {
    const registration = href.pathname === '/register'
    link.href = repository + (registration ? '#experimentar-o-fluxo-completo' : '#rodar-localmente')
    link.textContent = registration ? 'Como testar' : 'Ver instalação'
  } else {
    assert.equal(href.pathname, '/', `Rota sem página estática: ${href.pathname}`)
    link.setAttribute('href', href.hash || './')
  }
}

for (const stylesheet of document.querySelectorAll('link[rel="stylesheet"]')) {
  const href = stylesheet.getAttribute('href')
  assert.match(href, /^\/_next\/static\/css\/[a-z0-9]+\.css$/)
  const target = join(output, href.slice(1))
  await mkdir(dirname(target), { recursive: true })
  await copyFile('.next/' + href.slice('/_next/'.length), target)
  stylesheet.setAttribute('href', '.' + href)
}

const notice = document.createElement('aside')
notice.className = 'container py-4 text-sm text-muted-foreground'
notice.textContent = 'Prévia estática do Avalia. Para experimentar login, avaliações e certificados, rode o projeto localmente. '
const source = document.createElement('a')
source.href = repository + '#rodar-localmente'
source.className = 'underline'
source.textContent = 'Código e instruções'
notice.append(source)
document.querySelector('main').prepend(notice)

const menu = document.querySelector('#landing-menu')
const menuButton = document.querySelector('[aria-controls="landing-menu"]')
assert.ok(menu && menuButton)
const script = document.createElement('script')
script.src = './menu.js'
script.defer = true
document.body.append(script)
await writeFile(join(output, 'menu.js'), `
const menu = document.getElementById('landing-menu')
const toggle = document.querySelector('[aria-controls="landing-menu"]')
function setOpen(open) {
  menu.hidden = !open
  toggle.setAttribute('aria-expanded', String(open))
  toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu')
}
toggle.addEventListener('click', () => setOpen(menu.hidden))
menu.addEventListener('click', event => {
  if (event.target.closest('a')) setOpen(false)
})
`)
await writeFile(join(output, 'index.html'), dom.serialize())
if (process.env.GITHUB_OUTPUT) {
  await appendFile(process.env.GITHUB_OUTPUT, `site=${output}\n`)
}
console.log(`Prévia estática gerada em ${output}`)
