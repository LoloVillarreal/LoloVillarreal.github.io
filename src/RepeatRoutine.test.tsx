// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workoutDays } from './data/training'
import { TrainingScreen } from './screens'
import { type Attendance } from './lib/attendance'
import { routineFromAttendance } from './lib/repeat-routine'
import { planFromRoutine } from './lib/training-plan'

const account = vi.hoisted(() => ({
  session: { user: { id: 'repeat-fixture' } },
  values: {} as Record<string, unknown>, confirmedValues: {} as Record<string, unknown>,
  complete: true, loading: false, saving: false, error: '', set: vi.fn(), flush: vi.fn(), editConfirmed: vi.fn(), refresh: vi.fn(),
}))
vi.mock('./lib/account', () => ({ useAccount: () => account }))

const date = '2026-11-30'
const today = '2026-12-01'
const planned = { ...planFromRoutine(workoutDays[0]), title: 'Rutina original', notes: 'Nota ficticia del día' }
const movement = workoutDays[0].exercises[0]
const receipt: Attendance = {
  date, title: planned.title, type: 'strength', completedAt: date + 'T12:00:00Z',
  exerciseNames: workoutDays[0].exercises.map(exercise => exercise.name),
  performedSets: [{ exerciseIndex: 0, hevyId: movement.hevyId, unit: 'reps', sets: [{ number: 1, kg: 73, amount: 8 }] }],
}
let remote: Record<string, unknown>

