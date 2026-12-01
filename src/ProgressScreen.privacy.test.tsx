// @vitest-environment jsdom
import { useState, type ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProgressScreen } from './ProgressScreen'
import { addDays, isoDate } from './lib/dates'

const save = vi.hoisted(() => vi.fn())
let values: Record<string, unknown> = {}
let owner='synthetic-A'
let confirmed: Record<string, unknown> | undefined
vi.mock('./lib/account', () => ({
  AccountGate: ({ children }: { children: ReactNode }) => children,
  useCloudValue: <T,>(_key: string, initial: T | (() => T)) => useState(initial),
  useAccount: () => ({
    session:{user:{id:owner}},
    values,
    confirmedValues: confirmed ?? values,
    complete: true,
    set: save,
    editConfirmed: async (key:string,transform:(latest:unknown)=>unknown) => {const result=transform((confirmed??values)[key]);save(key,result)},
    flush: async () => {},
  }),
}))
beforeEach(() => {
  sessionStorage.clear();owner='synthetic-A'
  confirmed = undefined
  values = { 'progress:test': { id: 'test', date: isoDate(), notes: '', weight: 58, waist: 70, hip: 90 } }
  vi.stubGlobal('requestAnimationFrame', vi.fn())
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'))}
})
afterEach(() => { cleanup(); save.mockClear(); vi.unstubAllGlobals(); vi.useRealTimers() })

function chooseCategory(category:string){
  const opener=screen.getByRole('button',{name:'Registrar'})
  if(opener.getAttribute('aria-expanded')==='false')fireEvent.click(opener)
  fireEvent.click(screen.getByRole('button',{name:category}))
}


it('el récord solo usa las cargas que la cuenta ha confirmado',()=>{
  const date=isoDate()
  confirmed={'progress:real':{id:'real',date,hipThrustKg:50,hipThrustReps:8,notes:''}}
  values={...confirmed,'progress:pendiente':{id:'pendiente',date,hipThrustKg:80,hipThrustReps:8,notes:''}}
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  const record=within(screen.getByRole('region',{name:'Hip thrust'}))
  expect(record.getByText('50')).toBeTruthy()
  expect(record.queryByText('80')).toBeNull()
})

