#!/usr/bin/env node
// Generates the two Christmas strip templates (src/assets/templates/):
//
//   holly-night.svg       4x1 ribbon, 600 x 1800 — pine green, cream frames, holly + snow
//   christmas-plaid.svg   2x2 card,   900 x 800  — red buffalo plaid, cream frames + footer plate
//
//   node scripts/strip-art-christmas.mjs
//
// Seeded, so a re-run reproduces both files byte for byte. The frame geometry here must
// match the slots in src/constants/stripTemplates.ts: holly-night reuses
// getStackedSlots('default') with frames 10 units proud (the hearts idiom); christmas-plaid
// reuses the sunset slots (900 x 800, 4:3) with frames 12 units proud (terrazzo's).
//
// Rules the other templates keep, kept here too:
// - Ornament only where no photo will be drawn over it.
// - Nothing under the footer text. composeStrip centres the title at
//   footer.y*H - 0.03*W*0.7 with height 0.045*W, and the date 0.045*W*0.7 below the
//   footer line at 0.03*W — `clearZone` below is that box plus room for a long date.
// - No <text> and no embedded rasters (an SVG drawn through <img> can't load fonts, and
//   librsvg drops embedded WebP).
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'src/assets/templates')
const SEED = 20261221

/** mulberry32, as scripts/scrapbook-art.mjs. */
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const r1 = (n) => Math.round(n * 10) / 10
const r2 = (n) => Math.round(n * 100) / 100
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// ── Shapes ───────────────────────────────────────────────────────────────────

/**
 * A holly leaf, `len` long and `wid` wide, from its stem at (0,0) along +x: three spikes a
 * side, joined by scooped curves — what reads as holly rather than a plain leaf.
 */
function hollyLeafPath(len, wid) {
  const h = (t) => (wid / 2) * Math.sin(Math.PI * t)
  const spikes = 4
  let d = 'M0 0'
  for (let i = 1; i <= spikes; i++) {
    const tc = (i - 0.5) / spikes
    const t = i / spikes
    const y = i === spikes ? 0 : -h(t) * 1.18
    d += ` Q${r1(tc * len)} ${r1(-h(tc) * 0.55)} ${r1(t * len)} ${r1(y)}`
  }
  for (let i = spikes - 1; i >= 0; i--) {
    const tc = (i + 0.5) / spikes
    const t = i / spikes
    const y = i === 0 ? 0 : h(t) * 1.18
    d += ` Q${r1(tc * len)} ${r1(h(tc) * 0.55)} ${r1(t * len)} ${r1(y)}`
  }
  return d + 'Z'
}

/** Two holly leaves and three berries, centred near (cx, cy). `flip` mirrors it. */
function hollySprig(cx, cy, scale, { leaf, vein, berry, shine }, flip = false) {
  const sx = flip ? -scale : scale
  const leafD = hollyLeafPath(46, 22)
  const leafAt = (rot) =>
    `<g transform="rotate(${rot})"><path d="${leafD}" fill="${leaf}"/>` +
    `<path d="M3 0 L43 0" stroke="${vein}" stroke-width="1.6" stroke-linecap="round"/></g>`
  const berries = [
    [0, -4],
    [-7, 5],
    [7, 5],
  ]
    .map(
      ([bx, by]) =>
        `<circle cx="${bx}" cy="${by}" r="6.4" fill="${berry}"/>` +
        `<circle cx="${bx - 2}" cy="${by - 2.2}" r="1.7" fill="${shine}" fill-opacity="0.75"/>`
    )
    .join('')
  return (
    `<g transform="translate(${r1(cx)} ${r1(cy)}) scale(${r2(sx)} ${r2(scale)})">` +
    leafAt(-152) +
    leafAt(-28) +
    berries +
    `</g>`
  )
}

