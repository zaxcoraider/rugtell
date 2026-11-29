const fs = require('fs'), ot = require('opentype.js')
const F = n => ot.parse(fs.readFileSync(`node_modules/@fontsource/inter/files/inter-latin-${n}-normal.woff`).buffer.slice(0))
const bold = F(700), med = F(500)
const BG = '#0E0F12', INK = '#ECEDEF', AMBER = '#F2B544'

// text → outlined path with tracking (em fraction); returns {d, width}
function text(font, str, size, x, y, track = 0) {
  let d = '', cx = x
  const glyphs = font.stringToGlyphs(str)
  glyphs.forEach((g, i) => {
    d += g.getPath(cx, y, size).toPathData(2)
    cx += (g.advanceWidth / font.unitsPerEm) * size + track * size
    if (i < glyphs.length - 1) cx += (font.getKerningValue(g, glyphs[i + 1]) / font.unitsPerEm) * size
  })
  return { d, width: cx - x - track * size }
}

// the card mark, drawn in a 512 box centred at 256,256 (card body colour, eye colour)
const card = (body, eye) => `<g transform="rotate(-8 256 256)"><rect x="136" y="84" width="240" height="344" rx="36" fill="${body}"/>
<path d="M160 262C200 202 232 186 256 186S312 202 352 262C312 322 280 338 256 338S200 322 160 262Z" fill="${eye}"/>
<circle cx="256" cy="262" r="38" fill="${AMBER}"/><circle cx="178" cy="128" r="14" fill="${AMBER}"/></g>`

const svg = (w, h, body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"${extra}>${body}</svg>\n`
const out = {}

// 1. app icon / avatar (dark rounded square)
out['rugtell-icon.svg'] = svg(512, 512, `<rect width="512" height="512" rx="112" fill="${BG}"/>${card(INK, BG)}`)
// 2. mark alone, transparent (card bbox after rotation ≈ 286×374 around 256,256)
const MB = { x: 109, y: 65, w: 294, h: 382 }
out['rugtell-mark.svg'] = svg(MB.w, MB.h, `<g transform="translate(${-MB.x} ${-MB.y})">${card(INK, BG)}</g>`)
out['rugtell-mark-light.svg'] = svg(MB.w, MB.h, `<g transform="translate(${-MB.x} ${-MB.y})">${card(BG, '#FFFFFF')}</g>`)

// 3. horizontal lockup: mark height 120, wordmark Inter Bold
function lockup(textColor, cardBody, cardEye) {
  const mh = 120, s = mh / MB.h, mw = MB.w * s, gap = 30, size = 104
  const t = text(bold, 'Rugtell', size, mw + gap, 98, -0.025)
  const W = Math.ceil(mw + gap + t.width + 4), H = 124
  return svg(W, H, `<g transform="translate(0 2) scale(${s.toFixed(5)}) translate(${-MB.x} ${-MB.y})">${card(cardBody, cardEye)}</g><path d="${t.d}" fill="${textColor}"/>`)
}
out['rugtell-logo-dark.svg'] = lockup(INK, INK, BG) // for dark backgrounds
out['rugtell-logo-light.svg'] = lockup(BG, BG, '#FFFFFF') // for light backgrounds

// 4. social / README banner 1280×640
{
  const mh = 230, s = mh / MB.h, mw = MB.w * s
  const name = text(bold, 'Rugtell', 150, 0, 0, -0.03)
  const tag = text(med, 'Out on the first tell.', 46, 0, 0, -0.01)
  const groupW = mw + 56 + name.width, x0 = (1280 - groupW) / 2, y0 = 205
  const n = text(bold, 'Rugtell', 150, x0 + mw + 56, y0 + 150, -0.03)
  const tg = text(med, 'Out on the first tell.', 46, x0 + mw + 60, y0 + 222, -0.01)
  const sub = text(med, 'Insider-dump auto-exit · Robinhood Chain · Reactive Network', 26, 0, 0, 0)
  const sb = text(med, 'Insider-dump auto-exit · Robinhood Chain · Reactive Network', 26, (1280 - sub.width) / 2, 560, 0)
  out['rugtell-banner.svg'] = svg(1280, 640, `<rect width="1280" height="640" fill="${BG}"/>
<radialGradient id="g" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="${AMBER}" stop-opacity="0.10"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
<rect width="1280" height="640" fill="url(#g)"/>
<g transform="translate(${x0} ${y0}) scale(${s.toFixed(5)}) translate(${-MB.x} ${-MB.y})">${card(INK, BG)}</g>
<path d="${n.d}" fill="${INK}"/><path d="${tg.d}" fill="${AMBER}"/><path d="${sb.d}" fill="#9AA0AA"/>`)
}
fs.mkdirSync('out', { recursive: true })
for (const [k, v] of Object.entries(out)) fs.writeFileSync('out/' + k, v)
console.log(Object.keys(out).join('\n'))
