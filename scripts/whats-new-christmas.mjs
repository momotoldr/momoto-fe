#!/usr/bin/env node
// Generates the landing "what's new" banner for the Christmas templates:
//
//   src/assets/whats-new/christmas-templates-{en,id}.svg          1920 x 384 (5:1)
//   src/assets/whats-new/christmas-templates-{en,id}-mobile.svg   800 x 400  (2:1)
//
//   node scripts/whats-new-christmas.mjs
//
// Run scripts/strip-art-christmas.mjs and `scrapbook-art.mjs christmas-cozy` first: the
// banner nests the real template art (holly-night, christmas-plaid, the scrapbook cover) as
// inline vector, so a retune of a template shows up here on the next run. Ids inside each
// nested copy are prefixed so the copies can't collide.
//
// Like the other banners, the words are <text> in a system-font stack: an SVG drawn
// through <img> can't load Chivo, so keep lines short enough for the wide Arial Black
// fallback, and keep desktop words and art inside the middle ~70% (x 290–1630), clear of
// the carousel arrows.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')

const COPY = {
  en: {
    eyebrow: 'NEW · CHRISTMAS',
    title: 'Christmas templates',
    title2: 'are here',
    sub: 'Two festive strips and a cozy Christmas scrapbook.',
    subMobile: ['Two festive strips +', 'a cozy Christmas scrapbook.'],
    cover: 'Our Christmas',
  },
  id: {
    eyebrow: 'BARU · NATAL',
    title: 'Template Natal',
    title2: 'sudah hadir',
    sub: 'Dua strip meriah dan scrapbook Natal yang hangat.',
    subMobile: ['Dua strip meriah +', 'scrapbook Natal yang hangat.'],
    cover: 'Natal Kita',
  },
}

const GOLD = '#e7c66e'
const CREAM = '#fbf4e6'
const HEAVY = `Chivo, 'Arial Black', 'Helvetica Neue', Helvetica, sans-serif`
const BODY = `-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif`
const MONO = `ui-monospace, Menlo, monospace`
/** Stand-in photos, in the soft pastels the other banners use. */
const PHOTOS = ['#fbcfe8', '#bfdbfe', '#fde68a', '#bbf7d0']

/** An SVG file's inner markup and size, with every id prefixed. */
function inner(path, prefix) {
  const src = read(path)
  const [, w, h] = src.match(/<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/)
  const body = src
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/id="([^"]+)"/g, `id="${prefix}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`)
  return { w: Number(w), h: Number(h), body }
}

/** A template drawn at (x, y), `height` tall, rotated about its centre, slots filled. */
function mini(art, slots, x, y, height, rot, extra = '') {
  const width = (art.w / art.h) * height
  const photos = slots
    .map(
      (s, i) =>
        `<rect x="${s.x * art.w}" y="${s.y * art.h}" width="${s.w * art.w}" height="${s.h * art.h}" rx="${(s.r ?? 0) * art.w}" fill="${PHOTOS[i % PHOTOS.length]}"/>`
    )
    .join('')
  const cx = x + width / 2
  const cy = y + height / 2
  return (
    `<g transform="rotate(${rot} ${cx} ${cy})" filter="url(#shadow)">` +
    `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 ${art.w} ${art.h}">` +
    art.body +
    photos +
    extra +
    `</svg></g>`
  )
}

const STACKED = [0, 1, 2, 3].map((i) => ({
  x: 0.06667,
  y: 0.02222 + 0.22 * i,
  w: 0.86667,
  h: 0.20667,
}))
const GRID = [
  [0.04444, 0.05],
  [0.52778, 0.05],
  [0.04444, 0.47344],
  [0.52778, 0.47344],
].map(([x, y]) => ({ x, y, w: 0.42778, h: 0.36094, r: 0.01111 }))

function coverExtra(copy) {
  // The cover's 2x2 slot (christmas-cozy.layout.json) holds a grid of stand-in photos
  // under its candy-cane corners; the title goes on the label card.
  const slot = { x: 284, y: 280, w: 1180, h: 1063, rot: -1.2 }
  const deco = inner('src/assets/scrapbook/christmas-cozy/deco-candy-2x2-cover.svg', 'cd')
  const gap = 40
  const cw = (slot.w - gap) / 2
  const ch = (slot.h - gap) / 2
  const cells = [0, 1, 2, 3]
    .map(
      (i) =>
        `<rect x="${slot.x + (i % 2) * (cw + gap)}" y="${slot.y + Math.floor(i / 2) * (ch + gap)}" width="${cw}" height="${ch}" fill="${PHOTOS[(i + 1) % 4]}"/>`
    )
    .join('')
  const cx = slot.x + slot.w / 2
  const cy = slot.y + slot.h / 2
  return (
    `<g transform="rotate(${slot.rot} ${cx} ${cy})">` +
    `<rect x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h}" fill="#ffffff"/>${cells}` +
    `<svg x="${slot.x - 70}" y="${slot.y - 70}" width="${deco.w}" height="${deco.h}" viewBox="0 0 ${deco.w} ${deco.h}">${deco.body}</svg>` +
    `</g>` +
    `<text x="874" y="1752" text-anchor="middle" transform="rotate(1.5 874 1720)" font-family="${HEAVY}" font-size="130" font-weight="900" fill="#24432f">${copy.cover}</text>`
  )
}