it.each(['Hip thrust', 'Bienestar'])('protege las medidas al abrir %s y conserva sus valores al guardar', async (category) => {
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  chooseCategory(category)
  const form = within(screen.getByRole('region', { name: 'Registro de progreso' }))
  expect(form.queryByLabelText('Peso corporal (kg)')).toBeNull()
  expect(form.queryByLabelText('Cadera (cm)')).toBeNull()
  fireEvent.click(form.getByRole('button', { name: 'Medidas' }))
  expect((form.getByLabelText('Cintura (cm)') as HTMLInputElement).value).toBe('70')
  expect(form.queryByLabelText('Peso corporal (kg)')).toBeNull()
  fireEvent.click(form.getByRole('button', { name: category }))
  fireEvent.click(form.getByText('Añadir nota'))
  fireEvent.change(form.getByLabelText('Nota (opcional)'), { target: { value: 'sesión de prueba' } })
  fireEvent.click(form.getByRole('button', { name: 'Guardar cambios' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith('progress:test', expect.objectContaining({
    weight: 58, waist: 70, hip: 90, notes: 'sesión de prueba',
  })))
})

it('abre la marca de hip thrust desde Hoy y conserva la privacidad de las medidas', async () => {
  render(<ProgressScreen hide initialCapture="strength" notify={vi.fn()} onTraining={vi.fn()}/>)
  const form = within(await screen.findByRole('region', {name:'Registro de progreso'}))
  expect(form.getByLabelText('Carga máxima hip thrust (kg)')).toBeDefined()
  expect(form.queryByLabelText('Peso corporal (kg)')).toBeNull()
  expect(form.queryByLabelText('Cadera (cm)')).toBeNull()
})

it('muestra únicamente el dato elegido y guarda juntos los cambios de dos categorías', async () => {
  render(<ProgressScreen hide={false} notify={vi.fn()} onTraining={vi.fn()}/>)
  chooseCategory('Peso')
  const form=within(screen.getByRole('region', {name:'Registro de progreso'}))
  expect(screen.getAllByRole('button', {name:'Peso'})).toHaveLength(1)
  fireEvent.change(form.getByLabelText('Peso corporal (kg)'), {target:{value:'59,2'}})
  fireEvent.click(form.getByRole('button', {name:'Hip thrust'}))
  expect(form.queryByLabelText('Peso corporal (kg)')).toBeNull()
  expect(form.queryByLabelText('Cintura (cm)')).toBeNull()
  fireEvent.change(form.getByLabelText('Carga máxima hip thrust (kg)'), {target:{value:'45'}})
  fireEvent.click(form.getByRole('button', {name:'Guardar cambios'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith('progress:test',expect.objectContaining({
    weight:59.2,hipThrustKg:45,waist:70,hip:90,
  })))
})

it('destaca el récord aunque el último entrenamiento tenga una carga menor', () => {
  const today = isoDate()
  values = {
    'progress:first': { id:'first', date:addDays(today,-9), hipThrustKg:40, notes:'' },
    'progress:best': { id:'best', date:addDays(today,-5), hipThrustKg:55, hipThrustReps:6, notes:'' },
    'progress:latest': { id:'latest', date:today, hipThrustKg:50, notes:'' },
  }
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  const strength = within(screen.getByRole('region', {name:'Hip thrust'}))
  expect(strength.getByText('Tu carga máxima').nextElementSibling?.textContent).toContain('55 kg')
  expect(strength.getByText('+15 kg desde tu primera marca')).toBeDefined()
  expect(strength.getByText('Ver evolución del hip thrust')).toBeDefined()
})

it('solo ofrece reanudar cuando hay un cambio pendiente y lo conserva al cerrar', () => {
  render(<ProgressScreen hide={false} notify={vi.fn()} onTraining={vi.fn()}/>)
  chooseCategory('Peso')
  fireEvent.click(screen.getByRole('button', {name:'Cerrar'}))
  expect(screen.queryByRole('button', {name:/Continuar edición/})).toBeNull()
  chooseCategory('Peso')
  fireEvent.change(screen.getByLabelText('Peso corporal (kg)'), {target:{value:'59,2'}})
  fireEvent.click(screen.getByRole('button', {name:'Cerrar'}))
  fireEvent.click(screen.getByRole('button', {name:/Continuar edición/}))
  expect((screen.getByLabelText('Peso corporal (kg)') as HTMLInputElement).value).toBe('59,2')
  expect(save).not.toHaveBeenCalled()
})

it('actualiza récord, meta y mes desde la sesión y permite consultar las marcas manuales por separado', () => {
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date('2026-11-30T12:00:00'))
  const today=isoDate(), date=today
  const entry={date, title:'Rutina de prueba', type:'strength', completedAt:date+'T12:00:00Z',
    exerciseNames:['Hip thrust con barra'], performedSets:[{exerciseIndex:0,hevyId:'D57C2EC7',unit:'reps',sets:[{number:1,kg:42.5,amount:9},{number:2,kg:50,amount:3}]}]}
  confirmed={['attendance:'+date]:entry,'progress:manual':{id:'manual',date:today,hipThrustKg:65,notes:''},hipGoal:{kg:42.5,reps:9}}
  values={...confirmed}
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  const strength=within(screen.getByRole('region',{name:'Hip thrust'}))
  const month=within(screen.getByRole('region',{name:'Tu mes en tres datos'}))
  expect(strength.getByText('Tu carga máxima').nextElementSibling?.textContent).toContain('50 kg')
  expect(strength.getByText(/Alcanzada el/).textContent).toContain('42,5 kg × 9')
  expect(month.getByText('50 kg × 3')).toBeTruthy()
  fireEvent.click(strength.getByRole('button',{name:'Marcas manuales'}))
  expect(strength.getByText('Mayor carga anotada').nextElementSibling?.textContent).toContain('65 kg')
  expect(strength.queryByText(/Alcanzada el/)).toBeNull()
  expect(month.getByText('65 kg')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
})


it('combina solo el dato editado si una medida cambia en otro dispositivo',async()=>{
  const date=isoDate(), original={id:'test',date,notes:'',weight:55,hipThrustKg:45}
  values={'progress:test':original}
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  chooseCategory('Hip thrust')
  fireEvent.change(screen.getByLabelText('Carga máxima hip thrust (kg)'),{target:{value:'52,5'}})
  confirmed={'progress:test':{...original,weight:57}}
  fireEvent.click(screen.getByRole('button',{name:'Guardar cambios'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith('progress:test',expect.objectContaining({hipThrustKg:52.5,weight:57})))
})

it('permite resolver un conflicto sin escribir hasta revisar la elección',async()=>{
  const date=isoDate(),original={id:'test',date,notes:'',weight:55,hipThrustKg:45}
  values={'progress:test':original}
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  chooseCategory('Hip thrust')
  fireEvent.change(screen.getByLabelText('Carga máxima hip thrust (kg)'),{target:{value:'52,5'}})
  fireEvent.click(screen.getByText('Añadir nota'))
  fireEvent.change(screen.getByLabelText('Nota (opcional)'),{target:{value:'Mi nota'}})
  confirmed={'progress:test':{...original,weight:57,hipThrustKg:50}}
  fireEvent.click(screen.getByRole('button',{name:'Guardar cambios'}))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Usar los cambios de la cuenta'}))
  expect((screen.getByLabelText('Carga máxima hip thrust (kg)') as HTMLInputElement).value).toBe('50')
  fireEvent.click(screen.getByRole('button',{name:'Guardar cambios'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith('progress:test',expect.objectContaining({hipThrustKg:50,weight:57,notes:'Mi nota'})))
})


it('aísla el borrador por propietario y lo recupera en esta pestaña al volver',()=>{
  const mount=()=>render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  const first=mount()
  chooseCategory('Hip thrust')
  fireEvent.change(screen.getByLabelText('Carga máxima hip thrust (kg)'),{target:{value:'52,5'}})
  first.unmount();owner='synthetic-B'
  const other=mount()
  expect(screen.queryByRole('button',{name:/Continuar edición/})).toBeNull()
  other.unmount();owner='synthetic-A'
  mount()
  fireEvent.click(screen.getByRole('button',{name:/Continuar edición/}))
  expect((screen.getByLabelText('Carga máxima hip thrust (kg)') as HTMLInputElement).value).toBe('52,5')
  expect(save).not.toHaveBeenCalled()
})

it('recupera un borrador de nube anterior sin modificarlo ni publicarlo al teclear',()=>{
  values.progressDraft={id:'antiguo',date:isoDate(),notes:'Pendiente',photo:'',weight:'',waist:'',hip:'',hipThrustKg:'51,25',hipThrustReps:'8',energy:'',sleep:''}
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:/Recuperar borrador anterior/}))
  expect((screen.getByLabelText('Carga máxima hip thrust (kg)') as HTMLInputElement).value).toBe('51,25')
  fireEvent.change(screen.getByLabelText('Carga máxima hip thrust (kg)'),{target:{value:'53'}})
  expect(values.progressDraft).toMatchObject({hipThrustKg:'51,25'})
  expect(save).not.toHaveBeenCalled()
})

it('abre el historial en el mes y permite tocar un día entrenado',()=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date('2026-11-30T12:00:00'))
  const onTraining=vi.fn()
  confirmed={'attendance:2026-11-28':{date:'2026-11-28',title:'Rutina de prueba',type:'strength',completedAt:'2026-11-28T12:00:00Z'}}
  render(<ProgressScreen hide notify={vi.fn()} onTraining={onTraining}/>)
  const progress=screen.getByRole('region',{name:'Actividad'})
  expect(within(progress).getByText('día entrenado')).toBeTruthy()
  expect(within(progress).getByRole('button',{name:'Registrar'})).toBeTruthy()
  fireEvent.click(within(progress).getByRole('button',{name:'Ver calendario de entrenamientos'}))
  const dialog=within(screen.getByRole('dialog',{name:'Historial de entrenos'}))
  expect(dialog.getByRole('button',{name:'Ver mes completo'}).getAttribute('aria-pressed')).toBe('true')
  expect(dialog.queryByLabelText('Consultar entrenamiento')).toBeNull()
  fireEvent.click(dialog.getByRole('button',{name:'Ir a fecha'}))
  expect(dialog.getByLabelText('Consultar entrenamiento')).toBeTruthy()
  fireEvent.click(dialog.getByRole('button',{name:/28 de noviembre.*entrenado: Rutina de prueba/}))
  expect(onTraining).toHaveBeenCalledWith('2026-11-28')
  expect(screen.queryByRole('dialog',{name:'Historial de entrenos'})).toBeNull()
})

it('presenta una escala legible de energía y deja la fecha en un control plegable',()=>{
  render(<ProgressScreen hide notify={vi.fn()} onTraining={vi.fn()}/>)
  chooseCategory('Bienestar')
  const form=within(screen.getByRole('region',{name:'Registro de progreso'}))
  expect(form.getByRole('button',{name:'Hoy'}).getAttribute('aria-expanded')).toBe('false')
  expect(form.queryByLabelText('Fecha del registro')).toBeNull()
  fireEvent.click(form.getByRole('button',{name:'3 de 5, Normal'}))
  expect(form.getByText('· 3/5 · Normal')).toBeTruthy()
  expect(form.getAllByRole('button',{pressed:true}).map(button=>button.getAttribute('aria-label')||button.textContent)).toEqual(['3 de 5, Normal','Bienestar'])
})