/** A six-armed snowflake with a pair of barbs on each arm. */
function snowflake(cx, cy, r, color, opacity, width) {
  const arms = []
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const pt = (d, off) => [cx + d * ca - off * sa, cy + d * sa + off * ca]
    const [ex, ey] = pt(r, 0)
    arms.push(`M${r1(cx)} ${r1(cy)}L${r1(ex)} ${r1(ey)}`)
    const [bx, by] = pt(r * 0.55, 0)
    const [l1x, l1y] = pt(r * 0.82, r * 0.26)
    const [l2x, l2y] = pt(r * 0.82, -r * 0.26)
    arms.push(`M${r1(l1x)} ${r1(l1y)}L${r1(bx)} ${r1(by)}L${r1(l2x)} ${r1(l2y)}`)
  }
  return `<path d="${arms.join('')}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
}

function star(cx, cy, r, fill) {
  const pts = []
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const rr = i % 2 === 0 ? r : r * 0.45
    pts.push(`${r1(cx + rr * Math.cos(a))},${r1(cy + rr * Math.sin(a))}`)
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`
}

/** Red and white candy-cane stripes filling a rect, clipped to it. */
function candyBand(id, x, y, w, h, { red, white, stripe }) {
  const parts = [
    `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>`,
    `<g clip-path="url(#${id})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${white}"/>`,
  ]
  for (let sx = x - h; sx < x + w + h; sx += stripe * 2) {
    parts.push(
      `<path d="M${r1(sx)} ${y + h}L${r1(sx + h)} ${y}L${r1(sx + h + stripe)} ${y}L${r1(sx + stripe)} ${y + h}Z" fill="${red}"/>`
    )
  }
  parts.push('</g>')
  return parts.join('')
}

/** Scatter `count` shapes inside `area`, never over `blocked` (which grows as they land). */
function scatter(rand, area, count, sizeRange, blocked, draw) {
  const out = []
  for (let tries = 0; tries < 600 && out.length < count; tries++) {
    const size = sizeRange[0] + rand() * (sizeRange[1] - sizeRange[0])
    const x = area.x + size + rand() * (area.w - 2 * size)
    const y = area.y + size + rand() * (area.h - 2 * size)
    const box = { x: x - size - 2, y: y - size - 2, w: 2 * size + 4, h: 2 * size + 4 }
    if (blocked.some((b) => overlaps(b, box))) continue
    out.push(draw(x, y, size, rand))
    blocked.push(box)
  }
  return out
}

/** The box composeStrip's title + date occupy, with room for a long date. */
function clearZone(W, H, footerY, dateWidth) {
  const titleSize = W * 0.045
  const subSize = W * 0.03
  const top = footerY * H - subSize * 0.7 - titleSize / 2
  const bottom = footerY * H + titleSize * 0.7 + subSize / 2
  const half = Math.max(dateWidth, titleSize * 4) / 2
  return { x: W / 2 - half - 14, y: top - 12, w: 2 * half + 28, h: bottom - top + 24 }
}

