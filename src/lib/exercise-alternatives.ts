import type { Exercise } from '../types'
import { alternativeExercise, catalogById, equipmentNames, exerciseLibrary, searchText } from './exercise-library'

export const allReplacementEquipment = 'Todos'

export function replacementEquipmentLabel(key?: string) {
  if (key === 'none') return 'Sin carga externa'
  return key ? equipmentNames[key] ?? 'Material sin detallar' : 'Material sin detallar'
}

function movementName(exercise: Exercise) {
  return searchText(exercise.hevyName.replace(/\s*\([^)]*\)\s*$/, ''))
}

export function suggestedReplacements(exercise: Exercise, excluded: readonly (string | undefined)[], equipment: string) {
  const origin = catalogById.get(exercise.hevyId)
  const currentMovement = movementName(exercise)
  const used = new Set([...excluded, exercise.hevyId])
  const usable = (option: Exercise) => !used.has(option.hevyId) &&
    (equipment === allReplacementEquipment || catalogById.get(option.hevyId)?.equipment === equipment)

  const suggestions: Exercise[] = []
  for (const name of exercise.alternatives) {
    const option = alternativeExercise(name)
    if (!option || !usable(option)) continue
    suggestions.push(option)
    used.add(option.hevyId)
  }

  if (!origin?.primary_muscle_group || origin.primary_muscle_group === 'other') return suggestions.slice(0, 4)

  const secondaryMuscles = new Set<string>(origin.secondary_muscle_groups)
  const similar = exerciseLibrary.flatMap(option => {
    if (!usable(option) || (option.unit ?? 'reps') !== (exercise.unit ?? 'reps')) return []
    const metadata = catalogById.get(option.hevyId)
    if (!metadata || metadata.primary_muscle_group !== origin.primary_muscle_group) return []

    const name = movementName(option)
    const sameMovement = name === currentMovement
    const relatedMovement = name.includes(currentMovement) || currentMovement.includes(name)
    const otherEquipment = !!metadata.equipment && metadata.equipment !== origin.equipment
    const sharedMuscles = metadata.secondary_muscle_groups.filter(group => secondaryMuscles.has(group)).length
    return [{ option, score: (sameMovement ? 100 : relatedMovement ? 40 : 0) + (otherEquipment ? 15 : 0) + sharedMuscles }]
  }).sort((a, b) => b.score - a.score)

  return [...suggestions, ...similar.map(item => item.option)].slice(0, 4)
}
