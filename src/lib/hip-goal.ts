import type { ProgressLog } from '../types'
import { compareSetPerformance } from './workout-sets'
import { weightFormat } from './weight-format'
import { validDate } from './dates'
import type { Attendance } from './attendance'
import { recordedExerciseId } from './previous-exercise-sets'

export const barbellHipThrustId = 'D57C2EC7'

export type HipGoal = { kg: number; reps: number }

export function hipGoalValid(value: unknown): value is HipGoal {
  if (!value || typeof value !== 'object') return false
  const { kg, reps } = value as Partial<HipGoal>
  return Object.keys(value).length === 2 &&
    typeof kg === 'number' && Number.isFinite(kg) && kg >= 0 &&
    typeof reps === 'number' && Number.isSafeInteger(reps) && reps >= 1
}

export type HipMark = ProgressLog & { hipThrustKg: number }

// A positive result means that the first mark outranks the second one.
export function compareHipMarks(a: HipMark, b: HipMark) {
  return compareSetPerformance({kg:a.hipThrustKg,reps:a.hipThrustReps??0},{kg:b.hipThrustKg,reps:b.hipThrustReps??0}) ||
    a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
}

export function hipMarksThrough(logs: ProgressLog[], today: string): HipMark[] {
  return logs.filter((log): log is HipMark =>
    validDate(log.date) && log.date <= today && typeof log.hipThrustKg === 'number' &&
    Number.isFinite(log.hipThrustKg) && log.hipThrustKg >= 0
  ).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

// Sort each day from lightest to heaviest; its last mark is the strongest actual set.
export function barbellHipMarks(receipts: Attendance[], today: string): HipMark[] {
  const marks: HipMark[] = []
  for (const receipt of receipts) {
    if (receipt.date > today) continue
    for (const group of receipt.performedSets ?? []) {
      const name = receipt.exerciseNames?.[group.exerciseIndex]
      if (!name || group.unit !== 'reps' || group.perSide || recordedExerciseId(name, group.hevyId) !== barbellHipThrustId) continue
      for (const set of group.sets) {
        if (set.kg === undefined) continue
        marks.push({id:`set-${receipt.date}-${group.exerciseIndex}-${set.number}`, date:receipt.date, notes:'',
          hipThrustKg:set.kg, ...(set.amount !== undefined && {hipThrustReps:set.amount})})
      }
    }
  }
  return marks.sort((a,b) => a.date.localeCompare(b.date) || compareHipMarks(a,b))
}

export const dailyBarbellBest = (sorted: HipMark[]) => sorted.filter((mark,index) => sorted[index + 1]?.date !== mark.date)

export function goalComparison(goal: HipGoal, marks: HipMark[]) {
  const latest = marks[marks.length - 1]
  const atLoad = marks.filter(mark => mark.hipThrustKg >= goal.kg)
  const withReps = atLoad.filter(mark => Number.isSafeInteger(mark.hipThrustReps) && mark.hipThrustReps! > 0)
  const achieved = withReps.find(mark => mark.hipThrustReps! >= goal.reps)
  const bestReps = withReps.reduce((best, mark) => Math.max(best, mark.hipThrustReps!), 0)
  return { latest, achieved, reachedLoad: atLoad.length > 0, bestReps }
}


// A day's strongest set can miss the repetition target even when another set that day meets it.
export function hipGoalDayStatus(goal:HipGoal, marks:HipMark[]) {
  const comparison=goalComparison(goal,marks)
  if(comparison.achieved)return 'Meta alcanzada en esta sesión.'
  if(comparison.bestReps>0){
    const remaining=goal.reps-comparison.bestReps
    return `${remaining} ${remaining===1?'repetición':'repeticiones'} para la meta con la carga objetivo.`
  }
  if(comparison.reachedLoad)return 'Carga alcanzada. Faltan las repeticiones de esa serie.'
  const best=marks.reduce((value,mark)=>Math.max(value,mark.hipThrustKg),0)
  return `${weightFormat.format(goal.kg-best)} kg hasta la carga objetivo.`
}
