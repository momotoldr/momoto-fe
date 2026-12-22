#!/usr/bin/env node
// Generates the landing "what's new" banner for the Mother's Day (Hari Ibu) strips:
//
//   src/assets/whats-new/mothers-day-templates-{en,id}.svg          1920 x 384 (5:1)
//   src/assets/whats-new/mothers-day-templates-{en,id}-mobile.svg   800 x 400  (2:1)
//
//   node scripts/whats-new-mothers-day.mjs
//
// Unlike whats-new-christmas.mjs this can't nest the template art as it is: these strips
// carry about 1.6 MB of raster between them. It embeds small 2x renders instead, so rerun
// it after changing a template. `sharp` is not a dependency of ours — it is installed with
// wrangler (miniflare), which is enough for a script that is only run by hand.
//
// Same text rules as the other banners: <text> in a system-font stack, lines short enough
// for the wide Arial Black fallback, desktop words and art inside x 290–1630.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')

const COPY = {
  en: {
    eyebrow: "NEW · MOTHER'S DAY",
    title: "Mother's Day strips",
    title2: 'are here',
    sub: 'Two new strips for Hari Ibu, made to share with Mom.',
    subMobile: ['Two new strips for Hari Ibu,', 'made to share with Mom.'],
  },
  id: {
    eyebrow: 'BARU · HARI IBU',
    title: 'Strip Hari Ibu',
    title2: 'sudah hadir',
    sub: 'Dua strip baru untuk foto bareng Ibu.',
    subMobile: ['Dua strip baru', 'untuk foto bareng Ibu.'],
  },
}

const BLUSH = '#ffd0d6'
const CREAM = '#fff6f1'
const HEAVY = `Chivo, 'Arial Black', 'Helvetica Neue', Helvetica, sans-serif`
const BODY = `-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif`
const MONO = `ui-monospace, Menlo, monospace`
/** Stand-in photos, in the soft pastels the other banners use. */
const PHOTOS = ['#fbcfe8', '#bfdbfe', '#fde68a', '#bbf7d0']

/** Slot x / y per strip, as in src/constants/stripTemplates.ts; all share one size. */
const SLOT = { w: 0.804861, h: 0.178009 }
const SLOTS = {
  one: [
    [0.098611, 0.092763],
    [0.098611, 0.289638],
    [0.098611, 0.486513],
    [0.098611, 0.683388],
  ],
  two: [
    [0.109303, 0.009227],
    [0.109303, 0.200295],
    [0.109303, 0.391961],
    [0.098611, 0.583628],
  ],
}

const TEMPLATE_ONE = 'src/assets/templates/mothers-day.svg'
const TEMPLATE_TWO = 'src/assets/templates/mothers-day-2.svg'

/** A strip rendered at twice its drawn height, as a data URI. */
async function strip(path, height) {
  const out = await sharp(join(root, path), { density: 300, unlimited: true })
    .resize({ height: height * 2, width: Math.round((height * 2) / 3), fit: 'fill' })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer()
  return `data:image/jpeg;base64,${out.toString('base64')}`
}

/** One embedded picture of a template, by its element id. */
function payload(src, id) {
  const match = src.match(new RegExp(`<image id="${id}"[^>]*base64,([^"]+)"`))
  if (!match) throw new Error(`whats-new-mothers-day: no image "${id}" in ${TEMPLATE_ONE}`)
  return Buffer.from(match[1], 'base64')
}

/** The mother and daughter from the first strip: its colour picture cut out by its mask. */
async function hug(height) {
  const src = read(TEMPLATE_ONE)
  // Joined as raw pixels: an encoded mask is read back as a picture, not as an alpha channel.
  const mask = await sharp(payload(src, 'img2'))
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height: h } = mask.info
  const colour = await sharp(payload(src, 'img8'))
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer()
  const rgba = Buffer.alloc(width * h * 4)
  for (let i = 0; i < width * h; i++) {
    colour.copy(rgba, i * 4, i * 3, i * 3 + 3)
    rgba[i * 4 + 3] = mask.data[i]
  }
  const { data, info } = await sharp(rgba, { raw: { width, height: h, channels: 4 } })
    .resize({ height: height * 2 })
    .png({ palette: true, quality: 90 })
    .toBuffer({ resolveWithObject: true })
  return {
    href: `data:image/png;base64,${data.toString('base64')}`,
    width: info.width / 2,
    height,
  }
}

/** A strip drawn at (x, y), `height` tall, rotated about its centre, slots filled. */
function mini(href, slots, x, y, height, rot) {
  const width = height / 3
  const photos = slots
    .map(
      ([sx, sy], i) =>
        `<rect x="${(x + sx * width).toFixed(2)}" y="${(y + sy * height).toFixed(2)}" width="${(SLOT.w * width).toFixed(2)}" height="${(SLOT.h * height).toFixed(2)}" fill="${PHOTOS[i]}"/>`
    )
    .join('')
  return (
    `<g transform="rotate(${rot} ${(x + width / 2).toFixed(2)} ${y + height / 2})" filter="url(#shadow)">` +
    `<image x="${x}" y="${y}" width="${width.toFixed(2)}" height="${height}" preserveAspectRatio="none" href="${href}"/>` +
    photos +
    `</g>`
  )
}

