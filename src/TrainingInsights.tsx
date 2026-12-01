import { weightFormat as number } from './lib/weight-format'
import { useMemo, useState, type ReactNode } from 'react'
import { Activity, CalendarDays, ChevronDown, ChevronRight, Dumbbell, Plus } from 'lucide-react'
import ProgressChart from './ProgressChart'
import type { Exercise } from './types'
import type { Attendance } from './lib/attendance'
import { parseDate, shortDate } from './lib/dates'
import {
  exerciseHistories,
  exerciseHistoryKey,
  exerciseMetric,
  insightPeriods,
  trainingPeriod,
  type ExerciseHistory,
  type InsightPeriod,
  type SetMetric,
} from './lib/training-insights'
import './training-insights.css'

const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'short' })
const numericDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'numeric' })
const dayMonthYear = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
const fullDate = (date: string) => dayMonthYear.format(parseDate(date))
const dateRange = (from: string, to: string) => `${shortDate(from)} – ${shortDate(to)}`
const dayCount = (days: number) => `${days} ${days === 1 ? 'día' : 'días'}`
const unitLabel = { reps: 'reps', seconds: 's', meters: 'm' }
const amountName = { reps: 'Repeticiones', seconds: 'Duración', meters: 'Distancia' }
const metricLabel = (metric: SetMetric, history: ExerciseHistory) => {
  if (metric === 'load') return history.assisted ? 'Ayuda' : history.weightedBodyweight ? 'Lastre' : 'Carga'
  return metric === 'amount' ? amountName[history.unit] : 'Volumen'
}
const elapsedLabel = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  if (!minutes) return `${seconds} s`
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}

type TrainingLink = (date?: string) => void

