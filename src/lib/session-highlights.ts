import { attendanceFromValues, type Attendance } from './attendance'
import { catalogById } from './exercise-library'
import { recordedExerciseId } from './previous-exercise-sets'
import { compareSetPerformance } from './workout-sets'
import { exerciseHistoryKey } from './training-insights'
import type { PerformedExercise } from './workout-sets'

type LoadMark = { kg: number; reps: number; date: string; assisted: boolean }
type LoadHighlight = { current: LoadMark; previous: LoadMark }

function comparableLoad(group: PerformedExercise, entry: Attendance) {
  const name = entry.exerciseNames?.[group.exerciseIndex]
  if (!name || group.unit !== 'reps') return
  const id = recordedExerciseId(name, group.hevyId)
  const type = id && catalogById.get(id)?.type
  const assisted = type === 'bodyweight_assisted'
  if (!id || (!assisted && type !== 'weight_reps' && type !== 'bodyweight_weighted')) return
  let best:LoadMark|undefined
  for(const set of group.sets){
    if(set.kg===undefined||set.amount===undefined||(!assisted&&set.kg===0))continue
    const mark={kg:set.kg,reps:set.amount,date:entry.date,assisted}
    if(!best||compareSetPerformance(mark,best,assisted)>0)best=mark
  }
  if(best)return {key:exerciseHistoryKey(id,group.unit,Boolean(group.perSide)),mark:best}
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
    if (!saved || compareSetPerformance(load.mark,saved.mark,load.mark.assisted)>0) {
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
      if (!previous || compareSetPerformance(load.mark,previous,load.mark.assisted)>=0) best.set(load.key, load.mark)
    }
  }
  for (const [key, { mark, index }] of candidates) {
    const previous = best.get(key)
    if (previous && compareSetPerformance(mark,previous,mark.assisted)>0) result.set(index, { current: mark, previous })
  }
  return result
}
