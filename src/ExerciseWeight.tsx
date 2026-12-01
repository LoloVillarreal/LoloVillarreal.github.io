import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Calculator, ChevronRight } from 'lucide-react'
import type { LatestHipMark } from './lib/gym-inventory'
import { barbellHipThrustId } from './lib/hip-goal'
import { weightFormat } from './lib/weight-format'
import { parseDate } from './lib/dates'
import './exercise-weight.css'

type WeightTools={calculator:ReactElement; hipMark?:LatestHipMark; prepareHip?:(load?:number)=>void}
const WeightCalculator = createContext<WeightTools | null>(null)
export const ExerciseWeightProvider = WeightCalculator.Provider

export function ExerciseWeightButton({ exerciseName, hevyId, compact=false }: { exerciseName: string; hevyId: string; compact?:boolean }) {
  const tools = useContext(WeightCalculator)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement|null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const exerciseId = useId()
  const lastMarkId = useId()

  useLayoutEffect(() => {
    const sheet = dialog.current
    if (!open || !sheet) return
    sheet.showModal()
    return () => { if (sheet.open) sheet.close() }
  }, [open])

  function returnToExercise() {
    dialog.current?.close()
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  if (!tools) return null
  const hip=hevyId===barbellHipThrustId
  const last=hip?tools.hipMark:undefined
  function openCalculator(button:HTMLButtonElement,load?:number) {
    trigger.current=button
    if(hip)tools?.prepareHip?.(load)
    setOpen(true)
  }
  return <>
    <div className="exercise-weight-actions">
      <button type="button" className="exercise-weight-open" aria-haspopup="dialog" onClick={e=>openCalculator(e.currentTarget)}>
        <Calculator size={17} aria-hidden="true"/> Calcular peso
      </button>
      {!compact&&last?.hipThrustKg!==undefined&&<button type="button" className="exercise-last-load" aria-label="Usar este peso"
        aria-describedby={lastMarkId} aria-haspopup="dialog" onClick={e=>openCalculator(e.currentTarget,last.hipThrustKg)}>
        <span className="last-load-copy" id={lastMarkId}><small>{last.source==='barbell'?'Última sesión con barra':'Última marca manual'}<span className="last-load-detail"> · <time dateTime={last.date}>{new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',year:'numeric'}).format(parseDate(last.date))}</time></span></small>
          <strong>{weightFormat.format(last.hipThrustKg)} kg<span className="last-load-detail">{last.hipThrustReps!==undefined?` × ${last.hipThrustReps} reps`:''}{last.source==='barbell'&&<small> · máx. del día</small>}</span></strong></span>
        <span className="last-load-action"><span>Usar este peso</span><ChevronRight size={14} aria-hidden="true"/></span>
      </button>}
    </div>
    {open && createPortal(
      <dialog ref={dialog} className="exercise-weight-sheet" aria-labelledby={titleId} aria-describedby={exerciseId}
        onCancel={event => {
          event.stopPropagation()
          if (event.target !== event.currentTarget) return
          event.preventDefault()
          returnToExercise()
        }}>
        <header className="exercise-weight-toolbar">
          <button type="button" className="text-button" onClick={returnToExercise}><ArrowLeft size={17} aria-hidden="true"/>Volver al ejercicio</button>
          <h2 id={titleId}>Calcular peso</h2>
        </header>
        <div className="exercise-weight-body">
          <p className="exercise-weight-name" id={exerciseId}>{exerciseName}</p>
          {compact&&last?.hipThrustKg!==undefined&&<button type="button" className="text-button exercise-use-load"
            onClick={()=>tools.prepareHip?.(last.hipThrustKg)}>
            Usar {weightFormat.format(last.hipThrustKg)} kg {last.source==='barbell'?'de la última sesión':'de la última marca'}
          </button>}
          {tools.calculator}
        </div>
      </dialog>, document.body
    )}
  </>
}
