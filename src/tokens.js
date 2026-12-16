/**
 * Translate Noctalia palette roles into DeepSeek Harness alias tokens.
 *
 * Noctalia exposes Material-style semantic roles. DSH consumes a different
 * alias set, so this module maps base surfaces, state colors, and interactive
 * fills while leaving neutral masks, media-toolbar overlays, and macOS
 * vibrancy values with the host defaults.
 */

import { bestInk, contrastRatio, ensureContrast, isDark, luminance, mix, parseHex, withAlpha } from './color.js'

const INK_CANDIDATES = ['#ffffff', '#000000']

function firstColor(...values) {
  return values.find(value => typeof value === 'string' && parseHex(value) !== null)
}

function inkFor(background) {
  return bestInk([background], INK_CANDIDATES)
}

function contrastOf(color, backgrounds) {
  return Math.min(...backgrounds.map(background => contrastRatio(color, background)))
}

/** Keep the palette's preferred ink when it is readable; otherwise choose a readable one. */
function preferredInk(backgrounds, preferred, target = 4.5) {
  const candidates = [preferred, ...INK_CANDIDATES]
  if (parseHex(preferred) !== null && contrastOf(preferred, backgrounds) >= target) return preferred
  return bestInk(backgrounds, candidates)
}

/** One ink has to work on several fills; keep a preferred palette ink when possible. */
function sharedInk(backgrounds, preferred, target = 4.5) {
  for (const candidate of preferred) {
    if (parseHex(candidate) !== null && contrastOf(candidate, backgrounds) >= target) return candidate
  }
  return bestInk(backgrounds, [...preferred, ...INK_CANDIDATES])
}

/** Change a fill slightly away from its ink, increasing rather than reducing contrast. */
function hoverAway(color, ink, amount = 0.12) {
  return mix(color, luminance(ink) > 0.5 ? '#000000' : '#ffffff', amount)
}

/**
 * Fill in derived roles when a minimised or older palette lacks them. The
 * Noctalia CLI normally returns all 74 tokens, so these defaults mainly keep
 * malformed input from producing invalid CSS.
 */
export function normalizeRoles(input) {
  const raw = input !== null && typeof input === 'object' ? input : {}
  const surface = firstColor(raw.surface, raw.background) ?? '#141315'
  const dark = isDark(surface)
  const onSurface = firstColor(raw.on_surface, raw.on_background) ?? (dark ? '#e6e1e3' : '#1c1b1d')

  const primary = firstColor(raw.primary, raw.secondary, raw.tertiary) ?? (dark ? '#d3c4e8' : '#6750a4')
  const onPrimary = firstColor(raw.on_primary) ?? inkFor(primary)
  const primaryContainer = firstColor(raw.primary_container) ?? mix(surface, primary, 0.24)
  const onPrimaryContainer = firstColor(raw.on_primary_container) ?? onSurface

  const secondary = firstColor(raw.secondary, raw.primary) ?? primary
  const onSecondary = firstColor(raw.on_secondary) ?? inkFor(secondary)
  const secondaryContainer = firstColor(raw.secondary_container) ?? mix(surface, secondary, 0.2)
  const onSecondaryContainer = firstColor(raw.on_secondary_container) ?? onSurface

  const tertiary = firstColor(raw.tertiary, raw.secondary, raw.primary) ?? primary
  const onTertiary = firstColor(raw.on_tertiary) ?? inkFor(tertiary)
  const tertiaryContainer = firstColor(raw.tertiary_container) ?? mix(surface, tertiary, 0.2)
  const onTertiaryContainer = firstColor(raw.on_tertiary_container) ?? onSurface

  const error = firstColor(raw.error) ?? (dark ? '#ffb4ab' : '#ba1a1a')
  const onError = firstColor(raw.on_error) ?? inkFor(error)

  const surfaceContainer = firstColor(raw.surface_container) ?? mix(surface, onSurface, 0.08)
  const surfaceContainerLow = firstColor(raw.surface_container_low) ?? mix(surface, surfaceContainer, 0.5)
  const surfaceContainerLowest = firstColor(raw.surface_container_lowest) ?? surface
  const surfaceContainerHigh = firstColor(raw.surface_container_high) ?? mix(surfaceContainer, onSurface, 0.05)
  const surfaceContainerHighest = firstColor(raw.surface_container_highest) ?? mix(surfaceContainer, onSurface, 0.1)

  const onSurfaceVariant = firstColor(raw.on_surface_variant) ?? mix(onSurface, surface, 0.25)
  const outline = firstColor(raw.outline) ?? mix(onSurface, surface, 0.5)
  const outlineVariant = firstColor(raw.outline_variant) ?? mix(onSurface, surface, 0.72)

  const inverseSurface = firstColor(raw.inverse_surface) ?? (dark ? '#e6e1e3' : '#313033')
  const inverseOnSurface = firstColor(raw.inverse_on_surface) ?? (dark ? '#313033' : '#f4eff4')
  const inversePrimary = firstColor(raw.inverse_primary) ?? primary

  const terminalNormalGreen = firstColor(raw.terminal_normal_green, tertiary, '#4caf50')
  const terminalNormalYellow = firstColor(raw.terminal_normal_yellow, secondary, '#f0b429')
  const terminalNormalMagenta = firstColor(raw.terminal_normal_magenta, tertiary, '#b58ad6')
  const terminalNormalBlue = firstColor(raw.terminal_normal_blue, primary, '#5b8def')
  const terminalNormalCyan = firstColor(raw.terminal_normal_cyan, tertiary, '#4db6ac')

  return {
    dark,
    surface,
    onSurface,
    surfaceContainer,
    surfaceContainerLow,
    surfaceContainerLowest,
    surfaceContainerHigh,
    surfaceContainerHighest,
    onSurfaceVariant,
    outline,
    outlineVariant,
    primary,
    onPrimary,
    primaryContainer,
    onPrimaryContainer,
    secondary,
    onSecondary,
    secondaryContainer,
    onSecondaryContainer,
    tertiary,
    onTertiary,
    tertiaryContainer,
    onTertiaryContainer,
    error,
    onError,
    inverseSurface,
    inverseOnSurface,
    inversePrimary,
    success: terminalNormalGreen,
    successBright: firstColor(raw.terminal_bright_green, terminalNormalGreen),
    warn: terminalNormalYellow,
    warnBright: firstColor(raw.terminal_bright_yellow, terminalNormalYellow),
    done: terminalNormalMagenta,
    terminalBlue: terminalNormalBlue,
    terminalCyan: terminalNormalCyan,
  }
}

