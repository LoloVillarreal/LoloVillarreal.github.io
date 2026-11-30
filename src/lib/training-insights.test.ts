import { describe, expect, it } from 'vitest'
import { attendanceFromValues, type Attendance } from './attendance'
import { exerciseById } from './exercise-library'
import { exerciseHistories, exerciseMetric, trainingPeriod } from './training-insights'
import type { PerformedExercise } from './workout-sets'

const hip = exerciseById.get('hip-thrust')!
const today = '2026-11-30'
const base = (date: string, extra: Partial<Attendance> = {}): Attendance => ({
  date,
  type: 'strength',
  title: 'Sesión de prueba',
  completedAt: `${date}T10:00:00Z`,
  ...extra,
})
const confirmed = (...rows: Attendance[]) =>
  attendanceFromValues(Object.fromEntries(rows.map((row) => ['attendance:' + row.date, row])))
const logged: PerformedExercise = {
  exerciseIndex: 0,
  hevyId: 'DEADBEEF',
  unit: 'reps',
  sets: [
    { number: 1, kg: 0, amount: 8 },
    { number: 3, kg: 12 },
  ],
}

describe('progreso basado en recibos', () => {
  it('compara períodos iguales inclusivos y descarta lo futuro y lo no válido', () => {
    const receipts = confirmed(
      base('2026-11-16'),
      base('2026-11-17'),
      base('2026-11-23'),
      base('2026-11-25'),
      base('2026-11-24'),
      base(today),
      base('2026-12-01'),
    )
    const result = trainingPeriod(receipts, today, 7)
    expect(result.start).toBe('2026-11-24')
    expect(result.current.map((day) => day.date)).toEqual(['2026-11-24', today])
    expect(result.previousDays).toBe(2)
    expect(result.buckets).toHaveLength(7)
    expect(result.buckets[0]).toMatchObject({ from: '2026-11-24', to: '2026-11-24', strength: 1 })
    expect(trainingPeriod(receipts, today, 84).buckets).toHaveLength(12)
  })
  it('cuenta los registros históricos sin inventar tiempo ni series de la planificación', () => {
    const old = base('2026-11-23', { exerciseNames: ['Plancha'] })
    const empty = trainingPeriod(confirmed(old), today, 28)
    expect(empty).toMatchObject({
      series: undefined,
      seconds: undefined,
      measuredDays: 0,
      withSets: 0,
      strengthDays: 1,
    })
    const measured = base(today, { durationSeconds: 0, exerciseNames: ['Carga'], performedSets: [logged] })
    const partial = trainingPeriod(
      confirmed(old, base('2026-11-25', { type: 'cardio', durationSeconds: 721 }), measured),
      today,
      28,
    )
    expect(partial).toMatchObject({ series: 2, seconds: 721, measuredDays: 2, withSets: 1, strengthDays: 2 })
    expect(trainingPeriod(confirmed(measured), today, 7).seconds).toBe(0)
  })
  it('solo multiplica kilos y repeticiones cuando los dos valores pertenecen a la misma serie', () => {
    const rows = [...logged.sets, { number: 4, amount: 10 }, { number: 5, kg: 12.5, amount: 8 }]
    expect(exerciseMetric(rows, 'volume', 'reps')).toEqual({ value: 100, count: 2, total: 4 })
    expect(exerciseMetric(logged.sets, 'volume', 'reps')).toEqual({ value: 0, count: 1, total: 2 })
    expect(exerciseMetric(rows, 'volume', 'seconds').value).toBeUndefined()
    expect(exerciseMetric(rows, 'volume', 'meters').value).toBeUndefined()
    expect(exerciseMetric(rows, 'load', 'reps')).toMatchObject({ value: 12.5, count: 3 })
    expect(exerciseMetric([{ number: 1, amount: 35 }], 'load', 'seconds').value).toBeUndefined()
    expect(exerciseMetric(rows, 'amount', 'reps')).toMatchObject({ value: 10, count: 3 })
  })
  it('separa unidad y lado, conserva ejercicios sustituidos y reconoce nombres antiguos sin mezclar variantes', () => {
    const legacy = { ...logged }
    delete legacy.hevyId
    const other = { ...logged, hevyId: hip.hevyId, exerciseIndex: 1, replaced: true as const }
    const current = confirmed(
      base('2026-11-23', { exerciseNames: [hip.name], performedSets: [legacy] }),
      base('2026-11-24', { exerciseNames: ['Otro', 'Nombre antiguo'], performedSets: [other] }),
      base('2026-11-26', { exerciseNames: ['Nombre ambiguo'], performedSets: [legacy] }),
      base('2026-11-27', {
        exerciseNames: [hip.name, hip.name],
        performedSets: [
          { ...logged, hevyId: hip.hevyId, perSide: true },
          { ...logged, hevyId: hip.hevyId, exerciseIndex: 1, unit: 'seconds' },
        ],
      }),
    )
    const history = exerciseHistories(current)
    expect(history).toHaveLength(3)
    expect(history[0].days.map((day) => day.date)).toEqual(['2026-11-23', '2026-11-24'])
    expect(history[0].name).toBe('Nombre antiguo')
    expect(history.find((group) => group.perSide)?.days).toHaveLength(1)
    expect(history.find((group) => group.unit === 'seconds')?.days).toHaveLength(1)
  })
})

it('separa la asistencia de máquina del peso levantado y excluye el volumen de ayuda', () => {
  const assisted = confirmed(
    base(today, { exerciseNames: ['Fondos asistidos'], performedSets: [{ ...logged, hevyId: 'E9E4089F' }] }),
  )
  expect(exerciseHistories(assisted)[0].assisted).toBe(true)
  expect(
    exerciseMetric(
      [
        { number: 1, kg: 38, amount: 6 },
        { number: 2, kg: 25, amount: 5 },
      ],
      'load',
      'reps',
      true,
    ),
  ).toEqual({ value: 25, total: 2, count: 2 })
  expect(exerciseMetric([{ number: 1, kg: 38, amount: 6 }], 'volume', 'reps', true).value).toBeUndefined()
})
