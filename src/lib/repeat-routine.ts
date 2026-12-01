import type { Attendance } from './attendance'
import { addDays, parseDate, validDate } from './dates'
import { exerciseById, exerciseLibrary } from './exercise-library'
import { recordedExerciseId } from './previous-exercise-sets'
import { copyStrengthRoutine } from './recent-routines'
import { plannedExercise, trainingEntryValid, type TrainingPlan } from './training-plan'

export type RepeatSource = { plan: TrainingPlan; review: 'same' | 'default' | 'legacy'; omitted: number }
export type RepeatSelection = { date: string; previous?: TrainingPlan }

export function routineFromAttendance(receipt: Attendance, saved: unknown): RepeatSource | undefined {
  if (receipt.type !== 'strength') return
  const plan = trainingEntryValid('training:' + receipt.date, saved) && saved.type === 'strength' && saved.exercises.length ? saved : undefined
  if (!receipt.exerciseNames?.length) {
    if (plan?.title === receipt.title) return { plan: copyStrengthRoutine(plan), review: 'legacy', omitted: 0 }
    return
  }

  const performed = new Map(receipt.performedSets?.map(group => [group.exerciseIndex, group]))
  const hevyIds = receipt.exerciseNames.flatMap((name, index) => {
    const group = performed.get(index)
    return group?.replaced ? [] : [recordedExerciseId(name, group?.hevyId)]
  })
  if (plan && plan.exercises.length === hevyIds.length &&
    plan.exercises.every((exercise, index) => exerciseById.get(exercise.exerciseId)?.hevyId === hevyIds[index])) {
    return { plan: copyStrengthRoutine({ ...plan, title: receipt.title }), review: 'same', omitted: 0 }
  }

  const seen = new Set<string>()
  const exercises = hevyIds.flatMap(hevyId => {
    if (!hevyId || seen.has(hevyId)) return []
    const exercise = exerciseLibrary.find(candidate => candidate.hevyId === hevyId)
    if (!exercise) return []
    seen.add(hevyId)
    return [plannedExercise(exercise)]
  })
  if (exercises.length) return {
    plan: { title: receipt.title, type: 'strength', notes: '', cardio: { activity: 'Caminata', minutes: 35 }, exercises },
    review: 'default', omitted: hevyIds.length - exercises.length,
  }
}

export function repeatDateIssue(date: string, today: string, values: Record<string, unknown>, pendingDate?: string) {
  if (!validDate(date) || date < today) return 'Elige hoy o una fecha posterior.'
  if (parseDate(date).getDay() === 3) return 'Los miércoles están reservados a cardio o descanso.'
  if (date === pendingDate) return 'Tienes una sesión pendiente en esa fecha. Elige otro día.'
  if (values['attendance:' + date] !== undefined) return 'Ya hay un entrenamiento registrado en esa fecha. Elige otro día.'
  const key = 'training:' + date
  if (values[key] !== undefined && !trainingEntryValid(key, values[key])) return 'No se pudo comprobar el plan de ese día. Elige otra fecha.'
  return ''
}

export function nextRepeatDate(today: string, values: Record<string, unknown>, pendingDate?: string) {
  for (let date = today; validDate(date); date = addDays(date, 1)) {
    if (!repeatDateIssue(date, today, values, pendingDate) && values['training:' + date] === undefined) return date
  }
  return ''
}