function svg(w, h, parts) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n` +
    parts.map((p) => `  ${p}`).join('\n') +
    `\n</svg>\n`
  )
}

// ── Holly Night (4x1) ─────────────────────────────────────────────────────────

function hollyNight() {
  const W = 600
  const H = 1800
  const FOOTER_Y = 0.945
  const rand = rng(SEED)
  const cream = '#fbf4e6'
  const holly = { leaf: '#5f9e6e', vein: '#3d7350', berry: '#d6313f', shine: '#ffffff' }

  // Slots are getStackedSlots('default'): x 40, w 520, h 372, every 396 from y 40.
  const frames = [0, 1, 2, 3].map((i) => ({ x: 30, y: 30 + 396 * i, w: 540, h: 392 }))
  const blocked = [...frames.map((f) => ({ x: f.x - 4, y: f.y - 4, w: f.w + 8, h: f.h + 8 }))]
  // A long date ("September 30, 2026") at 0.03*W is ~170 units in the system sans.
  const zone = clearZone(W, H, FOOTER_Y, 190)
  blocked.push(zone)

  const parts = [
    `<defs><linearGradient id="pine" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="#1f4a38"/><stop offset="1" stop-color="#15372a"/>` +
      `</linearGradient></defs>`,
    `<rect width="${W}" height="${H}" fill="url(#pine)"/>`,
    `<!-- Cream frames sit 10 units proud of each photo slot, as hearts.svg. -->`,
    `<g fill="${cream}">` +
      frames
        .map((f) => `<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="14"/>`)
        .join('') +
      `</g>`,
    `<!-- A thin red rule inside each frame's outer edge: ribbon round a present. -->`,
    `<g fill="none" stroke="#c8363d" stroke-width="2.5">` +
      frames
        .map(
          (f) =>
            `<rect x="${f.x + 4}" y="${f.y + 4}" width="${f.w - 8}" height="${f.h - 8}" rx="11"/>`
        )
        .join('') +
      `</g>`,
  ]

  // Footer band: holly either side of the date, a candy-cane edge along the bottom.
  const CANDY_H = 22
  const candyTop = H - CANDY_H
  blocked.push({ x: 0, y: candyTop - 6, w: W, h: CANDY_H + 6 })
  const sprigs = [
    { x: 112, y: 1700, flip: false, rot: -8 },
    { x: 488, y: 1700, flip: true, rot: 8 },
  ]
  parts.push(`<!-- Holly flanks the date; composeStrip draws it between them. -->`)
  for (const s of sprigs) {
    parts.push(
      `<g transform="rotate(${s.rot} ${s.x} ${s.y})">${hollySprig(s.x, s.y, 1.25, holly, s.flip)}</g>`
    )
    blocked.push({ x: s.x - 72, y: s.y - 52, w: 144, h: 96 })
  }
  // A small gold star above each sprig.
  parts.push(star(70, 1648, 9, '#e7c66e'), star(530, 1648, 9, '#e7c66e'))
  blocked.push({ x: 58, y: 1636, w: 24, h: 24 }, { x: 518, y: 1636, w: 24, h: 24 })

  parts.push(`<!-- Snow, only on ground no photo covers: the side margins and the footer band. -->`)
  const flakes = []
  // Side margins: 30 units wide, so the flakes stay small.
  for (const area of [
    { x: 0, y: 0, w: 30, h: 1610 },
    { x: 570, y: 0, w: 30, h: 1610 },
  ]) {
    flakes.push(
      ...scatter(rand, area, 16, [6, 9.5], blocked, (x, y, size, rnd) =>
        rnd() < 0.55
          ? snowflake(x, y, size, '#ffffff', r2(0.55 + rnd() * 0.35), 1.6)
          : `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(size * 0.32)}" fill="#ffffff" fill-opacity="${r2(0.4 + rnd() * 0.4)}"/>`
      )
    )
  }
  flakes.push(
    ...scatter(
      rand,
      { x: 8, y: 1614, w: W - 16, h: candyTop - 1620 },
      22,
      [5, 14],
      blocked,
      (x, y, size, rnd) =>
        size > 9
          ? snowflake(x, y, size, '#ffffff', r2(0.5 + rnd() * 0.4), 2)
          : `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(size * 0.3)}" fill="#ffffff" fill-opacity="${r2(0.45 + rnd() * 0.4)}"/>`
    )
  )
  parts.push(`<g>${flakes.join('')}</g>`)
  parts.push(
    candyBand('candy', 0, candyTop, W, CANDY_H, { red: '#c8363d', white: cream, stripe: 14 })
  )
  return svg(W, H, parts)
}

// ── Christmas Plaid (2x2) ─────────────────────────────────────────────────────

