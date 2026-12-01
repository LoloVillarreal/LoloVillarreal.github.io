import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react'
import './workout-screen-awake.css'

type ScreenState = 'idle' | 'active' | 'unavailable'
const ScreenAwakeContext = createContext<{
  enabled: boolean
  supported: boolean
  state: ScreenState
  onChange: (enabled: boolean) => void
} | null>(null)

function useScreenWakeLock(enabled: boolean) {
  const [state, setState] = useState<ScreenState>('idle')

  useEffect(() => {
    setState('idle')
    if (!enabled) return

    let active = true
    let suspended = false
    let requesting = false
    let lock: WakeLockSentinel | undefined
    const visible = () => !suspended && document.visibilityState === 'visible'

    function onRelease() {
      lock = undefined
      setState(visible() ? 'unavailable' : 'idle')
    }

    function release() {
      const current = lock
      lock = undefined
      current?.removeEventListener('release', onRelease)
      void current?.release().catch(() => {})
    }

    async function acquire() {
      if (!active || !visible() || requesting || lock) return
      requesting = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (!active || !visible()) {
          await next.release()
          return
        }
        if (next.released) {
          setState('unavailable')
          return
        }
        lock = next
        lock.addEventListener('release', onRelease, { once: true })
        setState('active')
      } catch {
        if (active && visible()) setState('unavailable')
      } finally {
        requesting = false
      }
    }

    function syncVisibility() {
      if (visible()) void acquire()
      else {
        release()
        setState('idle')
      }
    }
    function suspend() { suspended = true; syncVisibility() }
    function restore() { suspended = false; syncVisibility() }

    document.addEventListener('visibilitychange', syncVisibility)
    window.addEventListener('pagehide', suspend)
    window.addEventListener('pageshow', restore)
    void acquire()
    return () => {
      active = false
      document.removeEventListener('visibilitychange', syncVisibility)
      window.removeEventListener('pagehide', suspend)
      window.removeEventListener('pageshow', restore)
      release()
    }
  }, [enabled])

  return enabled ? state : 'idle'
}

export function WorkoutScreenAwake({ enabled, inWorkout, onChange, children }: {
  enabled: boolean
  inWorkout: boolean
  onChange: (enabled: boolean) => void
  children: ReactNode
}) {
  const supported = typeof navigator.wakeLock?.request === 'function'
  const state = useScreenWakeLock(supported && enabled && inWorkout)
  return <ScreenAwakeContext.Provider value={{ enabled, supported, state, onChange }}>{children}</ScreenAwakeContext.Provider>
}

export function WorkoutScreenOption({ compact }: { compact?: boolean }) {
  const screen = useContext(ScreenAwakeContext)
  const descriptionId = useId()
  if (!screen) return null
  const description = !screen.supported ? 'Este navegador no admite esta opción.'
    : screen.state === 'active' ? 'Activa durante el entrenamiento.'
      : screen.state === 'unavailable' ? 'El dispositivo no permite activarla ahora.'
        : compact ? 'Mientras entrenas en esta pantalla.' : 'Durante el entrenamiento · En este dispositivo.'

  return <label className="workout-screen-option">
    <span><strong>Mantener pantalla encendida</strong><small id={descriptionId} role="status">{description}</small></span>
    <input type="checkbox" aria-label="Mantener pantalla encendida" aria-describedby={descriptionId} checked={screen.enabled}
      disabled={!screen.supported && !screen.enabled} onChange={event => screen.onChange(event.currentTarget.checked)}/>
  </label>
}
