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
  complete:true,loading:false,saving:false,error:'',set:vi.fn(),flush:vi.fn(),remove:vi.fn(),editConfirmed:vi.fn()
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
  account.complete=true;account.loading=false;account.saving=false;account.error=''
  account.session.user.id='local-editor-fixture'
  const original=planFromRoutine(workoutDays[0])
  original.exercises=original.exercises.slice(0,2)
  account.values={[key]:original}
  account.confirmedValues={[key]:original}
  account.flush.mockReset().mockResolvedValue(undefined)
  account.editConfirmed.mockReset().mockImplementation(async(name,transform)=>{
    const next=transform(account.confirmedValues[name])
    account.values[name]=account.confirmedValues[name]=next
  })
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
  expect((dialog.getByRole('button',{name:'En rutina: '+rdl.name}) as HTMLButtonElement).disabled).toBe(true)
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

it('muestra el guardado al editar, bloquea una lista vacía y conserva el borrador ante un cambio concurrente',async()=>{
  begin()
  const original=plan(),clock=bookmark().clock
  click('Editar ejercicios')
  expect(screen.queryByRole('button',{name:'Guardar y volver al entrenamiento'})).toBeNull()
  click('Ajustar '+hip.name);click('Quitar ejercicio')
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

it('un registro diferente del mismo día conserva el borrador local hasta una decisión explícita',()=>{
  const view=begin()
  fireEvent.change(screen.getByLabelText('Peso en kg, serie 1'),{target:{value:'37,5'}})
  fireEvent.change(screen.getByLabelText('Repeticiones, serie 1'),{target:{value:'11'}})
  const before=bookmark(),entryKey='attendance:'+date
  const external={date,type:'strength',title:'Otra sesión de muestra',completedAt:date+'T11:04:00Z',exerciseNames:[plank.name]}
  account.confirmedValues[entryKey]=account.values[entryKey]=external
  view.rerender(<Guide/>)
  const panel=screen.getByRole('region',{name:'Revisar el borrador'})
  expect(panel.textContent).toContain('37,5 kg · 11 reps')
  expect(panel.textContent).toContain('Otra sesión de muestra')
  expect(bookmark()).toMatchObject({setLog:before.setLog,clock:{runningSince:null,startedAt:before.clock.startedAt}})
  click('Descartar borrador de este dispositivo');click('Conservar borrador')
  expect(bookmark().setLog).toEqual(before.setLog)
  view.unmount()
  render(<Guide/>)
  click('Descartar borrador de este dispositivo');click('Confirmar descarte local')
  expect(localStorage.getItem(ownerKey)).toBeNull()
  expect(account.values[entryKey]).toEqual(external)
  expect(account.set).not.toHaveBeenCalled()
  expect(account.remove).not.toHaveBeenCalled()
})

it('recarga sin red solo la rutina activa del propietario y conserva series y posición',()=>{
  plan().notes='Nota privada del día de ejemplo'
  const view=begin()
  click('Siguiente ejercicio '+rdl.name)
  fireEvent.change(screen.getByLabelText('Repeticiones, serie 1'),{target:{value:'8'}})
  expect(bookmark().plan).toMatchObject({notes:'',exercises:plan().exercises})
  view.unmount()
  account.values={};account.confirmedValues={};account.complete=false;account.loading=true
  Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
  const restored=render(<Guide/>)
  expect(screen.getByRole('heading',{name:rdl.name})).toBeTruthy()
  expect((screen.getByLabelText('Repeticiones, serie 1') as HTMLInputElement).value).toBe('8')
  expect(screen.getByText(/Rutina disponible en este dispositivo/)).toBeTruthy()
  expect(screen.queryByRole('button',{name:'Editar ejercicios'})).toBeNull()
  fireEvent.change(screen.getByLabelText('Peso en kg, serie 1'),{target:{value:'15'}})
  expect(bookmark().setLog[rdl.id]).toEqual([{number:1,amount:8,kg:15}])
  account.session.user.id='otro-propietario'
  restored.rerender(<Guide/>)
  expect(screen.queryByRole('heading',{name:rdl.name})).toBeNull()
  expect(screen.queryByRole('region',{name:'Mis series'})).toBeNull()
  expect(account.set).not.toHaveBeenCalled()
})

it('termina sin red, conserva un resumen privado tras recargar, permite seguir y lo envía una sola vez',async()=>{
  const view=begin()
  fireEvent.change(screen.getByLabelText('Repeticiones, serie 1'),{target:{value:'11'}})
  Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
  act(()=>window.dispatchEvent(new Event('offline')))
  click('Finalizar')
  click('Seguir entrenando')
  expect(bookmark().clock.runningSince).toBeTypeOf('number')
  vi.setSystemTime(new Date(date+'T12:06:00'))
  click('Finalizar');click('Terminar y guardar aquí')
  expect(screen.getByRole('region',{name:'Resumen pendiente'}).textContent).toContain('11 reps')
  expect(bookmark().clock.runningSince).toBeNull()
  expect(bookmark().submission.durationSeconds).toBe(360)
  expect(account.values['attendance:'+date]).toBeUndefined()
  view.unmount()
  const restored=render(<Guide/>)
  expect((button('Enviar resumen a mi cuenta') as HTMLButtonElement).disabled).toBe(true)
  vi.setSystemTime(new Date(date+'T12:15:00'))
  click('Seguir entrenando')
  expect(bookmark().submission).toBeUndefined()
  expect(bookmark().clock.elapsedMs).toBe(360000)
  vi.setSystemTime(new Date(date+'T12:16:00'))
  click('Finalizar');click('Terminar y guardar aquí')
  const snapshot=bookmark().submission
  Object.defineProperty(navigator,'onLine',{configurable:true,value:true})
  act(()=>window.dispatchEvent(new Event('online')))
  expect(account.editConfirmed).not.toHaveBeenCalled()
  await act(async()=>click('Enviar resumen a mi cuenta'))
  restored.rerender(<Guide/>)
  expect(account.values['attendance:'+date]).toEqual(snapshot)
  expect(snapshot.durationSeconds).toBe(420)
  expect(localStorage.getItem(ownerKey)).toBeNull()
  expect(account.editConfirmed).toHaveBeenCalledTimes(1)
})

it('la alternativa directa abre el editor, permite cancelar y solo cambia el plan al guardar',async()=>{
  begin()
  const original=plan().exercises.map(item=>item.exerciseId)
  click('Cambiar este ejercicio')
  const alternatives=within(screen.getByRole('region',{name:'Alternativas sugeridas'}))
  fireEvent.click(alternatives.getByRole('button',{name:'Usar Hip thrust en máquina'}))
  expect(plan().exercises.map(item=>item.exerciseId)).toEqual(original)
  vi.spyOn(window,'confirm').mockReturnValue(true)
  click('Volver')
  expect(screen.getByRole('heading',{name:hip.name})).toBeTruthy()
  click('Cambiar este ejercicio')
  const next=within(screen.getByRole('region',{name:'Alternativas sugeridas'})).getByRole('button',{name:'Usar Hip thrust en máquina'})
  fireEvent.click(next)
  await act(async()=>click('Guardar y volver al entrenamiento'))
  expect(plan().exercises[0].exerciseId).not.toBe(original[0])
  expect(bookmark().exerciseId).toBe(plan().exercises[0].exerciseId)
  expect(account.values['attendance:'+date]).toBeUndefined()
})

it('propone variantes del ejercicio con el material disponible y permite recuperar el catálogo completo',()=>{
  begin()
  click('Cambiar este ejercicio')
  const dialog=within(screen.getByRole('dialog',{name:'Cambiar '+hip.name}))
  const material=dialog.getByRole('combobox',{name:'Material disponible'})
  const suggestions=()=>within(dialog.getByRole('region',{name:'Alternativas sugeridas'}))
  expect(suggestions().getAllByRole('button',{name:/^Usar /})[0].getAttribute('aria-label')).toBe('Usar Hip thrust en máquina')
  fireEvent.change(material,{target:{value:'none'}})
  expect(suggestions().getByRole('button',{name:'Usar Hip Thrust'})).toBeTruthy()
  expect(suggestions().queryByRole('button',{name:'Usar Hip thrust en máquina'})).toBeNull()
  expect(dialog.getByText('Algunas variantes sin carga externa requieren un apoyo estable.')).toBeTruthy()
  fireEvent.click(dialog.getByRole('button',{name:'Ver catálogo completo'}))
  expect(dialog.getByRole('region',{name:'Catálogo de ejercicios'})).toBeTruthy()
  expect((material as HTMLSelectElement).value).toBe('none')
  fireEvent.change(material,{target:{value:'Todos'}})
  fireEvent.change(dialog.getByRole('searchbox'),{target:{value:rdl.name}})
  expect((dialog.getByRole('button',{name:'En rutina: '+rdl.name}) as HTMLButtonElement).disabled).toBe(true)
  expect(account.set).not.toHaveBeenCalled()
})

it('distingue la lista del plan pendiente de la confirmada en la sesión y al minimizar',()=>{
  const view=begin()
  const original=plan()
  account.values[key]={...original,exercises:original.exercises.slice(0,1)}
  account.error='No se pudo guardar'
  view.rerender(<Guide/>)
  expect(screen.getByText(/Cambios del plan pendientes/)).toBeTruthy()
  click('Minimizar')
  expect(button('Reintentar guardado del plan')).toBeTruthy()
  expect(bookmark().plan.exercises).toHaveLength(2)
  account.confirmedValues[key]=account.values[key];account.error=''
  view.rerender(<Guide/>)
  expect(screen.queryByRole('button',{name:'Reintentar guardado del plan'})).toBeNull()
  expect(bookmark().plan.exercises).toHaveLength(1)
})

it('al enviar un resumen diferido comprueba primero si otro dispositivo ya registró ese día',async()=>{
  const view=begin()
  fireEvent.change(screen.getByLabelText('Repeticiones, serie 1'),{target:{value:'13'}})
  Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
  act(()=>window.dispatchEvent(new Event('offline')))
  click('Finalizar');click('Terminar y guardar aquí')
  const local=bookmark().submission
  Object.defineProperty(navigator,'onLine',{configurable:true,value:true})
  act(()=>window.dispatchEvent(new Event('online')))
  const other={date,type:'strength',title:'Registro desde otro dispositivo',completedAt:date+'T12:06:20Z',exerciseNames:[plank.name]}
  account.editConfirmed.mockImplementationOnce(async(name,transform)=>{
    const kept=transform(other)
    expect(kept).toBe(other)
    account.confirmedValues[name]=account.values[name]=kept
  })
  await act(async()=>click('Enviar resumen a mi cuenta'))
  view.rerender(<Guide/>)
  const detail=screen.getByRole('region',{name:'Revisar el borrador'})
  expect(detail.textContent).toContain('13 reps')
  expect(detail.textContent).toContain(other.title)
  expect(bookmark().submission).toEqual(local)
  expect(account.values['attendance:'+date]).toBe(other)
})
