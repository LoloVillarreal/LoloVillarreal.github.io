// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ToolsScreen from './ToolsScreen'
import BarbellCalculator, { initialBarSetup } from './BarbellCalculator'
import { ExerciseWeightButton, ExerciseWeightProvider } from './ExerciseWeight'
import { StorageProvider } from './lib/storage'
import { resetRest, setRestPreset } from './lib/rest-clock'

vi.mock('./lib/account',async importOriginal=>({
  ...await importOriginal<typeof import('./lib/account')>(),
  useAccount:()=>({session:{user:{id:'tools-test'}},complete:true,values:{},confirmedValues:{}}),
}))

function Tools() {
  const [tool, setTool] = useState('')
  const [setup,setSetup]=useState(initialBarSetup)
  const sharedSetup={setup,setSetup}
  return <ExerciseWeightProvider value={{calculator:<BarbellCalculator {...sharedSetup}/>}}><ToolsScreen tool={tool} setTool={setTool} notify={vi.fn()} barCalculator={<BarbellCalculator {...sharedSetup}/>}/></ExerciseWeightProvider>
}

afterEach(() => { cleanup(); resetRest(); setRestPreset(90); vi.restoreAllMocks(); vi.useRealTimers() })

it('conserva el descanso al cambiar el siguiente intervalo y salir a otra pantalla', () => {
  vi.useFakeTimers()
  const first=render(<Tools/>)
  fireEvent.click(screen.getByRole('button',{name:/Descansos.*Iniciar descanso/}))
  act(()=>vi.advanceTimersByTime(10000))
  expect(screen.getByRole('timer').textContent).toBe('1:20')
  fireEvent.click(screen.getByRole('button',{name:'45 s'}))
  expect(screen.getByRole('timer').textContent).toBe('1:20')
  fireEvent.click(screen.getByRole('button',{name:'Todas las herramientas'}))
  first.unmount()
  act(()=>vi.advanceTimersByTime(15000))
  render(<Tools/>)
  fireEvent.click(screen.getByRole('button',{name:/Descansos.*Ver descanso/}))
  expect(screen.getByRole('timer').textContent).toBe('1:05')
  act(()=>vi.advanceTimersByTime(65000))
  fireEvent.click(screen.getByRole('button',{name:'Repetir descanso'}))
  expect(screen.getByRole('timer').textContent).toBe('0:45')
})

it('mantiene las ideas de comida como guía opcional y vuelve al tipo de comida elegido', async () => {
  render(<StorageProvider><Tools/></StorageProvider>)
  fireEvent.click(await screen.findByText('Guías de entrenamiento y comida'))
  fireEvent.click(screen.getByRole('button',{name:/Ideas para comer/}))
  fireEvent.click(screen.getByRole('button',{name:'Cenas'}))
  const dinner=screen.getByText('Salmón, patata y verdura').closest('details')!
  fireEvent.click(dinner.querySelector('summary')!)
  expect(dinner.open).toBe(true)
  const swaps=within(dinner).getByText('Alternativas').closest('details')!
  expect(swaps.open).toBe(false)
  fireEvent.click(swaps.querySelector('summary')!)
  expect(swaps.open).toBe(true)
  fireEvent.click(screen.getByText('Menú semanal de referencia'))
  expect(within(screen.getByLabelText('Día del menú')).getAllByRole('option')).toHaveLength(7)
  fireEvent.click(screen.getByRole('button',{name:'Todas las herramientas'}))
  fireEvent.click(screen.getByRole('button',{name:/Ideas para comer/}))
  expect(screen.getByRole('button',{name:'Cenas'}).getAttribute('aria-pressed')).toBe('true')
})

