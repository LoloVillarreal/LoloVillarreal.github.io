// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ProgressChart from './ProgressChart'
afterEach(cleanup)

it('muestra la última medida y permite recorrer fechas con su media', () => {
  render(<ProgressChart kind="weight" points={[
    {id:'B',date:'2026-11-30',value:60,average:59.5},
    {id:'A',date:'2026-11-02',value:59,average:59},
    {id:'mal',date:'2026-02-31',value:91}
  ]}/>)
  expect(screen.getByText('60 kg')).toBeTruthy()
  expect(screen.getByText('Media · 59,5 kg')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Registro anterior'}))
  expect(screen.getByText('59 kg')).toBeTruthy()
  expect(screen.getByText('Media · 59 kg')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Registro siguiente'}))
  expect(screen.getByText('60 kg')).toBeTruthy()
})

it('permite distinguir dos registros el mismo día y dibuja una carga constante de cero', () => {
  render(<ProgressChart kind="strength" points={[
    {id:'uno',date:'2026-11-30',value:0},{id:'dos',date:'2026-11-30',value:0}
  ]}/>)
  const chart=screen.getByRole('img')
  expect(chart.innerHTML).not.toContain('NaN')
  expect((screen.getByRole('button',{name:'Registro siguiente'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:'Registro anterior'}))
  expect((screen.getByRole('button',{name:'Registro anterior'}) as HTMLButtonElement).disabled).toBe(true)
})

it('distingue por altura dos mediciones de una misma fecha al tocar la gráfica', () => {
  render(<ProgressChart kind="strength" points={[
    {id:'base',date:'2026-11-02',value:25},{id:'primera',date:'2026-11-30',value:42},{id:'segunda',date:'2026-11-30',value:60}
  ]}/>)
  const chart=screen.getByRole('img')
  vi.spyOn(chart,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,320,120))
  fireEvent.click(chart,{clientX:312,clientY:62})
  expect(screen.getByText('42 kg')).toBeTruthy()
  fireEvent.click(chart,{clientX:312,clientY:14})
  expect(screen.getByText('60 kg')).toBeTruthy()
})

it('muestra la distancia a la meta en kilos o repeticiones y abre la sesión del punto elegido',()=>{
  const open=vi.fn()
  render(<ProgressChart kind="strength" goal={{kg:52.5,reps:8}} onDate={open} points={[
    {id:'a',date:'2026-11-23',value:51.25,reps:9},{id:'b',date:'2026-11-30',value:52.5,reps:6}
  ]}/>)
  expect(screen.getByText('2 repeticiones para la meta con esta carga.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Registro anterior'}))
  expect(screen.getByText('1,25 kg hasta la carga objetivo.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:/Ver sesión del/}))
  expect(open).toHaveBeenCalledWith('2026-11-23')
})
