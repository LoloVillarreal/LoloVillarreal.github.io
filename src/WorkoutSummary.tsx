import { useId, useMemo, type ReactNode } from 'react'
import { Award, CircleCheck, Clock3, Layers } from 'lucide-react'
import type { Attendance } from './lib/attendance'
import type { PerformedExercise } from './lib/workout-sets'
import { exerciseLoadLabel } from './lib/exercise-library'
import { recordedExerciseId } from './lib/previous-exercise-sets'
import { sessionLoadHighlights } from './lib/session-highlights'
import { parseDate } from './lib/dates'
import { formatSessionDuration } from './lib/guide-position'
import './workout-summary.css'
import { weightFormat } from './lib/weight-format'

const summaryDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })

const units = { reps: 'reps', seconds: 's', meters: 'm' }

function LoggedSets({ exercise, name }: { exercise: PerformedExercise; name: string }) {
  const label=exerciseLoadLabel(recordedExerciseId(name,exercise.hevyId))
  return <dl className="summary-sets" aria-label={`Series anotadas de ${name}`}>
    {exercise.sets.map(set => <div key={set.number}>
      <dt>Serie {set.number}</dt>
      <dd>{[
        set.kg !== undefined && `${weightFormat.format(set.kg)} kg${label==='Peso'?'':' de '+label.toLocaleLowerCase('es')}`,
        set.amount !== undefined && `${set.amount} ${units[exercise.unit]}${exercise.perSide?' por lado':''}`,
      ].filter(Boolean).join(' · ')}</dd>
    </div>)}
  </dl>
}

export function WorkoutSummary({ entry, confirmedValues, repeat }: { entry: Attendance; confirmedValues?: Record<string, unknown>; repeat?: ReactNode }) {
  const headingId = useId()
  const strength = entry.type === 'strength'
  const names = entry.exerciseNames
  const series = entry.performedSets?.reduce((sum, group) => sum + group.sets.length, 0)
  const highlights = useMemo(() => sessionLoadHighlights(entry, confirmedValues), [entry, confirmedValues])

  return <section className="workout-summary" id={`workout-summary-${entry.date}`} tabIndex={-1} aria-labelledby={headingId}>
    <header>
      <h2 id={headingId}><CircleCheck size={16} aria-hidden="true"/>Resumen del entrenamiento</h2>
      <h3>{entry.title}</h3>
      <p><time dateTime={entry.date}>{summaryDate.format(parseDate(entry.date))}</time> · {strength ? 'Fuerza' : 'Cardio'}</p>
    </header>
    <div className="summary-figures"><dl className="summary-duration">
      <dt><Clock3 size={17} aria-hidden="true"/>Tiempo de entrenamiento</dt>
      <dd>{entry.durationSeconds === undefined
        ? 'Sin registrar'
        : <time dateTime={`PT${entry.durationSeconds}S`}>{formatSessionDuration(entry.durationSeconds)}</time>}
      </dd>
    </dl>
    {series !== undefined && <dl className="summary-duration">
      <dt><Layers size={17} aria-hidden="true"/>Series anotadas</dt><dd className="summary-count">{series}</dd>
    </dl>}</div>
    {repeat}
    <div>
      <h4>{strength ? 'Ejercicios de la rutina' : 'Actividad de cardio'}</h4>
      {names?.length
        ? strength
          ? <>
            {!entry.performedSets && <p className="summary-missing">Sin series anotadas.</p>}
            <ol>{names.map((name, index) => {
              const logged = entry.performedSets?.find(group => group.exerciseIndex === index)
              const highlight = highlights.get(index)
              return <li key={index}><span>{name}</span>
                {highlight && <div className="summary-highlight"><Award size={17} aria-hidden="true"/>
                  <span><b>{highlight.current.kg===highlight.previous.kg?(highlight.current.assisted?'Más repeticiones con la misma ayuda':'Más repeticiones con la misma carga'):highlight.current.assisted?'Récord de menor ayuda en una serie':'Récord de carga en una serie'} · {weightFormat.format(highlight.current.kg)} kg × {highlight.current.reps}</b>
                    <small>Anterior · {weightFormat.format(highlight.previous.kg)} kg × {highlight.previous.reps} el {summaryDate.format(parseDate(highlight.previous.date))}</small>
                  </span>
                </div>}
                {logged?.replaced && <small className="summary-set-note">Retirado de la rutina durante la sesión</small>}
                {logged && <LoggedSets exercise={logged} name={name}/>}
                {entry.performedSets && !logged && <small className="summary-set-note">Sin series anotadas</small>}
              </li>
            })}</ol>
          </>
          : <p className="summary-activity">{names.join(', ')}</p>
        : <p className="summary-missing">{strength ? 'Ese día no se guardó la lista de ejercicios.' : 'Ese día no se guardó la actividad de cardio.'}</p>}
    </div>
  </section>
}
