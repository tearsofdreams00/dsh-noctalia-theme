/**
 * Small dependency-free color helpers for translating Noctalia palette roles
 * into CSS color values for DeepSeek Harness theme overrides.
 */

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/** Parse a hexadecimal CSS color. Returns null for anything else. */
export function parseHex(value) {
  if (typeof value !== 'string') return null
  const match = HEX.exec(value.trim())
  if (match === null) return null
  let digits = match[1]
  if (digits.length === 3) digits = [...digits].map(part => part + part).join('')
  const alpha = digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
    a: alpha,
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function byte(value) {
  return clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0')
}

/** Format RGBA channels as #rrggbb, or #rrggbbaa when non-opaque. */
export function formatHex({ r, g, b, a = 1 }) {
  const rgb = `#${byte(r)}${byte(g)}${byte(b)}`
  return a >= 0.9995 ? rgb : `${rgb}${byte(clamp(a, 0, 1) * 255)}`
}

/** Blend two colors in sRGB; `amount` is the proportion of `accent`. */
export function mix(base, accent, amount) {
  const first = parseHex(base)
  const second = parseHex(accent)
  if (first === null || second === null) return base
  const t = clamp(amount, 0, 1)
  return formatHex({
    r: first.r + (second.r - first.r) * t,
    g: first.g + (second.g - first.g) * t,
    b: first.b + (second.b - first.b) * t,
    a: first.a + (second.a - first.a) * t,
  })
}

/** Return a copy of a color with the supplied opacity. */
export function withAlpha(color, opacity) {
  const parsed = parseHex(color)
  if (parsed === null) return color
  return formatHex({ ...parsed, a: parsed.a * clamp(opacity, 0, 1) })
}

/** Composite a possibly translucent color over an opaque background. */
export function over(color, background) {
  const fg = parseHex(color)
  const bg = parseHex(background)
  if (fg === null || bg === null) return color
  return formatHex({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  })
}

function channel(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance of an opaque or composited color. */
export function luminance(color, background = '#000000') {
  const parsed = parseHex(color)
  if (parsed === null) return 0
  const solid = parsed.a < 1 ? parseHex(over(color, background)) : parsed
  return 0.2126 * channel(solid.r / 255) + 0.7152 * channel(solid.g / 255) + 0.0722 * channel(solid.b / 255)
}

/** WCAG contrast ratio for two opaque colors. */
export function contrastRatio(a, b) {
  const first = luminance(a)
  const second = luminance(b)
  const lighter = Math.max(first, second)
  const darker = Math.min(first, second)
  return (lighter + 0.05) / (darker + 0.05)
}

/** Whether a surface should be treated as a dark surface. */
export function isDark(color) {
  return luminance(color) < 0.5
}

/**
 * Move a color toward `toward` only as far as needed to reach `target`
 * contrast against every background. Returns the original color when it
 * already passes or when the inputs are not hex colors.
 */
export function ensureContrast(color, backgrounds, target, toward) {
  const valid = backgrounds.filter(background => parseHex(background) !== null)
  if (parseHex(color) === null || parseHex(toward) === null || valid.length === 0) return color
  const minimum = candidate => Math.min(...valid.map(background => contrastRatio(candidate, background)))
  if (minimum(color) >= target) return color
  if (minimum(toward) < target) return mix(color, toward, 1)
  let low = 0
  let high = 1
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2
    if (minimum(mix(color, toward, middle)) >= target) high = middle
    else low = middle
  }
  return mix(color, toward, high)
}

/**
 * Pick the candidate ink with the strongest worst-case contrast across all
 * backgrounds. Used where DSH has one label token for several filled surfaces
 * (for example the send button and an error chip).
 */
export function bestInk(backgrounds, candidates) {
  let best = candidates[0]
  let bestScore = -1
  for (const candidate of candidates) {
    if (parseHex(candidate) === null) continue
    let score = Infinity
    for (const background of backgrounds) {
      score = Math.min(score, contrastRatio(candidate, background))
    }
    if (score > bestScore) {
      bestScore = score
      best = candidate
    }
  }
  return best
}
