window.__ModuleLoader__.load({
  id: '@local/noctalia-theme',
  factory(require) {
    const BOOT_KEY = '__DSH_NOCTALIA_THEME__'
    const ROUTE = '/noctalia-theme/state'
    const SOURCE = '@local/noctalia-theme'
    const PACKAGE_NAME = '@local/noctalia-theme'
    const POLL_INTERVAL_MS = 2000
    const LOCALE_NAMESPACE = 'noctaliaTheme.status'

    const DICTIONARIES = {
      en: {
        'status.syncing': 'Syncing…',
        'status.synced': 'Synced',
        'status.waiting': 'Waiting for Noctalia',
        'status.error': 'Sync error',
        'hint.syncing': 'Waiting for the first palette from Noctalia.',
        'hint.synced': 'The active Noctalia palette is applied.',
        'hint.waiting': 'Noctalia is unavailable. The plugin retries every 10 seconds; the last synced palette stays applied if one exists.',
        'hint.error': 'The theme state could not be read. Check that noctalia is available and inspect the DSH logs.',
      },
      ru: {
        'status.syncing': 'Синхронизация…',
        'status.synced': 'Синхронизировано',
        'status.waiting': 'Ожидание Noctalia',
        'status.error': 'Ошибка синхронизации',
        'hint.syncing': 'Ожидание первой палитры от Noctalia.',
        'hint.synced': 'Активная палитра Noctalia применена.',
        'hint.waiting': 'Noctalia недоступна. Плагин повторяет попытку каждые 10 секунд; последняя синхронизированная палитра остаётся применённой, если она уже есть.',
        'hint.error': 'Не удалось прочитать состояние темы. Проверьте доступность noctalia и журнал DSH.',
      },
    }

    const BADGE_BASE_STYLE = {
      display: 'inline-flex',
      alignItems: 'center',
      borderRadius: '999px',
      cornerShape: 'round',
      padding: '0 7px',
      height: '18px',
      fontSize: '10px',
      lineHeight: '1',
      fontWeight: 500,
      whiteSpace: 'nowrap',
    }

    const BADGE_TONES = {
      syncing: {
        color: 'var(--dsw-alias-state-business-primary)',
        background: 'color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent)',
      },
      synced: {
        color: 'var(--dsw-alias-state-success-primary)',
        background: 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent)',
      },
      waiting: {
        color: 'var(--dsw-alias-state-warn-primary)',
        background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent)',
      },
      error: {
        color: 'var(--dsw-alias-state-error-primary)',
        background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent)',
      },
    }

    return {
      inject: ['theme'],
      apply(ctx) {
        let fingerprint = ''
        let layer
        let failure = ''
        let status = { kind: 'syncing', detail: '' }
        const statusListeners = new Set()

        const publishStatus = (kind, detail = '') => {
          const nextDetail = typeof detail === 'string' ? detail : ''
          if (status.kind === kind && status.detail === nextDetail) return
          status = { kind, detail: nextDetail }
          for (const listener of statusListeners) listener()
        }

        const subscribeStatus = listener => {
          statusListeners.add(listener)
          return () => { statusListeners.delete(listener) }
        }

        const getStatus = () => status

        const reportFailure = message => {
          if (message === failure) return
          failure = message
          console.warn(`[noctalia-theme] ${message}`)
        }

        const applySnapshot = snapshot => {
          if (snapshot === null || typeof snapshot !== 'object') {
            publishStatus('error', 'invalid palette snapshot')
            return false
          }
          const tokens = snapshot.tokens
          if (tokens === null || typeof tokens !== 'object' || Array.isArray(tokens)) {
            publishStatus('error', 'invalid palette snapshot')
            return false
          }

          const info = snapshot.status
          if (info !== null && typeof info === 'object' && info.state === 'stale') {
            publishStatus('waiting', typeof info.detail === 'string' ? info.detail : '')
          } else if (info !== null && typeof info === 'object' && info.state === 'starting') {
            publishStatus('syncing', typeof info.detail === 'string' ? info.detail : '')
          } else {
            publishStatus('synced')
          }
          failure = ''

          const key = typeof snapshot.fingerprint === 'string' && snapshot.fingerprint.length > 0
            ? snapshot.fingerprint
            : JSON.stringify(tokens)
          if (key === fingerprint) return true
          const previous = layer
          layer = ctx.theme.overrideTokens(SOURCE, tokens)
          if (typeof previous === 'function') previous()
          fingerprint = key
          return true
        }

        ctx.effect(() => {
          let stopped = false
          let polling = false
          const controller = new AbortController()
          const view = typeof document === 'undefined' ? undefined : document

          const poll = async force => {
            if (stopped || polling) return
            if (typeof fetch !== 'function') return
            if (force !== true && view?.visibilityState === 'hidden') return
            polling = true
            try {
              const response = await fetch(ROUTE, {
                method: 'GET',
                credentials: 'same-origin',
                cache: 'no-store',
                headers: { accept: 'application/json' },
                signal: controller.signal,
              })
              if (response.status === 503) {
                let body
                try {
                  body = await response.json()
                } catch {
                  // A proxy or an older Host may answer without a JSON body.
                }
                const info = body !== null && typeof body === 'object' ? body.status : undefined
                const waiting = info !== null && typeof info === 'object' && info.state === 'stale'
                publishStatus(
                  waiting ? 'waiting' : 'syncing',
                  info !== null && typeof info === 'object' && typeof info.detail === 'string' ? info.detail : '',
                )
                failure = ''
                return
              }
              if (!response.ok) {
                const message = `theme state request returned HTTP ${response.status}`
                reportFailure(message)
                publishStatus('error', message)
                return
              }
              failure = ''
              applySnapshot(await response.json())
            } catch (error) {
              if (!stopped) {
                const message = error instanceof Error ? error.message : String(error)
                reportFailure(message)
                publishStatus('error', message)
              }
            } finally {
              polling = false
            }
          }

          const onVisibility = () => {
            if (view?.visibilityState === 'visible') void poll(true)
          }

          try {
            const bootSnapshot = globalThis[BOOT_KEY]
            if (bootSnapshot !== undefined) applySnapshot(bootSnapshot)
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            reportFailure(message)
            publishStatus('error', message)
          }

          // Polling covers palette changes after the page has loaded; the boot
          // snapshot applies the palette before the first poll.
          const timer = setInterval(() => { void poll() }, POLL_INTERVAL_MS)
          view?.addEventListener('visibilitychange', onVisibility)
          // One request on activation applies the palette even when the page
          // is in a background tab; later ticks may pause while hidden.
          void poll(true)

          return () => {
            stopped = true
            clearInterval(timer)
            view?.removeEventListener('visibilitychange', onVisibility)
            controller.abort()
            if (typeof layer === 'function') layer()
            layer = undefined
            fingerprint = ''
          }
        })

        // The status badge is optional UI: theme sync itself must keep working
        // if the slots/locale services or React are absent from a composition.
        if (typeof ctx.inject === 'function') {
          ctx.inject(['slots', 'locale'], scope => {
            try {
              if (typeof require !== 'function') return
              const React = require('react')
              if (typeof React?.createElement !== 'function' || typeof React?.useSyncExternalStore !== 'function') return

              const SyncStatusBadge = props => {
                const current = React.useSyncExternalStore(subscribeStatus, getStatus)
                const subject = props.subject
                if (subject === null || typeof subject !== 'object' || subject.kind === 'item'
                  || subject.pkg === null || typeof subject.pkg !== 'object'
                  || subject.pkg.name !== PACKAGE_NAME || subject.pkg.enabled !== true) return null
                if (typeof props.t !== 'function') return null
                const keys = {
                  syncing: ['status.syncing', 'hint.syncing'],
                  synced: ['status.synced', 'hint.synced'],
                  waiting: ['status.waiting', 'hint.waiting'],
                  error: ['status.error', 'hint.error'],
                }
                const [labelKey, hintKey] = keys[current.kind] ?? keys.error
                const tone = BADGE_TONES[current.kind] ?? BADGE_TONES.error
                const hint = props.t(hintKey)
                const detail = typeof current.detail === 'string' ? current.detail : ''
                const shortened = detail.length > 240 ? `${detail.slice(0, 240)}…` : detail
                return React.createElement('span', {
                  title: shortened.length > 0 ? `${hint}: ${shortened}` : hint,
                  style: { ...BADGE_BASE_STYLE, ...tone },
                  'data-noctalia-theme-status': current.kind,
                }, props.t(labelKey))
              }

              scope.effect(
                () => scope.locale.register(LOCALE_NAMESPACE, DICTIONARIES),
                'noctalia-theme: status locale',
              )
              scope.effect(
                () => scope.slots.inject('plugins.detail.badge', () => scope.slots.register({
                  name: 'plugins.detail.badge',
                  id: 'noctalia-theme.sync-status',
                  locale: LOCALE_NAMESPACE,
                }, SyncStatusBadge)),
                'noctalia-theme: sync status badge',
              )
            } catch (error) {
              console.warn('[noctalia-theme] status badge unavailable:', error)
            }
          })
        }
      },
    }
  },
})
