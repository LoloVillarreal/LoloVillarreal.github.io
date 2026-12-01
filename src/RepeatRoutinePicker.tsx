import { useEffect, useId, useRef, useState } from 'react'
import { CalendarDays, RotateCcw, X } from 'lucide-react'
import { isoDate } from './lib/dates'
import { nextRepeatDate, repeatDateIssue, type RepeatSelection, type RepeatSource } from './lib/repeat-routine'
import { trainingEntryValid } from './lib/training-plan'

export function RepeatRoutinePicker({ source, values, pendingDate, onReview, onCancel }: {
  source: RepeatSource
  values: Record<string, unknown>
  pendingDate?: string
  onReview: (selection: RepeatSelection) => void
  onCancel?: () => void
}) {
  const titleId = useId()
  const answerId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const inline = !!onCancel
  const today = isoDate()
  const [date, setDate] = useState(() => inline ? nextRepeatDate(today, values, pendingDate) : '')
  useEffect(() => { if (inline) heading.current?.focus({ preventScroll: true }) }, [inline])
  const issue = repeatDateIssue(date, today, values, pendingDate)
  const key = 'training:' + date
  const current = values[key]
  const previous = !issue && trainingEntryValid(key, current) ? current : undefined
  const open = () => {
    setDate(nextRepeatDate(today, values, pendingDate))
    dialog.current?.showModal()
  }

  const controls = <>
      <header><h2 id={titleId} ref={heading} tabIndex={inline ? -1 : undefined}>{inline ? 'Revisar fecha' : 'Repetir rutina'}</h2><button className="icon-button" type="button" aria-label="Cerrar" onClick={() => onCancel ? onCancel() : dialog.current?.close()}><X size={19} aria-hidden="true"/></button></header>
      <p className="repeat-routine-name"><strong>{source.plan.title}</strong><span>{source.plan.exercises.length} {source.plan.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}</span></p>
      {source.review !== 'same' && <p className="small-note">{source.review === 'legacy' ? 'El registro antiguo no incluye ejercicios. Revisa la selección del plan guardado de ese día.' : 'La rutina se reconstruyó con los ejercicios registrados y sus parámetros de partida.'}{source.omitted > 0 && ` Faltan ejercicios en la selección (${source.omitted}). Puedes añadirlos en la revisión.`}</p>}
      <form onSubmit={event => {
        event.preventDefault()
        if (issue) return
        dialog.current?.close()
        onReview({ date, previous })
      }}>
        <label><span><CalendarDays size={16} aria-hidden="true"/>Fecha del nuevo entrenamiento</span>
          <input type="date" min={today} value={date} required aria-describedby={answerId} aria-invalid={!!issue || undefined}
            onChange={event => setDate(event.target.value)} />
        </label>
        <p id={answerId} role="status" className={issue || previous ? 'repeat-routine-notice' : 'small-note'}>
          {issue || (previous ? `Ya hay un plan ese día: ${previous.title}. Podrás revisarlo antes de confirmar el reemplazo.` : 'Podrás ajustar los ejercicios antes de guardar.')}
        </p>
        <button className="primary full" disabled={!!issue}>Revisar ejercicios</button>
      </form>
    </>

  if(inline)return <section className="card repeat-routine-picker" aria-labelledby={titleId}>{controls}</section>
  return <>
    <button className="secondary repeat-routine-open" type="button" aria-haspopup="dialog" onClick={open}>
      <RotateCcw size={17} aria-hidden="true"/>Repetir rutina
    </button>
    <dialog className="repeat-routine-dialog repeat-routine-picker" ref={dialog} aria-labelledby={titleId}>
      {controls}
    </dialog>
  </>
}