it('cambia el sentido de conversión y devuelve el foco a la herramienta al salir', () => {
  render(<Tools/>)
  fireEvent.click(screen.getByRole('button', {name:/Conversor kg/}))
  expect(document.activeElement).toBe(screen.getByRole('heading', {name:'Conversor kg / lb'}))
  fireEvent.change(screen.getByLabelText('Peso (kg)'), {target:{value:'100'}})
  expect(screen.getByRole('status').textContent).toBe('220,46 lb')
  fireEvent.click(screen.getByRole('button', {name:'De lb a kg'}))
  expect(screen.getByLabelText('Peso (lb)')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('45,36 kg')
  fireEvent.click(screen.getByRole('button', {name:'Todas las herramientas'}))
  expect(document.activeElement).toBe(screen.getByRole('button', {name:/Conversor kg/}))
})

it('suma y quita pares conservando el montaje al cambiar de barra o visitar otra herramienta',()=>{
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')}
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new Event('close'))}
  render(<Tools/>)
  fireEvent.click(screen.getByRole('button',{name:/Barra y discos/}))
  const total=()=>screen.getByLabelText('Peso total').textContent
  expect(total()).toBe('20 kg')
  fireEvent.click(screen.getByRole('button',{name:'Añadir dos discos de 10 kg'}))
  fireEvent.click(screen.getByRole('button',{name:'Añadir dos discos de 1,25 kg'}))
  expect(total()).toBe('42,5 kg')
  fireEvent.click(screen.getByRole('button',{name:/Elegir barra/}))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Curva Z/}))
  expect(total()).toBe('34,5 kg')
  fireEvent.click(screen.getByRole('button',{name:'Todas las herramientas'}))
  fireEvent.click(screen.getByRole('button',{name:/Conversor kg/}))
  fireEvent.click(screen.getByRole('button',{name:'Todas las herramientas'}))
  fireEvent.click(screen.getByRole('button',{name:/Barra y discos/}))
  fireEvent.click(screen.getByRole('button',{name:'Quitar dos discos de 1,25 kg'}))
  expect(total()).toBe('32 kg')
  expect(screen.queryByRole('button',{name:'Quitar dos discos de 1,25 kg'})).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button',{name:'Añadir dos discos de 1,25 kg'}))
})

it('monta los discos al escribir el objetivo o completar el peso de la Smith, y permite ajustarlos a mano',()=>{
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')}
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')}
  render(<Tools/>)
  fireEvent.click(screen.getByRole('button',{name:/Barra y discos/}))
  fireEvent.click(screen.getByRole('button',{name:/Elegir barra/}))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Multipower/}))
  expect(screen.getByLabelText('Peso total').textContent).toBe('— kg')
  const field=screen.getByRole('textbox',{name:'Peso objetivo total con barra (kg)'})
  fireEvent.change(field,{target:{value:'30,5'}})
  fireEvent.change(screen.getByLabelText('Peso de la barra (kg)'),{target:{value:'7,5'}})
  expect(screen.getByText('≈ 30 kg')).toBeTruthy()
  expect(screen.getByLabelText('Peso total').textContent).toBe('30 kg')
  expect(within(screen.getByRole('region',{name:'Tu barra montada'})).getByText('1 × 10 kg + 1 × 1,25 kg')).toBeTruthy()
  fireEvent.change(field,{target:{value:'47,5'}})
  expect(screen.getByLabelText('Peso total').textContent).toBe('47,5 kg')
  fireEvent.click(screen.getByRole('button',{name:'Quitar dos discos de 20 kg'}))
  expect((field as HTMLInputElement).value).toBe('47,5')
  expect(screen.getByLabelText('Peso total').textContent).toBe('7,5 kg')
  expect(screen.getByText('Montaje manual')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Volver al objetivo'}))
  expect(screen.getByLabelText('Peso total').textContent).toBe('47,5 kg')
  expect(screen.queryByText('Montaje manual')).toBeNull()
})