function heart(x, y, size, rot, opacity) {
  return `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${size / 20})" d="M0 7C-12 -1 -9 -10 -4 -10C-1.500 -10 0 -8 0 -6.500C0 -8 1.500 -10 4 -10C9 -10 12 -1 0 7Z" fill="${BLUSH}" fill-opacity="${opacity}"/>`
}

/** A scalloped lace edge along the bottom. */
function lace(w, h, r) {
  const bumps = []
  for (let x = r; x < w + r; x += r * 2) bumps.push(`<circle cx="${x}" cy="${h}" r="${r}"/>`)
  return `<g fill="${CREAM}">${bumps.join('')}</g>`
}

function defs(glow) {
  return (
    `<defs>` +
    `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b5405a"/><stop offset="1" stop-color="#7f2440"/></linearGradient>` +
    `<radialGradient id="glow" cx="${glow[0]}" cy="${glow[1]}" r="${glow[2]}"><stop offset="0" stop-color="#ffd9c9" stop-opacity=".42"/><stop offset="1" stop-color="#ffd9c9" stop-opacity="0"/></radialGradient>` +
    `<filter id="shadow" x="-40%" y="-30%" width="180%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#3d0b1b" flood-opacity=".4"/></filter>` +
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

async function desktop(copy) {
  const W = 1920
  const H = 384
  const mom = await hug(236)
  return svg(W, H, [
    defs([0.7, 0.55, 0.38]),
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>`,
    `<rect width="${W}" height="${H}" fill="url(#glow)"/>`,
    heart(250, 74, 26, -14, 0.35),
    heart(286, 318, 18, 12, 0.5),
    heart(1010, 60, 20, 14, 0.4),
    heart(1150, 86, 30, -12, 0.75),
    heart(1262, 58, 18, 10, 0.6),
    heart(1690, 96, 26, 14, 0.5),
    heart(1716, 286, 18, -12, 0.4),
    `<text x="330" y="96" font-family="${MONO}" font-size="22" font-weight="700" letter-spacing="5" fill="${BLUSH}">${copy.eyebrow}</text>`,
    `<text x="326" y="170" font-family="${HEAVY}" font-size="62" font-weight="900" letter-spacing="-2" fill="${BLUSH}">${copy.title}</text>`,
    `<text x="326" y="238" font-family="${HEAVY}" font-size="62" font-weight="900" letter-spacing="-2" fill="${CREAM}">${copy.title2}</text>`,
    `<text x="330" y="294" font-family="${BODY}" font-size="26" fill="${CREAM}" opacity=".92">${copy.sub}</text>`,
    mini(await strip(TEMPLATE_ONE, 324), SLOTS.one, 1378, 26, 324, -6),
    mini(await strip(TEMPLATE_TWO, 324), SLOTS.two, 1512, 24, 324, 6),
    `<circle cx="1219" cy="262" r="132" fill="#ffeeda" fill-opacity=".9"/>`,
    `<image x="1086" y="${H - 6 - mom.height}" width="${mom.width}" height="${mom.height}" href="${mom.href}"/>`,
    lace(W, H, 12),
  ])
}

async function mobile(copy) {
  const W = 800
  const H = 400
  const mom = await hug(142)
  return svg(W, H, [
    defs([0.84, 0.6, 0.5]),
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>`,
    `<rect width="${W}" height="${H}" fill="url(#glow)"/>`,
    heart(520, 56, 18, -12, 0.5),
    heart(600, 66, 24, 12, 0.7),
    heart(400, 372, 14, 10, 0.4),
    `<text x="44" y="78" font-family="${MONO}" font-size="20" font-weight="700" letter-spacing="3" fill="${BLUSH}">${copy.eyebrow}</text>`,
    `<text x="40" y="150" font-family="${HEAVY}" font-size="50" font-weight="900" letter-spacing="-1.5" fill="${BLUSH}">${copy.title}</text>`,
    `<text x="40" y="210" font-family="${HEAVY}" font-size="50" font-weight="900" letter-spacing="-1.5" fill="${CREAM}">${copy.title2}</text>`,
    `<text x="44" y="270" font-family="${BODY}" font-size="24" fill="${CREAM}" opacity=".92">${copy.subMobile[0]}</text>`,
    `<text x="44" y="302" font-family="${BODY}" font-size="24" fill="${CREAM}" opacity=".92">${copy.subMobile[1]}</text>`,
    mini(await strip(TEMPLATE_ONE, 204), SLOTS.one, 606, 176, 204, -7),
    mini(await strip(TEMPLATE_TWO, 300), SLOTS.two, 676, 66, 300, 6),
    `<circle cx="526" cy="326" r="79" fill="#ffeeda" fill-opacity=".9"/>`,
    `<image x="446" y="${H - 5 - mom.height}" width="${mom.width}" height="${mom.height}" href="${mom.href}"/>`,
    lace(W, H, 10),
  ])
}

for (const [lang, copy] of Object.entries(COPY)) {
  for (const [suffix, draw] of [
    ['', desktop],
    ['-mobile', mobile],
  ]) {
    const file = `mothers-day-templates-${lang}${suffix}.svg`
    const out = await draw(copy)
    writeFileSync(join(root, 'src/assets/whats-new', file), out)
    console.log(`whats-new-mothers-day: wrote ${file} (${(out.length / 1024).toFixed(1)} KB)`)
  }
}
