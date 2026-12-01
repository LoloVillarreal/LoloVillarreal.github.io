import { Activity, ChevronRight, Timer } from 'lucide-react'
import { useId } from 'react'
import { attendanceEntryValid } from './lib/attendance'
import { shortDate } from './lib/dates'
import { exerciseById, exerciseImage } from './lib/exercise-library'
import { ownsConfirmedReceipt, currentExerciseIndex, formatSessionDuration, useElapsedSeconds, type GuidePosition } from './lib/guide-position'
import { trainingEntryValid } from './lib/training-plan'
import './workout-return.css'

export function pendingWorkout(reader: GuidePosition | null, values: Record<string, unknown>, today: string, confirmed = values, complete = true) {
  if (!reader || reader.date > today) return null
  const { date } = reader
  const saved = values['training:' + date] ?? (!complete?reader.plan:undefined)
  const receipt=confirmed['attendance:'+date]
  if(ownsConfirmedReceipt(reader,receipt))return null
  const conflict=attendanceEntryValid('attendance:'+date,receipt)
  if(conflict && (reader.clock||reader.setLog||reader.plan)){
    return {date,index:reader.index,clock:reader.clock,routine:'Borrador de entrenamiento',title:'Revisar mi borrador',image:undefined,
      detail:shortDate(date)+' · Hay otro registro de esta fecha',conflict:true,awaiting:false}
  }
  if(reader.submission && !conflict)return {
    date,index:reader.index,clock:reader.clock,routine:reader.submission.title,title:'Ver resumen pendiente',image:undefined,
    detail:shortDate(date)+' · Pendiente de confirmar en tu cuenta',conflict:false,awaiting:true}
  if (!trainingEntryValid('training:' + date, saved) || saved.type === 'recovery') return null
  if (attendanceEntryValid('attendance:' + date, confirmed['attendance:' + date])) return null

  const index = currentExerciseIndex(reader,saved.exercises)
  const exercise = exerciseById.get(saved.exercises[index]?.exerciseId)
  if (saved.type === 'strength' && !exercise) return null
  const step = exercise ? `Ejercicio ${index + 1} de ${saved.exercises.length}` : `Cardio · ${saved.cardio.minutes} min previstos`
  return {
    date, index, conflict:false,awaiting:false,clock: reader.clock, routine: saved.title, title: exercise?.name ?? saved.title, image: exercise && exerciseImage(exercise),
    detail: date === today ? step : `${shortDate(date)} · ${step}`,
  }
}

export type PendingWorkout = NonNullable<ReturnType<typeof pendingWorkout>>

export function WorkoutReturn({ workout, typing = false, home = false, onResume }: {
  workout: PendingWorkout; typing?: boolean; home?: boolean; onResume: () => void
}) {
  const seconds = useElapsedSeconds(workout.clock)
  const paused = workout.clock?.runningSince === null
  const state = workout.conflict?'Borrador pendiente de revisar':workout.awaiting?'Resumen pendiente':!workout.clock ? 'Sesión pendiente' : paused ? 'Entrenamiento en pausa' : 'Entrenamiento en curso'
  const action = workout.conflict?'Revisar':workout.awaiting?'Ver resumen':paused ? 'Reanudar' : 'Continuar'
  const timeId = useId()
  return <section className={'workout-return'+(home?' workout-return--home':'')} data-typing={typing || undefined} aria-label={state}>
    <div className="workout-return-heading">
      <span className="workout-return-state"><i data-paused={paused || undefined} aria-hidden="true"/>{state}</span>
      {seconds !== null && <span id={timeId} className="workout-return-time" role="timer" aria-live="off">
        <Timer size={15} aria-hidden="true"/><span className="sr-only">Tiempo de entrenamiento </span>{formatSessionDuration(seconds)}
      </span>}
    </div>
    {home && workout.routine !== workout.title && <h2 className="workout-return-title">{workout.routine}</h2>}
    <button type="button" className="workout-return-open" aria-label={action+' entrenamiento · '+workout.title+' · '+workout.detail}
      aria-describedby={seconds === null ? undefined : timeId} onClick={onResume}>
      <span className="workout-return-art" aria-hidden="true">
        {workout.image ? <img src={workout.image} alt="" width="40" height="40" onError={event=>{
          const img=event.currentTarget
          if(!img.src.endsWith('/exercise-placeholder.svg'))img.src='./exercise-placeholder.svg'
        }}/> : <Activity size={20}/>}
      </span>
      <span className="workout-return-copy"><small>{workout.detail}</small><strong>{workout.title}</strong></span>
      <span className="workout-return-action">{action}<ChevronRight size={16} aria-hidden="true"/></span>
    </button>
  </section>
}