it('abre una ficha pulsando su nombre y mantiene la búsqueda al volver', () => {
  HTMLDialogElement.prototype.showModal = function() {this.setAttribute('open','')}
  HTMLDialogElement.prototype.close = function() {this.removeAttribute('open')}
  render(<Tools/>)
  fireEvent.click(screen.getByRole('button', {name:/Biblioteca de ejercicios/}))
  fireEvent.click(screen.getByRole('button', {name:'Glúteos'}))
  const entry = screen.getAllByRole('button', {name:/Ver foto y técnica de/})[0]
  fireEvent.click(within(entry).getByText(entry.querySelector('strong')!.textContent!))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name:'Cerrar ficha'}))
  expect(document.activeElement).toBe(entry)
  expect((screen.getByLabelText('Buscar ejercicio') as HTMLInputElement).value).toBe('Glúteos')
  fireEvent.change(screen.getByLabelText('Buscar ejercicio'), {target:{value:'zzzzzzz'}})
  expect(screen.getByRole('status').textContent).toMatch(/No encontramos/)
  fireEvent.click(screen.getByRole('button', {name:'Borrar búsqueda'}))
  expect(document.activeElement).toBe(screen.getByLabelText('Buscar ejercicio'))
  expect(screen.getAllByRole('button', {name:/Ver foto y técnica de/})).toHaveLength(30)
})

it('calcula desde la ficha, vuelve al mismo botón y conserva el montaje al abrir Barra y discos', () => {
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')}
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')}
  render(<Tools/>)
  fireEvent.click(screen.getByRole('button',{name:/Biblioteca de ejercicios/}))
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'hip thrust'}})
  fireEvent.click(screen.getAllByRole('button',{name:/Ver foto y técnica de/})[0])
  const exercise=screen.getByRole('dialog')
  const launch=within(exercise).getByRole('button',{name:'Calcular peso'})
  fireEvent.click(launch)
  const calculator=screen.getByRole('dialog',{name:'Calcular peso'})
  fireEvent.change(within(calculator).getByRole('textbox',{name:/Peso objetivo/}),{target:{value:'65'}})
  expect(within(calculator).getByLabelText('Peso total').textContent).toBe('65 kg')
  expect(within(calculator).getByText('1 × 20 kg + 1 × 2,5 kg')).toBeTruthy()
  fireEvent.click(within(calculator).getByRole('button',{name:/Elegir barra/}))
  const picker=screen.getByRole('dialog',{name:'Elige tu barra'})
  fireEvent(picker,new Event('cancel',{cancelable:true,bubbles:true}))
  expect(calculator.isConnected && exercise.isConnected).toBe(true)
  fireEvent.click(within(picker).getByRole('button',{name:'Cerrar selector de barras'}))
  fireEvent.click(within(calculator).getByRole('button',{name:'Volver al ejercicio'}))
  expect(screen.getByRole('dialog')).toBe(exercise)
  expect(document.activeElement).toBe(launch)
  fireEvent.click(within(exercise).getByRole('button',{name:'Cerrar ficha'}))
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('hip thrust')
  fireEvent.click(screen.getByRole('button',{name:'Todas las herramientas'}))
  fireEvent.click(screen.getByRole('button',{name:/Barra y discos/}))
  expect(screen.getByLabelText('Peso total').textContent).toBe('65 kg')
})


it('prepara la calculadora con la serie confirmada de barra, diferencia la marca manual y omite la sugerencia para máquina', () => {
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')}
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')}
  const prepareHip=vi.fn()
  const base={id:'fixture',date:'2026-11-30',hipThrustKg:42.5,hipThrustReps:9,notes:''}
  const view=(source:'manual'|'barbell',id:string)=> <ExerciseWeightProvider value={{hipMark:{...base,source}, prepareHip,calculator:<div>Calculadora de prueba</div>}}>
    <ExerciseWeightButton exerciseName="Variante de prueba" hevyId={id}/>
  </ExerciseWeightProvider>
  const rendered=render(view('barbell','D57C2EC7'))
  expect(screen.getByText(/Última sesión con barra/)).toBeTruthy()
  const launch=screen.getByRole('button',{name:'Usar este peso'})
  fireEvent.click(launch)
  expect(prepareHip).toHaveBeenCalledWith(42.5)
  fireEvent.click(screen.getByRole('button',{name:'Volver al ejercicio'}))
  expect(document.activeElement).toBe(launch)
  rendered.rerender(view('manual','D57C2EC7'))
  expect(screen.getByText(/Última marca manual/)).toBeTruthy()
  rendered.rerender(view('barbell','1234ABCD'))
  expect(screen.queryByRole('button',{name:'Usar este peso'})).toBeNull()
})
