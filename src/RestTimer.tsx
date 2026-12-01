import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Timer } from 'lucide-react'
import { extendRest, maxRestSeconds, pauseRest, resetRest, startRest, useRestClock } from './lib/rest-clock'
import './rest-timer.css'

export function RestTimer({ seconds, compact = false, workout }: { seconds: number; compact?: boolean; workout?:string }) {
  const { remaining, running, paused, finished } = useRestClock(seconds,workout)
  const active = running || paused
  const action = running ? 'Pausar' : paused ? 'Continuar' : finished ? 'Repetir' : 'Empezar'
  const state = finished ? 'Descanso terminado' : paused ? 'En pausa' : running ? 'En marcha' : 'Listo para empezar'
  const phase = running ? 'running' : finished ? 'finished' : undefined
  const previousPhase = useRef(phase)
  const [signal, setSignal] = useState<typeof phase>()
  useEffect(() => {
    if (previousPhase.current === phase) return
    previousPhase.current = phase
    setSignal(phase)
  }, [phase])
  const pulse = signal === phase ? signal : undefined
  const toggle = () => running ? pauseRest() : startRest(paused ? remaining : seconds,workout)
  const time = <strong role="timer" aria-label="Tiempo de descanso" aria-live="off">
    {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
  </strong>
  const icon = running ? <Pause size={16} aria-hidden="true"/> : <Play size={16} aria-hidden="true"/>
  const extend = active && <button type="button" className="rest-extend" disabled={remaining >= maxRestSeconds}
    aria-label="Añadir 15 segundos al descanso" onClick={extendRest}>+15 s</button>
  const restart = <button type="button" className="icon-button" aria-label="Reiniciar descanso" onClick={resetRest}>
    <RotateCcw size={17} aria-hidden="true"/></button>
  if(compact)return <section aria-label="Descanso entre series" className="rest-timer rest-timer--compact" data-rest-signal={pulse}>
    <div className="button-row rest-actions">
      <button type="button" className="rest-toggle rest-main-action" aria-label={action+' descanso'} disabled={seconds===0} data-running={running||undefined} onClick={toggle}>
        {icon}<span>Descanso</span>{time}
      </button>
      {extend}
      {(active||finished)&&restart}
    </div>
    <p role="status" className={finished||paused?'rest-status':'sr-only'}>{state}</p>
  </section>
  return <section aria-label="Descanso entre series" className="card rest-timer" data-rest-signal={pulse}>
    <div className="rest-readout">
      <p className="eyebrow"><Timer size={15} aria-hidden="true"/>Descanso orientativo</p>
      {time}
      <p role="status">{state}</p>
    </div>
    <div className="button-row rest-actions">
      <button type="button" className="primary rest-main-action" aria-label={action + ' descanso'} disabled={seconds === 0} onClick={toggle}>
        {icon}{action} descanso
      </button>
      {extend}{restart}
    </div>
  </section>
}
