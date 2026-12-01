// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkoutScreenAwake, WorkoutScreenOption } from './WorkoutScreenAwake'

class TestLock extends EventTarget {
  released = false
  release = vi.fn(async () => {
    this.released = true
    this.dispatchEvent(new Event('release'))
  })
}

function renderScreen(inWorkout = true, enabled = true) {
  return <WorkoutScreenAwake inWorkout={inWorkout} enabled={enabled} onChange={vi.fn()}>
    <WorkoutScreenOption compact/>
  </WorkoutScreenAwake>
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'wakeLock')
})

function mockRequest(request: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
  return request
}

it('solo mantiene la pantalla mientras se entrena y vuelve a solicitarla al recuperar visibilidad', async () => {
  const first = new TestLock(), second = new TestLock()
  const request = mockRequest(vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second))
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const view = render(renderScreen(false))
  expect(request).not.toHaveBeenCalled()
  view.rerender(renderScreen())
  await screen.findByText('Activa durante el entrenamiento.')
  expect(request).toHaveBeenCalledWith('screen')

  visibility.mockReturnValue('hidden')
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(first.release).toHaveBeenCalledOnce()

  visibility.mockReturnValue('visible')
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  await screen.findByText('Activa durante el entrenamiento.')
  expect(request).toHaveBeenCalledTimes(2)
  view.rerender(renderScreen(false))
  expect(second.release).toHaveBeenCalledOnce()
})

it('libera una solicitud pendiente si se pausa el entrenamiento antes de que el sistema responda', async () => {
  const lock = new TestLock()
  let resolve!: (value: TestLock) => void
  mockRequest(vi.fn().mockReturnValue(new Promise<TestLock>(done => { resolve = done })))
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const view = render(renderScreen())
  view.rerender(renderScreen(false))
  resolve(lock)
  await waitFor(() => expect(lock.release).toHaveBeenCalledOnce())
  expect(screen.queryByText('Activa durante el entrenamiento.')).toBeNull()
})

it('muestra la indisponibilidad cuando el sistema rechaza el permiso', async () => {
  const request = mockRequest(vi.fn().mockRejectedValue(new Error('No disponible')))
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  render(renderScreen())
  await screen.findByText('El dispositivo no permite activarla ahora.')
  expect(request).toHaveBeenCalledOnce()
  expect((screen.getByRole('checkbox', { name: 'Mantener pantalla encendida' }) as HTMLInputElement).disabled).toBe(false)
})

it('permite utilizar el entrenamiento sin soporte de bloqueo de pantalla', () => {
  render(renderScreen(true, false))
  expect(screen.getByText('Este navegador no admite esta opción.')).toBeTruthy()
  expect((screen.getByRole('checkbox', { name: 'Mantener pantalla encendida' }) as HTMLInputElement).disabled).toBe(true)
})