/** Flakes and sparkles on the ground, seeded by hand so the file is stable. */
function snow(points) {
  return points
    .map(
      ([x, y, r, o]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff" fill-opacity="${o}"/>`
    )
    .join('')
}

function sparkle(x, y, r) {
  const k = r * 0.22
  return `<path d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z" fill="${GOLD}"/>`
}

function candyEdge(id, y, w, h) {
  const stripes = []
  for (let sx = -h; sx < w + h; sx += 32) {
    stripes.push(
      `<path d="M${sx} ${y + h}L${sx + h} ${y}L${sx + h + 16} ${y}L${sx + 16} ${y + h}Z"/>`
    )
  }
  return (
    `<clipPath id="${id}"><rect y="${y}" width="${w}" height="${h}"/></clipPath>` +
    `<rect y="${y}" width="${w}" height="${h}" fill="${CREAM}"/>` +
    `<g clip-path="url(#${id})" fill="#c8363d">${stripes.join('')}</g>`
  )
}

function defs(glow) {
  return (
    `<defs>` +
    `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1f4a38"/><stop offset="1" stop-color="#12301f"/></linearGradient>` +
    `<radialGradient id="glow" cx="${glow[0]}" cy="${glow[1]}" r="${glow[2]}"><stop offset="0" stop-color="#e7c66e" stop-opacity=".28"/><stop offset="1" stop-color="#e7c66e" stop-opacity="0"/></radialGradient>` +
    `<filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity=".35"/></filter>` +
    `</defs>`
  )
}

function svg(w, h, parts) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n` +
    parts.map((p) => `  ${p}`).join('\n') +
    `\n</svg>\n`
  )
}

function arts() {
  return {
    holly: inner('src/assets/templates/holly-night.svg', 'hn'),
    plaid: inner('src/assets/templates/christmas-plaid.svg', 'cp'),
    cover: inner('src/assets/scrapbook/christmas-cozy/page-cover.svg', 'sc'),
  }
}

function desktop(copy) {
  const W = 1920
  const H = 384
  const a = arts()
  return svg(W, H, [
    defs([0.72, 0.45, 0.4]),
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>`,
    `<rect width="${W}" height="${H}" fill="url(#glow)"/>`,
    snow([
      [312, 40, 3, 0.5],
      [520, 330, 2.5, 0.45],
      [760, 46, 2, 0.6],
      [980, 322, 3, 0.4],
      [1150, 60, 2.5, 0.55],
      [1680, 70, 3, 0.5],
      [1700, 300, 2, 0.6],
      [240, 300, 2.5, 0.4],
      [1080, 190, 2, 0.35],
      [880, 342, 2, 0.5],
      [640, 28, 2.5, 0.45],
      [1620, 340, 2.5, 0.5],
    ]),
    sparkle(1180, 64, 14),
    sparkle(1660, 320, 12),
    sparkle(290, 336, 10),
    `<text x="330" y="96" font-family="${MONO}" font-size="22" font-weight="700" letter-spacing="5" fill="${GOLD}">${copy.eyebrow}</text>`,
    `<text x="326" y="170" font-family="${HEAVY}" font-size="62" font-weight="900" letter-spacing="-2" fill="${GOLD}">${copy.title}</text>`,
    `<text x="326" y="238" font-family="${HEAVY}" font-size="62" font-weight="900" letter-spacing="-2" fill="${CREAM}">${copy.title2}</text>`,
    `<text x="330" y="294" font-family="${BODY}" font-size="26" fill="${CREAM}" opacity=".9">${copy.sub}</text>`,
    mini(a.cover, [], 1222, 54, 262, -7, coverExtra(copy)),
    mini(a.plaid, GRID, 1336, 120, 200, 5),
    mini(a.holly, STACKED, 1542, 34, 300, 8),
    candyEdge('edge', H - 14, W, 14),
  ])
}

function mobile(copy) {
  const W = 800
  const H = 400
  const a = arts()
  return svg(W, H, [
    defs([0.82, 0.62, 0.5]),
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>`,
    `<rect width="${W}" height="${H}" fill="url(#glow)"/>`,
    snow([
      [720, 40, 3, 0.5],
      [600, 60, 2, 0.6],
      [470, 34, 2.5, 0.45],
      [30, 360, 2.5, 0.4],
      [360, 370, 2, 0.5],
      [770, 200, 2, 0.55],
    ]),
    sparkle(744, 64, 12),
    sparkle(470, 352, 9),
    `<text x="44" y="78" font-family="${MONO}" font-size="20" font-weight="700" letter-spacing="3" fill="${GOLD}">${copy.eyebrow}</text>`,
    `<text x="40" y="150" font-family="${HEAVY}" font-size="50" font-weight="900" letter-spacing="-1.5" fill="${GOLD}">${copy.title}</text>`,
    `<text x="40" y="210" font-family="${HEAVY}" font-size="50" font-weight="900" letter-spacing="-1.5" fill="${CREAM}">${copy.title2}</text>`,
    `<text x="44" y="270" font-family="${BODY}" font-size="24" fill="${CREAM}" opacity=".9">${copy.subMobile[0]}</text>`,
    `<text x="44" y="302" font-family="${BODY}" font-size="24" fill="${CREAM}" opacity=".9">${copy.subMobile[1]}</text>`,
    mini(a.cover, [], 500, 216, 160, -8, coverExtra(copy)),
    mini(a.plaid, GRID, 580, 262, 112, 5),
    mini(a.holly, STACKED, 712, 196, 176, 9),
    candyEdge('edge', H - 12, W, 12),
  ])
}

for (const [lang, copy] of Object.entries(COPY)) {
  for (const [suffix, draw] of [
    ['', desktop],
    ['-mobile', mobile],
  ]) {
    const file = `christmas-templates-${lang}${suffix}.svg`
    const out = draw(copy)
    writeFileSync(join(root, 'src/assets/whats-new', file), out)
    console.log(`whats-new-christmas: wrote ${file} (${(out.length / 1024).toFixed(1)} KB)`)
  }
}
