// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TrainingInsights } from './TrainingInsights'
import type { Attendance } from './lib/attendance'
import { shortDate } from './lib/dates'

afterEach(cleanup)
const today = '2026-11-30'
const receipts: Attendance[] = [
  {
    date: '2026-11-10',
    title: 'Fuerza',
    type: 'strength',
    completedAt: '2026-11-10T12:00:00Z',
    durationSeconds: 600,
    exerciseNames: ['Remo'],
    performedSets: [
      { exerciseIndex: 0, hevyId: '1234ABCD', unit: 'reps', sets: [{ number: 1, kg: 5, amount: 8 }] },
    ],
  },
  {
    date: '2026-11-23',
    title: 'Fuerza',
    type: 'strength',
    completedAt: '2026-11-23T12:00:00Z',
    exerciseNames: ['Remo'],
    performedSets: [
      {
        exerciseIndex: 0,
        hevyId: '1234ABCD',
        unit: 'reps',
        sets: [
          { number: 1, kg: 8, amount: 5 },
          { number: 2, kg: 15 },
        ],
      },
    ],
  },
  { date: today, title: 'Cardio', type: 'cardio', completedAt: today + 'T12:00:00Z' },
]

it('permite pasar del resumen a una serie histórica y abrir la fecha correcta', () => {
  const open = vi.fn()
  render(<TrainingInsights receipts={receipts} today={today} complete onTraining={open} />)
  expect(screen.getByText('1 de 3 días con tiempo')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Ejercicios' }))
  expect((screen.getByRole('combobox', { name: 'Ejercicio' }) as HTMLSelectElement).value).toBe(
    '1234ABCD:reps:total',
  )
  expect(screen.getByText('Mayor carga por serie')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Volumen' }))
  expect(screen.getByText('40 kg · parcial')).toBeTruthy()
  const history = screen.getByText('Historial del ejercicio').closest('details')!
  fireEvent.click(screen.getByText('Historial del ejercicio'))
  fireEvent.click(within(history).getByRole('button', { name: new RegExp(shortDate('2026-11-23')) }))
  expect(open).toHaveBeenCalledWith('2026-11-23')
  fireEvent.click(screen.getByRole('button', { name: '7 días' }))
  expect(screen.getByText(/series fuera del período/)).toBeTruthy()
  expect((screen.getByRole('combobox', { name: 'Ejercicio' }) as HTMLSelectElement).value).toBe(
    '1234ABCD:reps:total',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Actividad' }))
  expect(screen.getByText('día entrenado')).toBeTruthy()
})

it('señala un historial sin cargar en lugar de mostrar totales cero', () => {
  render(<TrainingInsights receipts={[]} today={today} complete={false} onTraining={vi.fn()} />)
  expect(screen.getByRole('status').textContent).toContain('historial completo')
  expect(screen.queryByText('días entrenados')).toBeNull()
})

it('desde una serie abre el ejercicio exacto aunque la última sesión supere 84 días y conserva la selección al filtrar', async () => {
  const { exerciseById } = await import('./lib/exercise-library')
  const exercise = exerciseById.get('hip-thrust')!
  const old: Attendance = {
    ...receipts[0],
    date: '2025-01-03',
    exerciseNames: [exercise.name],
    performedSets: [{ ...receipts[0].performedSets![0], hevyId: exercise.hevyId }],
  }
  render(
    <TrainingInsights
      receipts={[old, ...receipts]}
      today={today}
      complete
      initialExercise={exercise}
      onTraining={vi.fn()}
    />,
  )
  const selection = screen.getByRole('combobox', { name: 'Ejercicio' }) as HTMLSelectElement
  expect(selection.value).toBe(exercise.hevyId + ':reps:total')
  expect(screen.getByRole('button', { name: 'Todo' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: '84 días' }))
  expect(selection.value).toBe(exercise.hevyId + ':reps:total')
  expect(screen.getByText('Este ejercicio tiene series fuera del período seleccionado.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Ver todo el historial' }))
  expect(screen.getByText('Mayor carga por serie')).toBeTruthy()
})

it('conserva el ejercicio solicitado cuando la cuenta solo tiene datos de otros ejercicios', async () => {
  const { exerciseById } = await import('./lib/exercise-library')
  const exercise = exerciseById.get('plank')!
  render(
    <TrainingInsights
      receipts={receipts}
      today={today}
      complete
      initialExercise={exercise}
      onTraining={vi.fn()}
    />,
  )
  const selected = screen.getByRole('combobox', { name: 'Ejercicio' }) as HTMLSelectElement
  expect(selected.value).toBe(exercise.hevyId + ':seconds:total')
  expect(screen.getByText('Todavía no hay series registradas para este ejercicio.')).toBeTruthy()
})

it('mantiene visible el total histórico aun si todos los entrenamientos son anteriores al filtro', () => {
  const older = { ...receipts[0], date: '2024-08-26' }
  render(<TrainingInsights receipts={[older]} today={today} complete onTraining={vi.fn()} />)
  expect(screen.getByText('Tienes 1 día en tu historial. Ninguno cae en este período.')).toBeTruthy()
})

it('reconoce series antiguas de variante desconocida sin atribuirles una tendencia', () => {
  const legacy: Attendance = {
    ...receipts[0],
    exerciseNames: ['Ejercicio antiguo sin identificar'],
    performedSets: [{ exerciseIndex: 0, unit: 'reps', sets: [{ number: 1, kg: 22 }] }],
  }
  render(<TrainingInsights receipts={[legacy]} today={today} complete onTraining={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Ejercicios' }))
  expect(screen.getByText(/Tus series antiguas siguen en el calendario/)).toBeTruthy()
  expect(screen.queryByRole('combobox')).toBeNull()
})

it('elige un ejercicio del período al entrar y mantiene la selección explícita al cambiar de período',()=>{
  const older=receipts[0]
  const oldRows=['2024-06-03','2024-06-10','2024-06-17'].map(date=>({...older,date,exerciseNames:['Sentadilla antigua'],performedSets:[{...older.performedSets![0],hevyId:'CAFEF00D'}]}))
  render(<TrainingInsights receipts={[...oldRows,...receipts]} today={today} complete onTraining={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Ejercicios'}))
  const select=screen.getByRole('combobox',{name:'Ejercicio'}) as HTMLSelectElement
  expect(select.value).toBe('1234ABCD:reps:total')
  fireEvent.change(select,{target:{value:'CAFEF00D:reps:total'}})
  fireEvent.click(screen.getByRole('button',{name:'7 días'}))
  expect(select.value).toBe('CAFEF00D:reps:total')
  expect(screen.getByText('Este ejercicio tiene series fuera del período seleccionado.')).toBeTruthy()
})