beforeEach(() => {
  vi.setSystemTime(new Date(today + 'T12:00:00'))
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  account.values = { ['attendance:' + date]: receipt, ['training:' + date]: planned }
  account.confirmedValues = { ...account.values }
  remote = { ...account.confirmedValues }
  account.set.mockReset()
  account.editConfirmed.mockReset().mockImplementation(async (key: string, value: (previous: unknown) => unknown) => {
    remote[key] = value(remote[key])
    account.values = { ...account.values, [key]: remote[key] }
  })
  account.flush.mockReset().mockResolvedValue(undefined)
  account.refresh.mockReset().mockImplementation(async () => { account.values = { ...remote } })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

function showTraining(bookmark: { date: string; index: number } | null = null) {
  const setDate = vi.fn(), setReader = vi.fn()
  render(<TrainingScreen date={date} setDate={setDate} notify={vi.fn()} reader={null} bookmark={bookmark}
    setReader={setReader} finish={vi.fn()} onDirtyChange={vi.fn()}/>)
  return { setDate, setReader }
}

function openRepeat() {
  fireEvent.click(screen.getByRole('button', { name: 'Repetir rutina' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Repetir rutina' }))
  return { input: dialog.getByLabelText('Fecha del nuevo entrenamiento'), review: dialog.getByRole('button', { name: 'Revisar ejercicios' }) }
}

it('permite revisar hoy y aplica la copia solo tras programarla y confirmar el guardado', async () => {
  const { setDate, setReader } = showTraining()
  const { input, review } = openRepeat()
  expect((input as HTMLInputElement).value).toBe(today)
  fireEvent.change(input, { target: { value: '2026-12-02' } })
  expect((review as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText('Los miércoles están reservados a cardio o descanso.')).toBeTruthy()
  fireEvent.change(input, { target: { value: today } })
  fireEvent.click(review)
  expect(screen.getByRole('heading', { name: planned.title })).toBeTruthy()
  expect(account.editConfirmed).not.toHaveBeenCalled()
  let release!: () => void
  const write = account.editConfirmed.getMockImplementation()!
  account.editConfirmed.mockImplementationOnce(async (...args) => {
    await new Promise<void>(resolve => { release = resolve })
    await write(...args)
  })
  fireEvent.click(screen.getByRole('button', { name: 'Programar rutina' }))
  await waitFor(() => expect(account.editConfirmed).toHaveBeenCalledWith('training:' + today, expect.any(Function)))
  expect(setDate).not.toHaveBeenCalled()
  await act(async () => release())
  expect(setDate).toHaveBeenCalledWith(today)
  expect(setReader).not.toHaveBeenCalled()
  expect(account.set).not.toHaveBeenCalled()
  expect(account.values['training:' + today]).toEqual({ ...planned, notes: '' })
  expect(account.values['attendance:' + date]).toBe(receipt)
})

it('exige revisión y confirmación de una fecha ocupada, e impide pisar un plan cambiado entretanto', async () => {
  account.values['training:' + today] = remote['training:' + today] = { ...planned, title: 'Otra elección de hoy' }
  showTraining()
  const { input, review } = openRepeat()
  expect((input as HTMLInputElement).value).toBe('2026-12-03')
  fireEvent.change(input, { target: { value: today } })
  expect(screen.getByText(/Ya hay un plan ese día: Otra elección de hoy/)).toBeTruthy()
  fireEvent.click(review)
  expect(screen.getByText('Al guardar, se reemplazará «Otra elección de hoy» en esta fecha.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Nombre del entrenamiento'), { target: { value: 'Borrador adaptado' } })
  expect(account.editConfirmed).not.toHaveBeenCalled()
  const concurrent = { ...planned, title: 'Cambio reciente' }
  remote['training:' + today] = concurrent
  fireEvent.click(screen.getByRole('button', { name: 'Reemplazar el plan' }))
  await screen.findByText(/La rutina guardada ha cambiado/)
  expect(remote['training:' + today]).toBe(concurrent)
  fireEvent.click(screen.getByRole('button', { name: 'Revisar fecha' }))
  await screen.findByRole('heading', { name: 'Revisar fecha' })
  expect(screen.getByText('Borrador adaptado')).toBeTruthy()
  expect((screen.getByLabelText('Fecha del nuevo entrenamiento') as HTMLInputElement).value).toBe('2026-12-03')
  fireEvent.click(screen.getByRole('button', { name: 'Revisar ejercicios' }))
  fireEvent.click(screen.getByRole('button', { name: 'Programar rutina' }))
  await waitFor(() => expect(remote['training:2026-12-03']).toMatchObject({ title: 'Borrador adaptado' }))
  expect(remote['training:' + today]).toBe(concurrent)
})

it('reemplaza únicamente el plan que se revisó al pulsar la confirmación explícita', async () => {
  account.values['training:' + today] = remote['training:' + today] = { ...planned, title: 'Otra elección de hoy' }
  const { setDate } = showTraining()
  const { input, review } = openRepeat()
  fireEvent.change(input, { target: { value: today } })
  fireEvent.click(review)
  expect(account.values['training:' + today]).toMatchObject({ title: 'Otra elección de hoy' })
  fireEvent.click(screen.getByRole('button', { name: 'Reemplazar el plan' }))
  await waitFor(() => expect(setDate).toHaveBeenCalledWith(today))
  expect(account.values['training:' + today]).toEqual({ ...planned, notes: '' })
  expect(account.values['training:' + date]).toBe(planned)
  expect(account.values['attendance:' + date]).toBe(receipt)
})

it('reconcilia un guardado sin respuesta si al reintentar la fecha ya tiene exactamente esa rutina', async () => {
  const { setDate } = showTraining()
  fireEvent.click(openRepeat().review)
  account.editConfirmed.mockImplementationOnce(async (key: string, value: (previous: unknown) => unknown) => {
    remote[key] = value(remote[key])
    throw new Error('Respuesta perdida')
  })
  fireEvent.click(screen.getByRole('button', { name: 'Programar rutina' }))
  await screen.findByText(/No se pudo confirmar el guardado/)
  const accepted = remote['training:' + today]
  expect(setDate).not.toHaveBeenCalled()
  expect(account.values['training:' + today]).toBeUndefined()
  fireEvent.click(screen.getByRole('button', { name: 'Programar rutina' }))
  await waitFor(() => expect(setDate).toHaveBeenCalledWith(today))
  expect(remote['training:' + today]).toBe(accepted)
  expect(account.set).not.toHaveBeenCalled()
})

it('deja libre el entrenamiento pendiente y rechaza fechas que ya tienen una sesión registrada', () => {
  account.values['attendance:2026-12-04'] = { ...receipt, date: '2026-12-04', completedAt: '2026-12-04T12:00:00Z' }
  showTraining({ date: today, index: 0 })
  const { input, review } = openRepeat()
  expect((input as HTMLInputElement).value).toBe('2026-12-03')
  fireEvent.change(input, { target: { value: today } })
  expect(screen.getByText('Tienes una sesión pendiente en esa fecha. Elige otro día.')).toBeTruthy()
  expect((review as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(input, { target: { value: '2026-12-04' } })
  expect(screen.getByText('Ya hay un entrenamiento registrado en esa fecha. Elige otro día.')).toBeTruthy()
  expect((review as HTMLButtonElement).disabled).toBe(true)
  expect(account.set).not.toHaveBeenCalled()
})

it('recupera movimientos reconocibles de un resumen antiguo con un plan posterior diferente', () => {
  const old = { ...receipt, exerciseNames: [movement.name, 'Nombre antiguo sin correspondencia', 'Otro movimiento'],
    performedSets: [...receipt.performedSets!, { exerciseIndex: 2, unit: 'reps' as const, sets: [{ number: 1, amount: 2 }], replaced: true as const }] }
  expect(routineFromAttendance(old, planned)).toMatchObject({ review: 'default', omitted: 1, plan: { exercises: [planned.exercises[0]], notes: '' } })
  const legacy: Attendance = { date, title: receipt.title, type: 'strength', completedAt: receipt.completedAt }
  expect(routineFromAttendance(legacy, planned)).toMatchObject({ review: 'legacy' })
  expect(routineFromAttendance({ ...legacy, title: 'Registro sin plan asociado' }, planned)).toBeUndefined()
})
