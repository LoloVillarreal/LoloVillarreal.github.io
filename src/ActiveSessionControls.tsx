import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Ellipsis, Flag, Pause, Play, Timer } from 'lucide-react'
import { AttendanceControl } from './TrainingCalendar'
import { WorkoutScreenOption } from './WorkoutScreenAwake'
import { elapsedSeconds, formatSessionDuration, useElapsedSeconds, type SessionClock } from './lib/guide-position'
import type { WorkoutDay } from './types'
import type { Attendance } from './lib/attendance'
import type { SetLog } from './lib/workout-sets'
import './active-session.css'

export type SessionReview = 'finish' | 'discard' | null

type Props = {
  day: WorkoutDay
  cardioActivity?: string
  setLog?: SetLog
  date: string
  clock?: SessionClock
  review: SessionReview
  setReview: (review: SessionReview) => void
  pause: () => void
  resume: () => void
  minimize?: () => void
  continueWorkout?: () => void
  unavailable?: string
  discard: () => void
  onRegistered: () => void
  notify: (message: string) => void
  submission?:Attendance
  prepareSubmission?:(receipt:Attendance)=>boolean
  pendingSave: boolean
}

export function ActiveSessionControls({day,date,cardioActivity,setLog,clock,review,setReview,pause,resume,minimize,continueWorkout,unavailable,discard,onRegistered,notify,pendingSave,submission,prepareSubmission}:Props) {
  const seconds = useElapsedSeconds(clock)
  const paused = clock?.runningSince === null
  const state = paused ? 'Entrenamiento en pausa' : 'Entrenamiento en curso'
  const compact = !!minimize
  const pauseLabel = paused ? 'Reanudar' : clock ? 'Pausar' : 'Iniciar cronómetro'
  const [optionsOpen, setOptionsOpen] = useState(false)
  const optionsButton = useRef<HTMLButtonElement>(null)
  const optionsId = useId()
  const timerLabel = useId()
  const headingId = useId()
  const descriptionId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const stay = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLElement|null>(null)
  const [saving,setSaving] = useState(false)

  useEffect(() => {
    if (!review || !dialog.current) return
    const element = dialog.current
    const previous = opener.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    opener.current=null
    element.showModal()
    stay.current?.focus()
    return () => {
      element.close()
      if(previous?.isConnected)previous.focus({preventScroll:true})
    }
  }, [review])

  function stopClock() {
    const duration = elapsedSeconds(clock)
    if (clock && !paused) pause()
    return duration ?? undefined
  }

  const timer = <strong role="timer" aria-live="off" aria-labelledby={timerLabel} className={seconds===null?'unknown-time':undefined}>
    {seconds===null?'Sin medir':formatSessionDuration(seconds)}
  </strong>
  const pauseButton = <button type="button" className="secondary live-pause" aria-label={pauseLabel}
    title={pauseLabel} onClick={paused||!clock?resume:pause}>
    {paused||!clock?<Play size={17} aria-hidden="true"/>:<Pause size={17} aria-hidden="true"/>}
    <span>{pauseLabel}</span>
  </button>
  const finishButton = !unavailable && <button type="button" className={compact||continueWorkout?'secondary':'primary'} aria-haspopup="dialog"
    onClick={e=>{opener.current=e.currentTarget;setReview('finish')}}><Flag size={16} aria-hidden="true"/>Finalizar</button>
  const cancelButton = <button type="button" className="live-discard" disabled={pendingSave} aria-haspopup="dialog"
    onClick={e=>{opener.current=e.currentTarget;setReview('discard')}}>Cancelar entrenamiento</button>
  const status = <strong className="live-session-state" data-paused={paused}><span aria-hidden="true"/>{state}</strong>

  return <section className={'live-session-panel'+(compact?' live-session-panel--compact':'')} aria-label="Estado del entrenamiento">
    {compact ? <>
      <div className="live-controls-line">
        <div className="live-compact-clock">
          <span id={timerLabel} className="sr-only">Tiempo de entrenamiento · {state}</span>
          <small aria-hidden="true">{paused?'En pausa':'En curso'}</small>{timer}
        </div>
        {pauseButton}{finishButton}
        <button type="button" className="live-minimize" aria-label="Minimizar" title="Minimizar entrenamiento" onClick={minimize}><ChevronDown size={20} aria-hidden="true"/></button>
        <button ref={optionsButton} type="button" className="live-options" aria-label="Más opciones del entrenamiento" title="Más opciones"
          aria-expanded={optionsOpen} aria-controls={optionsId} onClick={()=>setOptionsOpen(!optionsOpen)}>
          <Ellipsis size={20} aria-hidden="true"/>
        </button>
      </div>
      <div id={optionsId} hidden={!optionsOpen} className="live-extra" onKeyDown={event=>{
        if(event.key==='Escape'){setOptionsOpen(false);optionsButton.current?.focus()}
      }}><WorkoutScreenOption compact/>{cancelButton}</div>
    </> : <>
      <header>{status}</header>
      <div className="live-session-time">
        <div><span id={timerLabel}><Timer size={15} aria-hidden="true"/>Tiempo de entrenamiento</span>{timer}</div>
        {!(continueWorkout&&paused)&&pauseButton}
      </div>
      {unavailable&&<p>{unavailable}</p>}
      {continueWorkout&&<button type="button" className="primary full live-session-return" onClick={()=>{if(paused)resume();continueWorkout()}}>
        <Play size={17} aria-hidden="true"/>{paused?'Reanudar entrenamiento':'Continuar entrenamiento'}
      </button>}
      <div className="live-session-actions">{finishButton}{cancelButton}</div>
    </>}
    {review && <dialog ref={dialog} className="live-session-dialog" aria-labelledby={headingId} aria-describedby={descriptionId}
      onCancel={event=>{event.preventDefault();if(!saving)setReview(null)}}>
      <h2 id={headingId}>{review==='discard'?'¿Cancelar este entrenamiento?':'¿Finalizar entrenamiento?'}</h2>
      <p id={descriptionId}>{review==='discard'
        ?'Se descartarán el tiempo y las series anotadas en esta sesión. Tu rutina y tus entrenamientos anteriores se conservarán.'
        :'Al guardar, el resumen quedará en tu calendario y la sesión contará en Progreso.'}</p>
      {review==='finish'&&<div className="live-review-summary"><strong>{day.title}</strong>
        {seconds!==null&&<span>Tiempo de entrenamiento <b>{formatSessionDuration(seconds)}</b></span>}
        {day.type==='strength'&&setLog&&<span>Series anotadas <b>{Object.values(setLog).reduce((n,rows)=>n+rows.length,0)}</b></span>}</div>}
      <div className="live-review-actions">
        {review==='finish'&&<AttendanceControl date={date} day={day} cardioActivity={cardioActivity} setLog={setLog} notify={notify} finishGuide onRegistered={onRegistered}
          sessionReview={{stopClock,setBusy:setSaving,submission,prepare:prepareSubmission}}/>}
        <button type="button" ref={stay} className={review==='discard'?'primary full':'secondary full'} disabled={saving} onClick={()=>setReview(null)}>
          {paused?'Volver a la sesión':'Seguir entrenando'}
        </button>
        {review==='discard'&&<button type="button" className="live-discard" disabled={pendingSave} onClick={discard}>Descartar sesión</button>}
      </div>
    </dialog>}
  </section>
}