function ActivityOverview({
  stats,
  period,
  lifetimeDays,
  onTraining,
}: {
  stats: ReturnType<typeof trainingPeriod>
  period: InsightPeriod
  lifetimeDays: number
  onTraining: TrainingLink
}) {
  const { current, previousDays, strengthDays, measuredDays, withSets, series, seconds, buckets } = stats
  const total = current.length
  const change = total - previousDays
  const chartMax = Math.max(1, ...buckets.map((bucket) => bucket.strength + bucket.cardio))
  const comparison = !change
    ? 'La misma frecuencia'
    : `${dayCount(Math.abs(change))} ${change > 0 ? 'más' : 'menos'}`
  return (
    <div className="insight-view">
      {(previousDays > 0 || total > 0) && (
        <p className="insight-note">
          {previousDays > 0 ? `${comparison} que en el período anterior.` : `Sin entrenos en los ${period} días previos a este período.`}
        </p>
      )}
      {total > 0 ? (
        <>
          <figure className="insight-frequency">
            <figcaption>
              {period === 7 ? 'Actividad diaria' : 'Días por semana'}
              <span>
                <i />
                Fuerza <i />
                Cardio
              </span>
            </figcaption>
            <ol style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}>
              {buckets.map(({ from, to, strength, cardio }, index) => (
                <li
                  key={from}
                  aria-label={`${dateRange(from, to)}, ${strength} de fuerza y ${cardio} de cardio`}
                >
                  {period !== 7 && <b aria-hidden="true">{strength + cardio}</b>}
                  <span className="insight-stack" aria-hidden="true">
                    <i style={{ height: `${(cardio / chartMax) * 100}%` }} />
                    <i style={{ height: `${(strength / chartMax) * 100}%` }} />
                  </span>
                  <small aria-hidden="true">
                    {period === 7
                      ? weekday.format(parseDate(from)).replace('.', '')
                      : period === 28 || index % 3 === 0 || index === buckets.length - 1
                        ? numericDate.format(parseDate(from))
                        : '·'}
                  </small>
                </li>
              ))}
            </ol>
          </figure>
          <dl className="insight-pair">
            <div>
              <dt>Tiempo medido</dt>
              <dd>{seconds === undefined ? '—' : elapsedLabel(seconds)}</dd>
              <small>
                {measuredDays} de {dayCount(total)} con tiempo
              </small>
            </div>
            <div>
              <dt>Series anotadas</dt>
              <dd>{series === undefined ? '—' : number.format(series)}</dd>
              <small>
                {strengthDays
                  ? `${withSets} de ${dayCount(strengthDays)} de fuerza con series`
                  : 'Sin días de fuerza'}
              </small>
            </div>
          </dl>
          <details className="insight-history">
            <summary>
              Ver entrenamientos <span>{total}</span>
            </summary>
            <p className="insight-note">{dayCount(lifetimeDays)} en todo tu historial.</p>
            <ul>
              {[...current].reverse().map((receipt) => (
                <li key={receipt.date}>
                  <button type="button" onClick={() => onTraining(receipt.date)}>
                    <span>
                      <b>{receipt.title}</b>
                      <small>{shortDate(receipt.date)}</small>
                    </span>
                    <ChevronRight size={17} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p className="insight-empty">
          {lifetimeDays
            ? `Tienes ${dayCount(lifetimeDays)} en tu historial. Ninguno cae en este período.`
            : 'Al registrar un entrenamiento en el calendario, verás aquí tu actividad.'}
        </p>
      )}
    </div>
  )
}

function ExerciseTrend({ history, onTraining }: { history: ExerciseHistory; onTraining: TrainingLink }) {
  const candidates: SetMetric[] = history.assisted ? ['amount', 'load'] : ['load', 'amount', 'volume']
  const available = candidates.filter((metric) =>
    history.days.some(
      (day) => exerciseMetric(day.sets, metric, history.unit, history.assisted).value !== undefined,
    ),
  )
  const [selected, setSelected] = useState<SetMetric>()
  const [historyLimit, setHistoryLimit] = useState(12)
  const metric = selected && available.includes(selected) ? selected : available[0]
  const points = history.days.map((day) => {
    const result = exerciseMetric(day.sets, metric, history.unit, history.assisted)
    const matching = metric==='load' || metric==='amount'
      ? day.sets.filter(set=>(metric==='load'?set.kg:set.amount)===result.value)
      : []
    const series = matching.find(set=>set.kg!==undefined && set.amount!==undefined)
    const detail = series && (metric==='load'
      ? `${number.format(series.amount!)} ${unitLabel[history.unit]} en esa serie`
      : `${number.format(series.kg!)} kg${history.assisted?' de ayuda':history.weightedBodyweight?' de lastre':''} en esa serie`)
    return { date:day.date, id:day.date, ...result, detail }
  })
  const measured = points.filter(
    (p): p is typeof p & { value: number } =>
      p.value !== undefined && (metric !== 'volume' || p.count === p.total),
  )
  const latest = measured[measured.length - 1]
  const previous = measured[measured.length - 2]
  const assistance = history.assisted && metric === 'load'
  const maximum = measured.length ? Math.max(...measured.map((day) => day.value)) : 0
  const best = assistance ? Math.min(...measured.map((day) => day.value)) : maximum
  const diff = latest && previous ? latest.value - previous.value : undefined
  const unit = metric === 'amount' ? unitLabel[history.unit] : 'kg'
  const valueLabel = (value: number) => `${number.format(value)} ${unit}`
  const measure =
    metric === 'load'
      ? assistance
        ? 'Menor ayuda por serie'
        : history.weightedBodyweight
          ? 'Mayor lastre por serie'
          : 'Mayor carga por serie'
      : metric === 'amount'
        ? `${amountName[history.unit]} por serie · máximo`
        : 'Volumen por sesión'
  return (
    <>
      {available.length > 1 && (
        <div role="group" aria-label="Métrica del ejercicio" className="insight-metrics">
          {available.map((item) => (
            <button key={item} type="button" aria-pressed={metric === item} onClick={() => setSelected(item)}>
              {metricLabel(item, history)}
            </button>
          ))}
        </div>
      )}
      <div className="insight-trend">
        <h3>
          {measure}
          {history.perSide && metric !== 'load' ? ' por lado' : ''}
        </h3>
        {latest ? (
          <>
            <p className="insight-value">
              {number.format(latest.value)}
              <span>{unit}</span>
            </p>
            <p className="insight-note">
              {fullDate(latest.date)}
              {diff !== undefined && previous
                ? ` · ${diff === 0 ? 'Igual que el' : `${diff > 0 ? '+' : '−'}${valueLabel(Math.abs(diff))} respecto al`} ${fullDate(previous.date)}`
                : ' · Primer dato del período'}
            </p>
            <p className="insight-note">{assistance ? 'Menor ayuda del período' : 'Mejor del período'} <strong>{valueLabel(best)}</strong></p>
            <ProgressChart key={metric} kind="exercise" title="Evolución por sesión" unit={unit} points={measured} onDate={onTraining}/>
          </>
        ) : (
          <p className="insight-empty">
            Completa la carga y las repeticiones de cada serie para comparar el volumen entre sesiones.
          </p>
        )}
        {assistance && <p className="insight-note">Los kilos indican cuánta ayuda aporta la máquina.</p>}
        {metric === 'volume' && (
          <p className="insight-note">
            Suma de carga externa × repeticiones de las series anotadas{history.perSide ? ' de un lado' : ''}.
            Las sesiones con series incompletas aparecen como parciales.
          </p>
        )}
      </div>
      <details className="insight-history">
        <summary>
          Historial del ejercicio <span>{points.length}</span>
        </summary>
        <ul>
          {points
            .slice(-historyLimit)
            .reverse()
            .map((point) => (
              <li key={point.date}>
                <button type="button" onClick={() => onTraining(point.date)}>
                  <span>
                    <b>{fullDate(point.date)}</b>
                    <small>
                      {point.count} de {point.total} {point.total === 1 ? 'serie' : 'series'} con datos
                    </small>
                  </span>
                  <strong>
                    {point.value === undefined ? 'Sin dato' : valueLabel(point.value)}
                    {metric === 'volume' && point.value !== undefined && point.count !== point.total
                      ? ' · parcial'
                      : ''}
                  </strong>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </li>
            ))}
        </ul>
        {points.length > historyLimit && (
          <button
            className="text-button"
            type="button"
            onClick={() => setHistoryLimit((limit) => limit + 12)}
          >
            Ver más sesiones
          </button>
        )}
      </details>
    </>
  )
}

function ExercisesOverview({
  receipts,
  start,
  initialExercise,
  showAll,
  onTraining,
}: {
  receipts: Attendance[]
  start?: string
  initialExercise?: Exercise
  showAll: () => void
  onTraining: TrainingLink
}) {
  const histories = useMemo(() => exerciseHistories(receipts), [receipts])
  const requestedKey =
    initialExercise &&
    exerciseHistoryKey(
      initialExercise.hevyId,
      initialExercise.unit ?? 'reps',
      Boolean(initialExercise.perSide),
    )
  const [selected, setSelected] = useState(requestedKey ?? '')
  const defaultHistory = histories.find(item => !start || item.days.some(day => day.date >= start)) ?? histories[0]
  const history = selected ? histories.find(item => item.key === selected) : defaultHistory
  const key = history?.key ?? requestedKey
  const visible = history?.days.filter((day) => !start || day.date >= start) ?? []
  if (!histories.length && !initialExercise)
    return (
      <p className="insight-empty">
        {receipts.some((receipt) => receipt.performedSets?.length)
          ? 'Tus series antiguas siguen en el calendario. Sus nombres no identifican una variante concreta para comparar sesiones.'
          : 'Anota una serie durante un entrenamiento y registra la sesión para ver cómo evoluciona ese ejercicio.'}
      </p>
    )
  return (
    <div className="insight-view">
      <label className="insight-exercise">
        Ejercicio
        <span className="insight-select"><select value={key} onChange={(event) => setSelected(event.target.value)}>
          {requestedKey && !histories.some((item) => item.key === requestedKey) && (
            <option value={requestedKey}>{initialExercise?.name}</option>
          )}
          {histories.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name}
              {item.perSide ? ' · por lado' : ''}
              {histories.some(
                (other) => other !== item && other.name === item.name && other.perSide === item.perSide,
              )
                ? ` · ${unitLabel[item.unit]}`
                : ''}
            </option>
          ))}
        </select><ChevronDown size={17} aria-hidden="true"/></span>
      </label>
      {history && visible.length > 0 ? (
        <ExerciseTrend key={history.key} history={{ ...history, days: visible }} onTraining={onTraining} />
      ) : (
        <div className="insight-no-series">
          <p className="insight-empty">
            {history
              ? 'Este ejercicio tiene series fuera del período seleccionado.'
              : 'Todavía no hay series registradas para este ejercicio.'}
          </p>
          {history && start && (
            <button className="text-button" type="button" onClick={showAll}>
              Ver todo el historial
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function TrainingInsights({
  receipts,
  today,
  complete,
  initialExercise,
  onTraining,
  onCalendar,
  onRegister,
  registerOpen,
  registration,
}: {
  receipts: Attendance[]
  today: string
  complete: boolean
  initialExercise?: Exercise
  onTraining: TrainingLink
  onCalendar?: () => void
  onRegister?: () => void
  registerOpen?: boolean
  registration?: ReactNode
}) {
  const [view, setView] = useState<'activity' | 'exercise'>(initialExercise ? 'exercise' : 'activity')
  const [period, setPeriod] = useState<InsightPeriod | 'all'>(initialExercise ? 'all' : 28)
  const activityPeriod = period === 'all' ? 28 : period
  const allDates = useMemo(() => receipts.filter((receipt) => receipt.date <= today), [receipts, today])
  const stats = useMemo(
    () => trainingPeriod(allDates, today, activityPeriod),
    [allDates, today, activityPeriod],
  )
  const fullHistory = view === 'exercise' && period === 'all'
  return (
    <section className="card training-insights" aria-labelledby="training-insights-heading">
      <header>
        <div>
          <h2 id="training-insights-heading">Actividad</h2>
          {complete&&<p className="insight-value">{stats.current.length}<span>{stats.current.length===1?'día entrenado':'días entrenados'}</span></p>}
          {complete&&<p className="insight-range">Últimos {activityPeriod} días</p>}
        </div>
        <div className="insight-head-actions">
          {onRegister&&<button className="primary insight-register" type="button" aria-expanded={registerOpen} aria-controls="progress-registration" onClick={onRegister}><Plus size={17} aria-hidden="true"/>Registrar</button>}
          <button className="text-button insight-calendar" type="button" aria-label="Ver calendario de entrenamientos" onClick={onCalendar??(()=>onTraining())}>
            <CalendarDays size={17} aria-hidden="true" />Calendario
          </button>
        </div>
      </header>
      {registration}
      {complete ? (
        <>
          <div className="insight-tabs" role="group" aria-label="Vista de progreso">
            <button type="button" aria-pressed={view === 'activity'} onClick={() => setView('activity')}>
              <Activity size={17} aria-hidden="true" />
              Actividad
            </button>
            <button type="button" aria-pressed={view === 'exercise'} onClick={() => setView('exercise')}>
              <Dumbbell size={17} aria-hidden="true" />
              Ejercicios
            </button>
          </div>
          <div className="insight-toolbar">
            <div className="insight-periods" role="group" aria-label="Período de entrenamiento">
              {insightPeriods.map((days) => (
                <button
                  type="button"
                  key={days}
                  aria-pressed={!fullHistory && activityPeriod === days}
                  onClick={() => setPeriod(days)}
                >
                  {days} días
                </button>
              ))}
              {view === 'exercise' && (
                <button type="button" aria-pressed={fullHistory} onClick={() => setPeriod('all')}>
                  Todo
                </button>
              )}
            </div>
            <small>{fullHistory ? 'Historial completo' : dateRange(stats.start, today)}</small>
          </div>
          {view === 'activity' ? (
            <ActivityOverview
              stats={stats}
              period={activityPeriod}
              lifetimeDays={allDates.length}
              onTraining={onTraining}
            />
          ) : (
            <ExercisesOverview
              receipts={allDates}
              start={fullHistory ? undefined : stats.start}
              initialExercise={initialExercise}
              showAll={() => setPeriod('all')}
              onTraining={onTraining}
            />
          )}
        </>
      ) : (
        <p role="status">Conéctate para cargar el historial completo de tu cuenta.</p>
      )}
    </section>
  )
}