/** Build the token values for one palette variant (dark or light). */
export function buildModeTokens(input) {
  const p = normalizeRoles(input)
  const tokens = {}
  const add = (name, value) => {
    if (typeof value === 'string' && value.length > 0) tokens[name] = value
  }

  // Shared surface ramp.
  const base = p.surface
  const layer1 = p.surfaceContainerLow
  const layer2 = p.surfaceContainer
  const layer3 = p.surfaceContainerHigh
  const overlay = p.surfaceContainerHigh
  const highest = p.surfaceContainerHighest
  const borderStrong = p.outline
  const borderSoft = p.outlineVariant
  const menuSurface = withAlpha(p.surfaceContainerHigh, 0.88)
  const menuGroupHeader = withAlpha(p.surfaceContainerHigh, 0.96)

  // Surfaces on which labels and accent-colored text are rendered. Kept
  // distinct so the contrast helper sees layered cards, bubbles, and menus.
  const surfaces = [...new Set([base, layer1, layer2, layer3, highest, overlay])]
  const labelPrimary = preferredInk(surfaces, p.onSurface, 4.5)
  const labelSecondary = ensureContrast(p.onSurfaceVariant, surfaces, 3, labelPrimary)
  const labelTertiary = ensureContrast(p.outline, surfaces, 3, labelPrimary)
  const labelCaption = ensureContrast(p.outline, surfaces, 3, labelPrimary)

  // Accent and semantic hues are nudged toward readable ink only when the
  // palette's own value is too close to the surface in this DSH role.
  const accent = ensureContrast(p.primary, surfaces, 4.5, labelPrimary)
  const error = ensureContrast(p.error, surfaces, 4.5, labelPrimary)
  const success = ensureContrast(p.success, surfaces, 4.5, labelPrimary)
  const warn = ensureContrast(p.warn, surfaces, 4.5, labelPrimary)
  const done = ensureContrast(p.done, surfaces, 4.5, labelPrimary)
  const errorSecondary = ensureContrast(mix(error, p.onError, 0.25), surfaces, 3, labelPrimary)
  const successSecondary = ensureContrast(p.successBright, surfaces, 3, labelPrimary)
  const warnSecondary = ensureContrast(p.warnBright, surfaces, 3, labelPrimary)
  const stateIdle = ensureContrast(p.outlineVariant, surfaces, 3, labelPrimary)
  const chartSystem = ensureContrast(p.outlineVariant, surfaces, 3, labelPrimary)
  const chartTools = ensureContrast(p.tertiary, surfaces, 3, labelPrimary)
  const jsonBlue = ensureContrast(p.terminalBlue, surfaces, 4.5, labelPrimary)
  const jsonCyan = ensureContrast(p.terminalCyan, surfaces, 4.5, labelPrimary)

  // DSH uses one ink for both the primary send button and red error fills.
  // When no single palette ink works for both, choose the strongest fallback.
  const onColor = sharedInk([accent, error], [p.onPrimary, p.onError], 4.5)
  const primaryInk = preferredInk([accent], p.onPrimary, 4.5)
  const primaryHover = hoverAway(accent, primaryInk)
  const infoHover = hoverAway(accent, onColor)
  const diffStrength = p.dark ? 0.16 : 0.12
  const codeDiffStrength = p.dark ? 0.18 : 0.1

  // Inverted surfaces carry tooltips, hover cards, and toasts. Using the
  // palette's inverse pair keeps their text legible in both colour schemes.
  const inverseBg = p.inverseSurface
  const inverseInk = preferredInk([inverseBg], p.inverseOnSurface, 4.5)
  const inverseSecondary = ensureContrast(mix(inverseInk, inverseBg, 0.2), [inverseBg], 3, inverseInk)
  const inverseTertiary = ensureContrast(mix(inverseInk, inverseBg, 0.35), [inverseBg], 3, inverseInk)
  const inverseAction = ensureContrast(accent, [inverseBg], 4.5, inverseInk)
  const inverseError = ensureContrast(error, [inverseBg], 3, inverseInk)
  const inverseDone = ensureContrast(done, [inverseBg], 3, inverseInk)

  // Backgrounds and surfaces.
  add('--dsw-alias-bg-base', base)
  add('--dsw-alias-bg-document-preview', p.surfaceContainerLow)
  add('--dsw-alias-bg-document-selection', withAlpha(accent, 0.35))
  add('--dsw-alias-bg-layer-1', layer1)
  add('--dsw-alias-bg-layer-2', layer2)
  add('--dsw-alias-bg-layer-3', layer3)
  add('--dsw-alias-bg-overlay', overlay)
  add('--dsw-alias-bg-module-platform', layer1)
  add('--dsw-alias-bg-multi-select', layer3)
  add('--dsw-alias-bg-skeleton', withAlpha(labelPrimary, p.dark ? 0.08 : 0.04))
  add('--dsw-alias-appearance-selected-fill', layer3)
  add('--dsw-alias-appearance-selected-border', borderStrong)
  add('--dsw-alias-settings-card-fill', layer2)
  add('--dsw-alias-settings-card-stroke', withAlpha(borderSoft, 0.75))

  // Borders.
  add('--dsw-alias-border-l1', withAlpha(borderSoft, 0.28))
  add('--dsw-alias-border-l2', withAlpha(borderSoft, 0.55))
  add('--dsw-alias-border-l2-darkmode-thin', withAlpha(borderSoft, 0.35))
  add('--dsw-alias-border-l3', withAlpha(borderSoft, 0.75))
  add('--dsw-alias-border-l4', borderSoft)
  add('--dsw-alias-border-selected', borderStrong)

  // Accent and brand.
  add('--dsw-alias-brand-primary', accent)
  add('--dsw-alias-brand-primary-invert', p.inversePrimary)
  add('--dsw-alias-brand-primary-new-colorprimary-new-color', accent)
  add('--dsw-alias-brand-text', labelPrimary)
  add('--dsw-alias-link', accent)

  // Buttons.
  add('--dsw-alias-button-contrast-fill', inverseBg)
  add('--dsw-alias-button-elevated-fill', layer3)
  add('--dsw-alias-button-floating-fill', layer2)
  add('--dsw-alias-button-floating-hover', layer3)
  add('--dsw-alias-button-ghost-active-border', borderSoft)
  add('--dsw-alias-button-ghost-active-fill', layer3)
  add('--dsw-alias-button-ghost-active-hover', highest)
  add('--dsw-alias-button-info-fill', accent)
  add('--dsw-alias-button-info-hover', infoHover)
  add('--dsw-alias-button-primary-dimmed', withAlpha(accent, 0.35))
  add('--dsw-alias-button-primary-fill', accent)
  add('--dsw-alias-button-primary-hover', primaryHover)

  // Cards and content.
  add('--dsw-alias-card-fill', layer1)
  add('--dsw-alias-card-fill-hover', layer2)
  add('--dsw-alias-card-tile-fill', withAlpha(labelPrimary, 0.05))
  add('--dsw-alias-interactive-bg-active', withAlpha(labelPrimary, 0.14))
  add('--dsw-alias-interactive-bg-hover', withAlpha(labelPrimary, 0.08))
  add('--dsw-alias-interactive-bg-hover-accent', withAlpha(accent, 0.18))
  add('--dsw-alias-interactive-bg-hover-danger', withAlpha(error, 0.12))
  add('--dsw-alias-interactive-bg-hover-solid', layer3)

  // Labels.
  add('--dsw-alias-label-caption', labelCaption)
  add('--dsw-alias-label-deep-diving', accent)
  add('--dsw-alias-label-deep-diving-shimmer', mix(accent, base, 0.45))
  add('--dsw-alias-label-dimmed', p.outlineVariant)
  add('--dsw-alias-label-document-preview', labelSecondary)
  add('--dsw-alias-label-on-color', onColor)
  add('--dsw-alias-label-primary', labelPrimary)
  add('--dsw-alias-label-primary-bluish', ensureContrast(p.onPrimaryContainer, [p.primaryContainer], 4.5, labelPrimary))
  add('--dsw-alias-label-primary-dimmed', mix(labelPrimary, base, 0.15))
  add('--dsw-alias-label-primary-foreground', primaryInk)
  add('--dsw-alias-label-primary-inverted', inverseInk)
  add('--dsw-alias-label-secondary', labelSecondary)
  add('--dsw-alias-label-shimmer', withAlpha(labelPrimary, 0.3))
  add('--dsw-alias-label-tertiary', labelTertiary)
  add('--dsw-alias-menu-icon', labelSecondary)

  // Markdown and code.
  add('--dsw-alias-markdown-citation', p.surfaceContainer)
  add('--dsw-alias-markdown-code-block-banner', p.surfaceContainer)
  add('--dsw-alias-markdown-code-block', p.surfaceContainerLow)
  add('--dsw-alias-markdown-code-segment-selected', p.surfaceContainerHigh)
  add('--dsw-alias-markdown-code-segment-unselected', p.surfaceContainerLow)
  add('--dsw-alias-markdown-inline-code', p.surfaceContainer)
  add('--dsw-alias-markdown-placeholder', p.surfaceContainerLow)
  add('--dsw-alias-markdown-tag', p.surfaceContainer)

  // Menus, popovers, tooltips, and toasts.
  add('--dsw-menu-surface-fill', menuSurface)
  add('--dsw-alias-menu-group-header-fill', menuGroupHeader)
  add('--dsw-specific-menu', menuSurface)
  add('--dsw-alias-toast-bg', inverseBg)
  add('--dsw-alias-toast-label', inverseInk)
  add('--dsw-alias-toast-action', inverseAction)
  add('--dsw-alias-tooltip-bg', inverseBg)
  add('--dsw-alias-tooltip-label', inverseInk)
  add('--dsw-alias-tooltip-key-bg', mix(inverseBg, inverseInk, 0.18))
  add('--dsw-alias-hovercard-bg', inverseBg)
  add('--dsw-alias-hovercard-label-primary', inverseInk)
  add('--dsw-alias-hovercard-label-secondary', inverseSecondary)
  add('--dsw-alias-hovercard-label-tertiary', inverseTertiary)
  add('--dsw-alias-hovercard-state-done', inverseDone)
  add('--dsw-alias-hovercard-state-error', inverseError)

  // States. Success and warning intentionally use Noctalia's terminal roles:
  // they are the palette's own semantic green/yellow, not an invented hue.
  add('--dsw-alias-state-business-primary', accent)
  add('--dsw-alias-state-business-tertiary', p.primaryContainer)
  add('--dsw-alias-state-done-primary', done)
  add('--dsw-alias-state-error-primary', error)
  add('--dsw-alias-state-error-secondary', errorSecondary)
  add('--dsw-alias-state-idle-primary', stateIdle)
  add('--dsw-alias-state-success-primary', success)
  add('--dsw-alias-state-success-secondary', successSecondary)
  add('--dsw-alias-state-success-tertiary', mix(base, success, diffStrength))
  add('--dsw-alias-state-warn-label', warn)
  add('--dsw-alias-state-warn-primary', warn)
  add('--dsw-alias-state-warn-secondary', warnSecondary)
  add('--dsw-alias-state-warn-tertiary', mix(base, warn, diffStrength))

  // Diff and syntax accents.
  add('--dsw-alias-code-diff-added', withAlpha(success, codeDiffStrength))
  add('--dsw-alias-code-diff-deleted', withAlpha(error, codeDiffStrength))
  add('--dsw-alias-file-diff-added-bg', mix(base, success, diffStrength))
  add('--dsw-alias-file-diff-added-gutter', mix(base, success, diffStrength * 0.65))
  add('--dsw-alias-file-diff-added-marker', success)
  add('--dsw-alias-file-diff-deleted-bg', mix(base, error, diffStrength))
  add('--dsw-alias-file-diff-deleted-gutter', mix(base, error, diffStrength * 0.65))
  add('--dsw-alias-file-diff-deleted-marker', error)

  add('--dsw-alias-chart-messages', accent)
  add('--dsw-alias-chart-system', chartSystem)
  add('--dsw-alias-chart-tools', chartTools)
  add('--dsw-alias-trajectory-accent', accent)

  add('--dsw-alias-json-tree-hover', withAlpha(labelPrimary, 0.05))
  add('--dsw-alias-json-tree-icon', labelTertiary)
  add('--dsw-alias-json-tree-keyword', done)
  add('--dsw-alias-json-tree-number', jsonBlue)
  add('--dsw-alias-json-tree-property', jsonCyan)
  add('--dsw-alias-json-tree-punctuation', labelPrimary)
  add('--dsw-alias-json-tree-string', success)

  // Scrolling.
  add('--dsw-alias-scrollbar-bg-l1', withAlpha(borderSoft, 0.55))
  add('--dsw-alias-scrollbar-bg-l2', withAlpha(borderSoft, 0.75))
  add('--dsw-alias-scrollbar-hover-l1', borderStrong)
  add('--dsw-alias-scrollbar-hover-l2', borderStrong)

  // Shared raised surfaces and DSH-specific slots.
  add('--dsw-specific-input-major', p.surfaceContainer)
  add('--dsw-specific-login-input', p.surfaceContainer)
  add('--dsw-specific-selector', p.surfaceContainerHigh)
  add('--dsw-specific-tip', p.surfaceContainerHigh)
  add('--dsw-specific-guide-hero', labelTertiary)
  add('--dsw-specific-bubble', p.surfaceContainerHigh)
  add('--dsw-specific-bubble-highlight', p.surfaceContainerHighest)
  add('--dsw-specific-file-upload-track', withAlpha(labelPrimary, 0.08))
  add('--dsw-specific-sidebar-fill', p.surfaceContainerLow)
  add('--dsw-specific-sidebar-nav-item-active', p.surfaceContainerHigh)
  add('--dsw-specific-sidebar-nav-item-active-accent', p.primaryContainer)
  add('--dsw-specific-sidebar-right-flash', accent)
  add('--dsw-alias-switch-thumb', firstColor(
    // Reuse the palette's raised neutral, not a hard-coded white.
    p.surfaceContainerHighest,
  ))
  add('--dsw-alias-turn-trigger-bg', p.surfaceContainerLow)
  add('--dsw-alias-turn-trigger-bg-hover', withAlpha(labelPrimary, 0.08))

  // Illustration palettes.
  add('--dsw-alias-illustration-background', p.surfaceContainerLow)
  add('--dsw-alias-illustration-backing', p.surfaceContainerHigh)
  add('--dsw-alias-illustration-detail', p.outlineVariant)
  add('--dsw-alias-illustration-inset', p.surfaceContainerHigh)
  add('--dsw-alias-illustration-shadow', p.surfaceContainerHigh)
  add('--dsw-alias-illustration-surface', p.surfaceContainerHigh)

  return tokens
}

/** Return a `{ token: { light, dark } }` override layer for one palette pair. */
export function buildTokenOverrides(paletteModes) {
  const modes = paletteModes !== null && typeof paletteModes === 'object' ? paletteModes : {}
  if (modes.light === undefined || modes.dark === undefined) {
    throw new Error('noctalia-theme: palette must contain both light and dark variants')
  }
  const light = buildModeTokens(modes.light)
  const dark = buildModeTokens(modes.dark)
  const overrides = {}
  for (const name of new Set([...Object.keys(light), ...Object.keys(dark)])) {
    const lightValue = light[name]
    const darkValue = dark[name]
    if (lightValue === undefined || darkValue === undefined) {
      throw new Error(`noctalia-theme: missing value for ${name}`)
    }
    overrides[name] = { light: lightValue, dark: darkValue }
  }
  return overrides
}