function christmasPlaid() {
  const W = 900
  const H = 800
  const FOOTER_Y = 0.9234
  const rand = rng(SEED + 1)
  const cream = '#fbf4e6'
  const holly = { leaf: '#2f6b48', vein: '#1d4a30', berry: '#c8283a', shine: '#ffffff' }

  // Slots are SUNSET_SLOTS: 385 x 288.75 at x 40 / 475, y 40 / 378.75.
  const slots = [
    [40, 40],
    [475, 40],
    [40, 378.75],
    [475, 378.75],
  ]
  const P = 12
  const frames = slots.map(([x, y]) => ({ x: x - P, y: y - P, w: 385 + 2 * P, h: 288.75 + 2 * P }))

  const parts = [`<rect width="${W}" height="${H}" fill="#b7222e"/>`]
  // Buffalo plaid: dark bands crossing both ways. Where two cross, the dark doubles up
  // into the near-black check. ~32 rects — flat vector, no pattern fill.
  const band = 50
  const plaid = []
  for (let x = 0; x < W; x += band * 2) {
    plaid.push(`<rect x="${x}" width="${band}" height="${H}"/>`)
  }
  for (let y = 0; y < H; y += band * 2) {
    plaid.push(`<rect y="${y}" width="${W}" height="${band}"/>`)
  }
  parts.push(`<g fill="#2a0b10" fill-opacity="0.42">${plaid.join('')}</g>`)
  // Fine thread lines through the middle of the red, as woven flannel has.
  const threads = []
  for (let x = band + band / 2; x < W; x += band * 2) {
    threads.push(`<rect x="${x - 1}" width="2" height="${H}"/>`)
  }
  for (let y = band + band / 2; y < H; y += band * 2) {
    threads.push(`<rect y="${y - 1}" width="${W}" height="2"/>`)
  }
  parts.push(`<g fill="#f2c9a8" fill-opacity="0.28">${threads.join('')}</g>`)

  parts.push(
    `<!-- Cream frames sit 12 units proud of each slot, as terrazzo.svg; a drop shadow lifts them off the plaid. -->`,
    `<g fill="#1a0507" fill-opacity="0.35">` +
      frames
        .map(
          (f) =>
            `<rect x="${r2(f.x + 4)}" y="${r2(f.y + 6)}" width="${r2(f.w)}" height="${r2(f.h)}" rx="10"/>`
        )
        .join('') +
      `</g>`,
    `<g fill="${cream}">` +
      frames
        .map(
          (f) =>
            `<rect x="${r2(f.x)}" y="${r2(f.y)}" width="${r2(f.w)}" height="${r2(f.h)}" rx="10"/>`
        )
        .join('') +
      `</g>`
  )

  // Footer plate: cream, so the date reads in red over the plaid.
  const plate = { x: 28, y: 687, w: W - 56, h: 104 }
  const zone = clearZone(W, H, FOOTER_Y, 280)
  // The zone carries 12 units of padding each way; the text itself must sit 6 inside the plate.
  if (zone.y + 12 < plate.y + 6 || zone.y + zone.h - 12 > plate.y + plate.h - 6) {
    throw new Error(`christmas-plaid: footer text ${JSON.stringify(zone)} leaves the plate`)
  }
  parts.push(
    `<!-- Footer plate; composeStrip draws the title and date on it. -->`,
    `<rect x="${plate.x + 4}" y="${plate.y + 6}" width="${plate.w}" height="${plate.h}" rx="14" fill="#1a0507" fill-opacity="0.35"/>`,
    `<rect x="${plate.x}" y="${plate.y}" width="${plate.w}" height="${plate.h}" rx="14" fill="${cream}"/>`,
    `<rect x="${plate.x + 7}" y="${plate.y + 7}" width="${plate.w - 14}" height="${plate.h - 14}" rx="9" fill="none" stroke="#2f6b48" stroke-width="2" stroke-dasharray="10 7" stroke-linecap="round"/>`
  )

  // Holly at each end of the plate, then a few stars and snowflakes between, clear of the text.
  const blocked = [zone]
  const sprigs = [
    { x: 112, y: 741, flip: false, rot: -6 },
    { x: 788, y: 741, flip: true, rot: 6 },
  ]
  for (const s of sprigs) {
    parts.push(
      `<g transform="rotate(${s.rot} ${s.x} ${s.y})">${hollySprig(s.x, s.y, 1.05, holly, s.flip)}</g>`
    )
    blocked.push({ x: s.x - 62, y: s.y - 44, w: 124, h: 84 })
  }
  const inner = { x: plate.x + 16, y: plate.y + 14, w: plate.w - 32, h: plate.h - 28 }
  parts.push(
    `<g>` +
      scatter(rand, inner, 8, [6, 11], blocked, (x, y, size, rnd) =>
        rnd() < 0.5 ? star(x, y, size, '#d9a441') : snowflake(x, y, size, '#7aa7c4', 0.9, 1.8)
      ).join('') +
      `</g>`
  )

  // Gutter crossing: one gold star where the four frames meet.
  parts.push(star(450, 353.8, 12, '#e7c66e'))
  return svg(W, H, parts)
}

for (const [file, draw] of [
  ['holly-night.svg', hollyNight],
  ['christmas-plaid.svg', christmasPlaid],
]) {
  const out = draw()
  writeFileSync(join(outDir, file), out)
  console.log(`strip-art-christmas: wrote ${file} (${(out.length / 1024).toFixed(1)} KB)`)
}
