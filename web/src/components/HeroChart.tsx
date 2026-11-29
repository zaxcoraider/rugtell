import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

/**
 * The product in one loop: a memecoin climbs, insiders start selling (red ticks),
 * at the first tell an amber line peels off flat (you're out), then the price crashes.
 */
const RISE = 'M24 332 L64 312 L92 320 L132 282 L162 292 L202 242 L232 254 L272 192 L302 206 L332 142 L352 102 L368 114'
const CRASH = 'M384 120 L412 154 L432 144 L470 232 L498 218 L540 302 L578 292 L616 362'
const GRID = [80, 160, 240, 320]

const T = {
  rise: 2.1, // price climbs
  sale1: 2.15, // first insider sale (under the line)
  sale2: 2.6, // second insider sale crosses the line → exit
  exit: 2.75,
  crash: 3.2,
  hold: 8.2, // loop length
}

export default function HeroChart({ medianMs }: { medianMs: number | null }) {
  const reduce = useReducedMotion()
  const [cycle, setCycle] = useState(0)

  useEffect(() => {
    if (reduce) return
    const id = setInterval(() => setCycle((c) => c + 1), T.hold * 1000)
    return () => clearInterval(id)
  }, [reduce])

  const d = (t: number) => (reduce ? 0 : t)
  const dur = (t: number) => (reduce ? 0 : t)
  const delay = medianMs === null ? 'about a second' : `${(medianMs / 1000).toFixed(1)} s`

  return (
    <div className="hero-chart" role="img" aria-label={`Animation: a memecoin rises, insiders start selling, Rugtell sells you out ${delay} after the first insider sale, then the price crashes.`}>
      <AnimatePresence mode="wait">
        <motion.div key={cycle} className="hero-chart-inner" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.35 } }}>
          <svg viewBox="0 0 640 400" aria-hidden="true">
            {GRID.map((y) => (
              <line key={y} x1="0" x2="640" y1={y} y2={y} className="grid-line" />
            ))}
            {/* your trigger line */}
            <motion.line
              x1="0"
              x2="640"
              y1="118"
              y2="118"
              className="trigger-line"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: d(0.4), duration: dur(0.6) }}
            />
            <motion.text x="8" y="110" className="chart-note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(0.6) }}>
              your line: insiders sold 1%
            </motion.text>

            {/* price climbs */}
            <motion.path
              d={RISE}
              className="price"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: dur(T.rise), ease: [0.45, 0, 0.2, 1] }}
            />
            <motion.path
              d="M368 114 L384 120"
              className="price"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: d(T.sale2 - 0.1), duration: dur(0.15) }}
            />

            {/* insider sales */}
            <Sale x={352} y={102} at={d(T.sale1)} label="insider sells 0.6%" />
            <Sale x={384} y={120} at={d(T.sale2)} label="+0.5% → 1.1%" below />

            {/* you: out, flat */}
            <motion.circle
              cx="384"
              cy="120"
              r="7"
              className="you-dot"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: d(T.exit), type: 'spring', stiffness: 500, damping: 18 }}
            />
            {!reduce && (
              <motion.circle
                cx="384"
                cy="120"
                r="7"
                className="you-ring"
                initial={{ scale: 1, opacity: 0 }}
                animate={{ scale: [1, 4], opacity: [0.8, 0] }}
                transition={{ delay: T.exit, duration: 1.1, ease: 'easeOut' }}
              />
            )}
            <motion.path
              d="M384 120 L628 120"
              className="you-line"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: d(T.exit + 0.05), duration: dur(1.6), ease: 'easeOut' }}
            />
            <motion.text x="628" y="106" textAnchor="end" className="chart-note amber" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(T.exit + 1.2) }}>
              you, sold
            </motion.text>

            {/* the crash */}
            <motion.path
              d={CRASH}
              className="crash"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: d(T.crash), duration: dur(1.8), ease: [0.6, 0, 0.9, 1] }}
            />
            <motion.text x="616" y="388" textAnchor="end" className="chart-note red" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(T.crash + 1.6) }}>
              everyone else
            </motion.text>
          </svg>

          <motion.div
            className="receipt-chip"
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: d(T.exit + 0.35), type: 'spring', stiffness: 320, damping: 24 }}
          >
            <span className="chip-dot" />
            Sold <b>{delay}</b> after the insider
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

function Sale({ x, y, at, label, below }: { x: number; y: number; at: number; label: string; below?: boolean }) {
  return (
    <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: at, duration: 0.2 }}>
      <motion.circle cx={x} cy={y} r="5" className="sale-dot" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: at, type: 'spring', stiffness: 600, damping: 15 }} />
      <text x={x - 10} y={below ? y + 26 : y - 14} textAnchor="end" className="chart-note red">
        {label}
      </text>
    </motion.g>
  )
}
