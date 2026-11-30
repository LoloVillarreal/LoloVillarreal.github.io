import { attendanceFromValues, type Attendance } from './attendance'
import { catalogById } from './exercise-library'
import { recordedExerciseId } from './previous-exercise-sets'
import { exerciseHistoryKey, exerciseMetric } from './training-insights'
import type { PerformedExercise } from './workout-sets'

type LoadMark = { kg: number; date: string; assisted: boolean }
type LoadHighlight = { current: LoadMark; previous: LoadMark }

function comparableLoad(group: PerformedExercise, entry: Attendance) {
  const name = entry.exerciseNames?.[group.exerciseIndex]
  if (!name || group.unit !== 'reps') return
  const id = recordedExerciseId(name, group.hevyId)
  const type = id && catalogById.get(id)?.type
  const assisted = type === 'bodyweight_assisted'
  if (!id || (!assisted && type !== 'weight_reps' && type !== 'bodyweight_weighted')) return
  const kg = exerciseMetric(group.sets, 'load', group.unit, assisted).value
  if (kg === undefined || (!assisted && kg === 0)) return
  return { key: exerciseHistoryKey(id, group.unit, Boolean(group.perSide)), mark: { kg, date: entry.date, assisted } }
}

function improves(current: LoadMark, previous: LoadMark) {
  return current.assisted ? current.kg < previous.kg : current.kg > previous.kg
}

// Use only earlier confirmed sessions, so opening an old calendar day never compares it with its future.
export function sessionLoadHighlights(entry: Attendance, confirmed?: Record<string, unknown>) {
  const result = new Map<number, LoadHighlight>()
  if (!confirmed || !entry.performedSets?.length) return result
  const candidates = new Map<string, { mark: LoadMark; index: number }>()
  for (const group of entry.performedSets) {
    const load = comparableLoad(group, entry)
    if (!load) continue
    const saved = candidates.get(load.key)
    if (!saved || improves(load.mark, saved.mark)) {
      candidates.set(load.key, { mark: load.mark, index: group.exerciseIndex })
    }
  }
  if (!candidates.size) return result
  const best = new Map<string, LoadMark>()
  for (const earlier of attendanceFromValues(confirmed)) {
    if (earlier.date >= entry.date) break
    for (const group of earlier.performedSets ?? []) {
      const load = comparableLoad(group, earlier)
      if (!load || !candidates.has(load.key)) continue
      const previous = best.get(load.key)
      if (!previous || improves(load.mark, previous) || load.mark.kg === previous.kg) best.set(load.key, load.mark)
    }
  }
  for (const [key, { mark, index }] of candidates) {
    const previous = best.get(key)
    if (previous && improves(mark, previous)) result.set(index, { current: mark, previous })
  }
  return result
}
