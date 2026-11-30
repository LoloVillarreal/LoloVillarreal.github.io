// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workoutDays } from './data/training'
import { TrainingScreen } from './screens'
import { useGuidePosition } from './lib/guide-position'
import { planFromRoutine, type TrainingPlan } from './lib/training-plan'
import type { Exercise } from './types'
import { type Attendance } from './lib/attendance'

const account=vi.hoisted(()=>({
  session:{user:{id:'local-editor-fixture'}},values:{} as Record<string,unknown>,confirmedValues:{} as Record<string,unknown>,
  complete:true,loading:false,saving:false,error:'',set:vi.fn(),flush:vi.fn(),remove:vi.fn()
}))
vi.mock('./lib/account',()=>({useAccount:()=>account,AccountGate:({children}:{children:ReactNode})=>children}))
vi.mock('./lib/storage',async original=>({...await original<typeof import('./lib/storage')>(),useStored:()=>[1,vi.fn()]}))

const date='2026-10-19', key='training:'+date, ownerKey='la-guide:local-editor-fixture'
const [hip,rdl]=workoutDays[0].exercises
const [pulldown,,,,,plank]=workoutDays[1].exercises
const button=(name:string)=>screen.getByRole('button',{name})
const click=(name:string)=>fireEvent.click(button(name))
const bookmark=()=>JSON.parse(localStorage.getItem(ownerKey)!)
const plan=()=>account.values[key] as TrainingPlan

function Guide({onExerciseHistory}:{onExerciseHistory?:(exercise:Exercise)=>void}){
  const position=useGuidePosition(account.session.user.id)
  return <TrainingScreen date={date} {...position} onExerciseHistory={onExerciseHistory} setDate={()=>{}} onDirtyChange={()=>{}} notify={()=>{}}/>
}
function begin(){
  const view=render(<Guide/>)
  click('Empezar entrenamiento')
  return view
}
beforeEach(()=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date(date+'T12:00:00'))
  localStorage.clear()
  const original=planFromRoutine(workoutDays[0])
  original.exercises=original.exercises.slice(0,2)
  account.values={[key]:original}
  account.confirmedValues={[key]:original}
  account.flush.mockReset().mockResolvedValue(undefined)
  account.set.mockReset().mockImplementation((name,value)=>{
    const next=typeof value==='function'?value(account.values[name]):value
    account.values[name]=next;account.confirmedValues[name]=next
  })
  Object.defineProperty(navigator,'onLine',{configurable:true,value:true})
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')}
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')}
  HTMLElement.prototype.scrollIntoView=vi.fn()
})
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks()})

it('mantiene el ejercicio, sus series y el reloj pausado al cambiar el orden y recargar',async()=>{
  const view=begin()
  click('Siguiente ejercicio '+rdl.name)
  fireEvent.change(screen.getByLabelText('Peso en kg, serie 1'),{target:{value:'37,5'}})
  vi.setSystemTime(new Date(date+'T12:02:14'))
  click('Pausar')
  const before=bookmark()
  click('Editar ejercicios')
  expect(screen.getByText('Entrenamiento en pausa')).toBeTruthy()
  click('Ajustar '+rdl.name);click('Subir '+rdl.name)
  expect(account.set).not.toHaveBeenCalled()
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(plan().exercises.map(item=>item.exerciseId)).toEqual([rdl.id,hip.id])
  expect(bookmark()).toMatchObject({index:0,exerciseId:rdl.id,clock:before.clock,setLog:before.setLog})
  view.unmount()
  render(<Guide/>)
  expect(screen.getByRole('heading',{name:rdl.name})).toBeTruthy()
  expect((screen.getByLabelText('Peso en kg, serie 1') as HTMLInputElement).value).toBe('37,5')
  expect(button('Reanudar')).toBeTruthy()
  expect(account.values['attendance:'+date]).toBeUndefined()
})

it('sustituye, añade y quita del día, y el recibo mantiene las series del ejercicio retirado',async()=>{
  begin()
  fireEvent.change(screen.getByLabelText('Repeticiones, serie 1'),{target:{value:'9'}})
  click('Editar ejercicios')
  click('Ajustar '+hip.name);click('Cambiar ejercicio')
  const dialog=within(screen.getByRole('dialog',{name:'Cambiar '+hip.name}))
  fireEvent.change(dialog.getByRole('searchbox'),{target:{value:rdl.name}})
  expect((dialog.getByRole('button',{name:'Usar '+rdl.name}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(dialog.getByRole('searchbox'),{target:{value:plank.name}})
  fireEvent.click(dialog.getByRole('button',{name:'Usar '+plank.name}))
  click('Ajustar '+rdl.name);click('Quitar ejercicio')
  click('Añadir ejercicios')
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:pulldown.name}})
  click('Añadir '+pulldown.name);click('Ver mi rutina')
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(screen.getByRole('heading',{name:plank.name})).toBeTruthy()
  expect(plan().exercises[0]).toMatchObject({exerciseId:plank.id,sets:plank.sets,reps:plank.reps})
  expect(account.values['attendance:'+date]).toBeUndefined()
  click('Finalizar')
  await act(async()=>click('Guardar entrenamiento'))
  const entry=account.values['attendance:'+date] as Attendance
  expect(entry.exerciseNames).toEqual([plank.name,pulldown.name,hip.name])
  expect(entry.performedSets).toMatchObject([{exerciseIndex:2,hevyId:hip.hevyId,replaced:true,sets:[{number:1,amount:9}]}])
})

