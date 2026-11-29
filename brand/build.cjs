// Rugtell brand builder — direction E "The full stop": wordmark `rugtell.` + icon `r.`
// Run: npm i opentype.js@1 @fontsource/inter-tight@5 && node build.cjs   (writes ./out)
// Inter Tight is SIL Open Font License; all text is outlined to paths, so no font is needed to view the files.
const fs = require('fs')
const ot = require('opentype.js')
const font = (w) =>
  ot.parse(fs.readFileSync(`node_modules/@fontsource/inter-tight/files/inter-tight-latin-${w}-normal.woff`).buffer.slice(0))
const BOLD = font(800)
const MED = font(500)

const BG = '#0E0F12'
const INK = '#ECEDEF'
const AMBER = '#F2B544'
const AMBER_ON_LIGHT = '#D9951A' // darker amber: keeps the dot visible on white
const MUTED = '#9AA0AA'
const TRACK = -0.022 // letter spacing in em: tight but letters never touch

/** Outline `str` at (x, baseline y); tracking in em. Returns path data, advance width and where the next glyph would start. */
function text(f, str, size, x, y, track = 0) {
  const glyphs = f.stringToGlyphs(str)
  let d = ''
  let cx = x
  glyphs.forEach((g, i) => {
    d += g.getPath(cx, y, size).toPathData(2)
    cx += (g.advanceWidth / f.unitsPerEm) * size
    if (i < glyphs.length - 1) cx += (f.getKerningValue(g, glyphs[i + 1]) / f.unitsPerEm) * size + track * size
  })
  return { d, end: cx, width: cx - x }
}

/** `r.` from the wordmark's own font, centred in a 100-unit box. `fill` = share of the box the pair spans. */
function rDot(ink, dot, fill = 0.56) {
  const r = BOLD.charToGlyph('r').getPath(0, 0, 100)
  const rb = r.getBoundingBox()
  const gap = 100 * TRACK
  const stopX = (BOLD.charToGlyph('r').advanceWidth / BOLD.unitsPerEm) * 100 + gap
  const st = BOLD.charToGlyph('.').getPath(stopX, 0, 100)
  const sb = st.getBoundingBox()
  const x1 = Math.min(rb.x1, sb.x1), x2 = Math.max(rb.x2, sb.x2), y1 = Math.min(rb.y1, sb.y1), y2 = Math.max(rb.y2, sb.y2)
  const k = (100 * fill) / Math.max(x2 - x1, y2 - y1)
  const tx = 50 - ((x1 + x2) / 2) * k, ty = 50 - ((y1 + y2) / 2) * k
  return `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(4)})"><path d="${r.toPathData(2)}" fill="${ink}"/><path d="${st.toPathData(2)}" fill="${dot}"/></g>`
}

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`

/** Wordmark `rugtell.` with an amber full stop, baseline at y. Returns { body, width }. */
function wordmark(ink, dot, size, x, y) {
  const word = text(BOLD, 'rugtell', size, x, y, TRACK)
  const stop = text(BOLD, '.', size, word.end + TRACK * size, y)
  return { body: `<path d="${word.d}" fill="${ink}"/><path d="${stop.d}" fill="${dot}"/>`, width: stop.end - x }
}

const out = {}

// App icon (dark rounded square) + a heavier favicon cut for 16–32 px
out['rugtell-icon.svg'] = svg(100, 100, `<rect width="100" height="100" rx="22" fill="${BG}"/>${rDot(INK, AMBER, 0.56)}`)
out['rugtell-favicon.svg'] = svg(100, 100, `<rect width="100" height="100" rx="22" fill="${BG}"/>${rDot(INK, AMBER, 0.66)}`)

// Mark alone (transparent) for dark / light backgrounds
out['rugtell-mark.svg'] = svg(100, 100, rDot(INK, AMBER))
out['rugtell-mark-light.svg'] = svg(100, 100, rDot(BG, AMBER_ON_LIGHT))

// Wordmark alone. Size 100 → x-height ≈ 55; descender of g ≈ 22.
const WM = (ink, dot) => {
  const m = wordmark(ink, dot, 100, 2, 76)
  return svg(Math.ceil(m.width + 4), 100, m.body)
}
out['rugtell-wordmark-dark.svg'] = WM(INK, AMBER)
out['rugtell-wordmark-light.svg'] = WM(BG, AMBER_ON_LIGHT)

// Lockup: icon tile + wordmark
const LOCK = (ink, dot, tileBg, tileInk, tileDot) => {
  const m = wordmark(ink, dot, 100, 124, 76)
  return svg(Math.ceil(124 + m.width + 4), 100,
    `<g transform="translate(0 0)"><rect width="100" height="100" rx="22" fill="${tileBg}"/>${rDot(tileInk, tileDot)}</g>${m.body}`)
}
out['rugtell-logo-dark.svg'] = LOCK(INK, AMBER, '#1A1C22', INK, AMBER)
out['rugtell-logo-light.svg'] = LOCK(BG, AMBER_ON_LIGHT, BG, INK, AMBER)

// Social banner 1280×640
{
  const size = 210
  const probe = wordmark(INK, AMBER, size, 0, 0)
  const x0 = (1280 - probe.width) / 2
  const wm = wordmark(INK, AMBER, size, x0, 330)
  const tag = text(MED, 'Out on the first tell.', 44, 0, 0, -0.01)
  const tg = text(MED, 'Out on the first tell.', 44, (1280 - tag.width) / 2, 420, -0.01)
  const subS = 'Insider-dump auto-exit  ·  Robinhood Chain  ·  Reactive Network'
  const sub = text(MED, subS, 24, 0, 0)
  const sb = text(MED, subS, 24, (1280 - sub.width) / 2, 560)
  out['rugtell-banner.svg'] = svg(1280, 640,
    `<rect width="1280" height="640" fill="${BG}"/>${wm.body}<path d="${tg.d}" fill="${AMBER}"/><path d="${sb.d}" fill="${MUTED}"/>`)
}

fs.mkdirSync('out', { recursive: true })
for (const [k, v] of Object.entries(out)) fs.writeFileSync('out/' + k, v)
console.log(Object.keys(out).join('\n'))
