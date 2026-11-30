import type { Attendance } from './attendance'
import { addDays } from './dates'
import { catalogById } from './exercise-library'
import { recordedExerciseId } from './previous-exercise-sets'
import type { PerformedExercise, SetEntry } from './workout-sets'

export const insightPeriods = [7, 28, 84] as const
export type InsightPeriod = (typeof insightPeriods)[number]
export type SetMetric = 'load' | 'amount' | 'volume'
export type ExerciseHistory = {
  key: string
  name: string
  unit: PerformedExercise['unit']
  perSide: boolean
  assisted: boolean
  weightedBodyweight: boolean
  days: { date: string; sets: SetEntry[] }[]
}

// Receipts are validated, unique by date and chronologically sorted by attendanceFromValues.
export function trainingPeriod(receipts: Attendance[], today: string, period: InsightPeriod) {
  const start = addDays(today, 1 - period)
  const previousStart = addDays(start, -period)
  const current = receipts.filter((row) => row.date >= start && row.date <= today)
  const previousDays = receipts.filter((row) => row.date >= previousStart && row.date < start).length
  const strength = current.filter((row) => row.type === 'strength')
  const withSets = strength.filter((row) => row.performedSets?.length)
  const measured = current.filter((row) => row.durationSeconds !== undefined)
  const series = withSets.reduce(
    (total, row) => total + row.performedSets!.reduce((sum, group) => sum + group.sets.length, 0),
    0,
  )
  const seconds = measured.reduce((total, row) => total + row.durationSeconds!, 0)
  const bucketDays = period === 7 ? 1 : 7
  const buckets = Array.from({ length: period / bucketDays }, (_, index) => {
    const from = addDays(start, index * bucketDays)
    const to = addDays(from, bucketDays - 1)
    const days = current.filter((row) => row.date >= from && row.date <= to)
    return {
      from,
      to,
      strength: days.filter((row) => row.type === 'strength').length,
      cardio: days.filter((row) => row.type === 'cardio').length,
    }
  })
  return {
    start,
    current,
    previousDays,
    strengthDays: strength.length,
    withSets: withSets.length,
    measuredDays: measured.length,
    seconds: measured.length ? seconds : undefined,
    series: withSets.length ? series : undefined,
    buckets,
  }
}

export function exerciseHistoryKey(id: string, unit: ExerciseHistory['unit'], perSide: boolean) {
  return `${id}:${unit}:${perSide ? 'side' : 'total'}`
}

export function exerciseHistories(receipts: Attendance[]): ExerciseHistory[] {
  const histories = new Map<string, ExerciseHistory>()
  for (const receipt of receipts) {
    for (const group of receipt.performedSets ?? []) {
      const name = receipt.exerciseNames?.[group.exerciseIndex]
      if (!name) continue
      const id = recordedExerciseId(name, group.hevyId)
      // A legacy name shared by different variants cannot safely form a trend.
      if (!id) continue
      const perSide = Boolean(group.perSide)
      const key = exerciseHistoryKey(id, group.unit, perSide)
      const kind = catalogById.get(id)?.type
      const history = histories.get(key) ?? {
        key,
        name,
        unit: group.unit,
        perSide,
        assisted: kind === 'bodyweight_assisted',
        weightedBodyweight: kind === 'bodyweight_weighted',
        days: [],
      }
      const last = history.days[history.days.length - 1]
      if (last?.date === receipt.date) last.sets.push(...group.sets)
      else history.days.push({ date: receipt.date, sets: [...group.sets] })
      history.name = name
      histories.set(key, history)
    }
  }
  return [...histories.values()].sort(
    (a, b) => b.days.length - a.days.length || a.name.localeCompare(b.name, 'es'),
  )
}

export function exerciseMetric(
  sets: SetEntry[],
  metric: SetMetric,
  unit: ExerciseHistory['unit'],
  assisted = false,
) {
  let value: number | undefined
  let count = 0
  for (const row of sets) {
    if (metric === 'volume') {
      if (assisted || unit !== 'reps' || row.kg === undefined || row.amount === undefined) continue
      value = (value ?? 0) + row.kg * row.amount
    } else {
      const amount = metric === 'load' ? row.kg : row.amount
      if (amount === undefined) continue
      value =
        assisted && metric === 'load' ? Math.min(value ?? amount, amount) : Math.max(value ?? amount, amount)
    }
    count++
  }
  return { value, count, total: sets.length }
}
