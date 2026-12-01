import { Pause, Play, RotateCcw, Timer } from 'lucide-react'
import { extendRest, maxRestSeconds, pauseRest, resetRest, startRest, useRestClock } from './lib/rest-clock'
import './rest-timer.css'

export function RestTimer({ seconds, compact = false, workout }: { seconds: number; compact?: boolean; workout?:string }) {
  const { remaining, running, paused, finished } = useRestClock(seconds,workout)
  const active = running || paused
  const action = running ? 'Pausar' : paused ? 'Continuar' : finished ? 'Repetir' : 'Empezar'
  const state = finished ? 'Descanso terminado' : paused ? 'En pausa' : running ? 'En marcha' : 'Listo para empezar'
  const toggle = () => running ? pauseRest() : startRest(paused ? remaining : seconds,workout)
  return <section aria-label="Descanso entre series" className={'card rest-timer' + (compact ? ' rest-timer--compact' : '')}>
    <div className="rest-readout">
      <p className="eyebrow"><Timer size={15} aria-hidden="true"/>{compact ? 'Descanso' : 'Descanso orientativo'}</p>
      <strong role="timer" aria-label="Tiempo de descanso" aria-live="off">
        {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
      </strong>
      <p role="status" className={compact && !finished && !paused ? 'sr-only' : undefined}>{state}</p>
    </div>
    <div className="button-row rest-actions">
      <button type="button" className="primary" aria-label={action + ' descanso'} disabled={seconds === 0} onClick={toggle}>
        {running ? <Pause size={16} aria-hidden="true"/> : <Play size={16} aria-hidden="true"/>}
        {compact ? action : action + ' descanso'}
      </button>
      {active && <button type="button" className="rest-extend" disabled={remaining >= maxRestSeconds}
        aria-label="Añadir 15 segundos al descanso" onClick={extendRest}>+15 s</button>}
      {(!compact || active || finished) && <button type="button" className="icon-button" aria-label="Reiniciar descanso" onClick={resetRest}>
        <RotateCcw size={17} aria-hidden="true"/></button>}
    </div>
  </section>
}