it('permite descartar, bloquea una lista vacía y conserva el borrador ante un cambio concurrente',async()=>{
  begin()
  const original=plan(),clock=bookmark().clock
  click('Editar ejercicios');click('Ajustar '+hip.name);click('Quitar ejercicio')
  click('Ajustar '+rdl.name);click('Quitar ejercicio')
  expect((button('Guardar y volver al entrenamiento') as HTMLButtonElement).disabled).toBe(true)
  const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  click('Volver')
  expect(screen.getByRole('heading',{name:'Editar ejercicios'})).toBeTruthy()
  click('Volver')
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('heading',{name:hip.name})).toBeTruthy()
  expect(account.set).not.toHaveBeenCalled()
  click('Editar ejercicios');click('Ajustar '+hip.name);click('Bajar '+hip.name)
  account.values[key]={...original,title:'Cambio en otro dispositivo'}
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(screen.getByText(/La rutina guardada ha cambiado/)).toBeTruthy()
  expect(screen.getByRole('heading',{name:'Editar ejercicios'})).toBeTruthy()
  expect(plan().title).toBe('Cambio en otro dispositivo')
  expect(bookmark().clock).toEqual(clock)
})

it('evita escrituras tardías si la sesión termina desde otra pestaña mientras espera la sincronización',async()=>{
  begin();click('Editar ejercicios');click('Ajustar '+hip.name);click('Bajar '+hip.name)
  let release!:()=>void
  account.flush.mockImplementationOnce(()=>new Promise<void>(resolve=>{release=resolve}))
  click('Guardar y volver al entrenamiento')
  act(()=>{
    localStorage.removeItem(ownerKey)
    window.dispatchEvent(new StorageEvent('storage',{key:ownerKey}))
  })
  await act(async()=>release())
  expect(account.set).not.toHaveBeenCalled()
  expect(localStorage.getItem(ownerKey)).toBeNull()
})


it('recupera las series del día al volver a añadir el mismo ejercicio de otra variante semanal',async()=>{
  const variant=workoutDays[3].exercises[1]
  expect(variant.hevyId).toBe(hip.hevyId)
  plan().exercises[0]={...plan().exercises[0],exerciseId:variant.id}
  begin()
  fireEvent.change(screen.getByLabelText('Repeticiones, serie 1'),{target:{value:'12'}})
  click('Editar ejercicios');click('Ajustar '+hip.name)
  expect(screen.getByText(/Tu serie anotada se conservará/)).toBeTruthy()
  click('Quitar ejercicio')
  await act(async()=>click('Guardar y volver al entrenamiento'))
  click('Editar ejercicios');click('Añadir ejercicios')
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:hip.name}})
  click('Añadir '+hip.name);click('Ver mi rutina')
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(plan().exercises.map(item=>item.exerciseId)).toEqual([rdl.id,variant.id])
  click('Siguiente ejercicio '+hip.name)
  expect((screen.getByLabelText('Repeticiones, serie 1') as HTMLInputElement).value).toBe('12')
})

it('abre la evolución del ejercicio exacto solo si tiene series anteriores confirmadas',()=>{
  const previousDate='2026-01-19'
  account.confirmedValues['attendance:'+previousDate]={
    date:previousDate,type:'strength',title:'Historial sintético',completedAt:previousDate+'T12:00:00Z',
    exerciseNames:[hip.name],performedSets:[{exerciseIndex:0,hevyId:hip.hevyId,unit:'reps',sets:[{number:1,kg:35,amount:10}]}]
  }
  const history=vi.fn()
  render(<Guide onExerciseHistory={history}/>)
  click('Empezar entrenamiento')
  const before=bookmark()
  click('Ver evolución de '+hip.name)
  expect(history).toHaveBeenCalledWith(expect.objectContaining({id:hip.id,hevyId:hip.hevyId}))
  expect(bookmark()).toEqual(before)
  click('Siguiente ejercicio '+rdl.name)
  expect(screen.queryByRole('button',{name:/Ver evolución/})).toBeNull()
})

it('mantiene el borrador sin conexión y al reintentar un envío interrumpido guarda solo una vez',async()=>{
  begin();click('Editar ejercicios');click('Ajustar '+hip.name);click('Bajar '+hip.name)
  act(()=>{
    Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
    window.dispatchEvent(new Event('offline'))
  })
  expect((button('Guardar y volver al entrenamiento') as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText('Conéctate a internet para guardar tus cambios.')).toBeTruthy()
  act(()=>{
    Object.defineProperty(navigator,'onLine',{configurable:true,value:true})
    window.dispatchEvent(new Event('online'))
  })
  account.flush.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Network'))
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(screen.getByText(/No se pudo confirmar el guardado/)).toBeTruthy()
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(account.set).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('heading',{name:hip.name})).toBeTruthy()
})


it('editar un marcador antiguo conserva el tiempo sin medir hasta que se inicie el cronómetro',async()=>{
  localStorage.setItem(ownerKey,JSON.stringify({date,index:0,open:true}))
  render(<Guide/>)
  click('Editar ejercicios');click('Ajustar '+hip.name);click('Bajar '+hip.name)
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(button('Iniciar cronómetro')).toBeTruthy()
  expect(bookmark()).not.toHaveProperty('clock')
  expect(bookmark()).toMatchObject({index:1,exerciseId:hip.id})
})
