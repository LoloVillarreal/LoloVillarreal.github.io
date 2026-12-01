import type { SetLog } from './lib/workout-sets'
import { CardioPicker } from './CardioPicker'
import { cardioLabel } from './lib/cardio-options'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import ExercisePhoto from './ExercisePhoto'
import './planner-layout.css'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { workoutDays } from './data/training'
import { useAccount } from './lib/account'
import { exerciseLibrary, planFromRoutine, plannedExercise, trainingEntryValid, type PlannedExercise, type TrainingPlan } from './lib/training-plan'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, KeyboardSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import SortableExercise, { ExerciseRowContent } from './SortableExercise'
import { guideByName } from './lib/exercise-guides'
import { alternativeExercise, catalogById, equipmentNames, exerciseById, matchesExercise } from './lib/exercise-library'
import { allReplacementEquipment, replacementEquipmentLabel, suggestedReplacements } from './lib/exercise-alternatives'
import { isoDate, parseDate } from './lib/dates'
import { samePlan } from './lib/today-replacement'
import { RoutineDuration } from './RoutineDuration'
import { RoutineGifDownload } from './RoutineGifDownload'
import { shortCustomPlan } from './lib/short-strength'
import { repeatDateIssue } from './lib/repeat-routine'

const planChanged='La rutina guardada ha cambiado. Vuelve a abrirla para revisar los ejercicios.'
const repeatPlanChanged='La rutina guardada ha cambiado. Tu selección sigue aquí. Revisa la fecha antes de guardarla.'

export function TrainingPlanner({date,initial,newRoutine,allowOpen=true,liveSession,onSaved,onCancel,onDirtyChange}:{
  date:string; initial:TrainingPlan;allowOpen?:boolean; newRoutine?:{previous?:TrainingPlan;allowStart:boolean;short?:boolean;fromRecent?:boolean;fromRecord?:{ pendingDate?:string; onReconsider:(plan:TrainingPlan)=>void }}
  onCancel:()=>void; onDirtyChange:(dirty:boolean)=>void
} & (
  {liveSession?:undefined;onSaved:(start:boolean)=>void} |
  {liveSession:{exerciseId?:string;replace?:boolean;paused:boolean;setLog?:SetLog;onSaved:(plan:TrainingPlan,exerciseId?:string)=>void};onSaved?:undefined}
)){
  const account=useAccount(),wednesday=parseDate(date).getDay()===3
  const [plan,setPlan]=useState<TrainingPlan>(initial),[query,setQuery]=useState(''),[muscle,setMuscle]=useState('Todos'),[equipment,setEquipment]=useState('Todos'),[expanded,setExpanded]=useState<string|null>(null),[dragging,setDragging]=useState<string|null>(null),[libraryOpen,setLibraryOpen]=useState(!!liveSession?.replace||!!newRoutine&&!newRoutine.fromRecent),[copyDate,setCopyDate]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
  const sensors=useSensors(useSensor(MouseSensor,{activationConstraint:{distance:6}}),useSensor(TouchSensor,{activationConstraint:{delay:240,tolerance:8}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}))
  const initialValue=useRef(JSON.stringify(initial)),messageRef=useRef<HTMLParagraphElement>(null)
  const originalPlan=useRef(newRoutine?newRoutine.previous:initial)
  const writtenPlan=useRef<TrainingPlan>()
  const latestValues=useRef(account.values)
  latestValues.current=account.values
  const pendingDate=useRef(newRoutine?.fromRecord?.pendingDate)
  pendingDate.current=newRoutine?.fromRecord?.pendingDate
  const [repeatConflict,setRepeatConflict]=useState(false)
  const addButton=useRef<HTMLButtonElement>(null)
  const libraryTrigger=useRef<HTMLElement|null>(null)
  const editorTitle=useRef<HTMLHeadingElement>(null)
  const [replacing,setReplacing]=useState<string|null>(liveSession?.replace?liveSession.exerciseId??null:null)
  const [browseReplacements,setBrowseReplacements]=useState(false)
  const [resultsLimit,setResultsLimit]=useState(24)
  const [focusId,setFocusId]=useState(liveSession?.exerciseId)
  const mounted=useRef(false)
  useEffect(()=>{
    mounted.current=true
    if(liveSession||newRoutine?.fromRecent)editorTitle.current?.focus({preventScroll:true})
    return ()=>{mounted.current=false}
  },[])
  function openLibrary(trigger:HTMLElement,replaceId:string|null=null) {
    libraryTrigger.current=trigger
    setReplacing(replaceId)
    setQuery('');setMuscle('Todos');setEquipment(allReplacementEquipment);setResultsLimit(24);setBrowseReplacements(false)
    setLibraryOpen(true)
  }
  function closeLibrary(nextExerciseId?:string) {
    setLibraryOpen(false)
    setReplacing(null)
    requestAnimationFrame(()=>{
      const trigger=libraryTrigger.current
      const target=(nextExerciseId?document.getElementById('edit-exercise-'+nextExerciseId):null)??(trigger?.isConnected?trigger:addButton.current)
      target?.focus({preventScroll:true})
    })
  }
  function removeExercise(id:string) {
    const index=plan.exercises.findIndex(item=>item.exerciseId===id)
    const remaining=plan.exercises.filter(item=>item.exerciseId!==id)
    if(id===focusId)setFocusId(remaining[Math.min(index,remaining.length-1)]?.exerciseId)
    setPlan({...plan,exercises:remaining})
    if(expanded===id)setExpanded(null)
  }
  function selectExercise(choice:typeof exerciseLibrary[number]) {
    // The weekday plans can use different local IDs for the same catalog movement.
    // Re-adding a logged lift must bring its existing sets back into view.
    const loggedId=Object.keys(liveSession?.setLog??{}).find(id=>exerciseById.get(id)?.hevyId===choice.hevyId)
    const exercise=(loggedId && exerciseById.get(loggedId)) || choice
    const existing=plan.exercises.find(item=>exerciseById.get(item.exerciseId)?.hevyId===exercise.hevyId)
    if(replacing){
      if(existing)return
      const old=exerciseById.get(replacing)
      const sameUnit=(old?.unit??'reps')===(exercise.unit??'reps')
      const exercises=plan.exercises.map(item=>item.exerciseId!==replacing?item:
        sameUnit?{...item,exerciseId:exercise.id}:plannedExercise(exercise))
      setPlan({...plan,exercises})
      if(focusId===replacing)setFocusId(exercise.id)
      setExpanded(exercise.id)
      closeLibrary(exercise.id)
    }else if(existing){
      removeExercise(existing.exerciseId)
    }else if(plan.exercises.length<30){
      setPlan({...plan,exercises:[...plan.exercises,plannedExercise(exercise)]})
      if(!focusId)setFocusId(exercise.id)
    }
  }
  const dirty=JSON.stringify(plan)!==initialValue.current
  useEffect(()=>{onDirtyChange(dirty);return()=>onDirtyChange(false)},[dirty,onDirtyChange])
  useEffect(()=>{if(!dirty)return;const guard=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard)},[dirty])
  useEffect(()=>{if(message)messageRef.current?.focus()},[message])
  function close(){
    if(busy)return
    if(!dirty){onCancel();return}
    const question=writtenPlan.current
      ? 'El último guardado está pendiente de confirmación. ¿Volver y descartar los ajustes que aún no has enviado?'
      : 'Hay cambios sin guardar en tu rutina. ¿Quieres salir y descartarlos?'
    if(confirm(question))onCancel()
  }
  const choices=workoutDays.filter(day=>(!wednesday||day.type!=='strength')&&(day.type!=='recovery'||day.day===6))
  const [startOnSave,setStartOnSave]=useState(false)
  const [short,setShort]=useState(newRoutine?.short??false)
  const shortVersion=newRoutine && short && plan.type==='strength' ? shortCustomPlan(plan) : null
  const [online,setOnline]=useState(()=>navigator.onLine)
  const saving=useRef(false)
  useEffect(()=>{
    const sync=()=>setOnline(navigator.onLine)
    window.addEventListener('online',sync)
    window.addEventListener('offline',sync)
    return ()=>{window.removeEventListener('online',sync);window.removeEventListener('offline',sync)}
  },[])
  function chooseRoutine(day:typeof workoutDays[number]){
    const next=planFromRoutine(day)
    if(next.type==='cardio'&&plan.type!=='cardio')next.cardio={activity:'',minutes:0}
    if(next.type==='cardio'&&plan.type==='cardio')next.cardio=plan.cardio
    setPlan(next)
    setStartOnSave(false)
    setMessage('')
    setLibraryOpen(false)
  }
  const ids=plan.exercises.map(item=>item.exerciseId)
  const selectedHevy=ids.map(id=>exerciseById.get(id)?.hevyId)
  const replacingExercise=replacing?exerciseById.get(replacing):undefined
  const suggest=replacingExercise&&!browseReplacements&&!query.trim() ? replacingExercise : undefined
  const guideAlternatives=suggest&&equipment===allReplacementEquipment?suggest.alternatives.flatMap(name=>{
    const guide=guideByName.get(name)
    return guide&&!alternativeExercise(name)?[guide]:[]
  }):[]
  const visible=!libraryOpen?[]:suggest?suggestedReplacements(suggest,selectedHevy,equipment):exerciseLibrary.filter(exercise=>
    (muscle==='Todos'||exercise.muscle===muscle)&&(equipment===allReplacementEquipment||catalogById.get(exercise.hevyId)?.equipment===equipment)&&matchesExercise(exercise,query))
  const change=(index:number,patch:Partial<PlannedExercise>)=>setPlan(previous=>({...previous,exercises:previous.exercises.map((item,i)=>i===index?{...item,...patch}:item)}))
  const move=(index:number,direction:number)=>setPlan(previous=>{const next=[...previous.exercises];[next[index],next[index+direction]]=[next[index+direction],next[index]];return {...previous,exercises:next}})
  const cardioIncomplete=plan.type==='cardio'&&(!plan.cardio.activity||!Number.isInteger(plan.cardio.minutes)||plan.cardio.minutes<1||plan.cardio.minutes>180)
  const strengthEmpty=plan.type==='strength'&&plan.exercises.length===0
  const canStart=newRoutine?.allowStart && date===isoDate() && plan.type!=='recovery'
  const showSave=dirty||!!newRoutine&&!strengthEmpty||startOnSave
  const repeatIssue=newRoutine?.fromRecord?repeatDateIssue(date,isoDate(),account.values,pendingDate.current):''
  const saveDisabled=busy||account.loading||!account.complete||!online||cardioIncomplete||strengthEmpty||!!repeatIssue||repeatConflict
  const reconsider=async()=>{
    if(saving.current||!online||!newRoutine?.fromRecord)return
    saving.current=true
    setBusy(true)
    try{
      await account.refresh()
      if(mounted.current)newRoutine.fromRecord.onReconsider(shortVersion??plan)
    }catch{
      if(mounted.current)setMessage('No se pudieron actualizar los planes. Tu selección sigue aquí.')
    }finally{
      saving.current=false
      if(mounted.current)setBusy(false)
    }
  }
  const save=async(start:boolean)=>{
    if(saving.current||saveDisabled)return
    if(!plan.title.trim())return setMessage('Pon un nombre a la sesión en Más opciones.')
    if(!trainingEntryValid(`training:${date}`,plan))return setMessage('Revisa los datos de la sesión y el rango de cada ejercicio.')
    saving.current=true
    setBusy(true)
    setMessage('')
    try{
      await account.flush()
      if(!mounted.current)return
      const key='training:'+date
      const next=shortVersion??{...plan,title:plan.title.trim()}
      const currentRepeatIssue=newRoutine?.fromRecord?repeatDateIssue(date,isoDate(),latestValues.current,pendingDate.current):''
      if(currentRepeatIssue){setMessage(currentRepeatIssue);return}
      if(newRoutine?.fromRecord){
        await account.editConfirmed(key,latest=>{
          const issue=repeatDateIssue(date,isoDate(),latestValues.current,pendingDate.current)
          if(issue)throw Error(issue)
          const readable=trainingEntryValid(key,latest)
          if(readable&&samePlan(latest,next))return latest
          const expected=originalPlan.current
          if(latest!==expected&&!(readable&&expected&&samePlan(latest,expected)))throw Error(repeatPlanChanged)
          return next
        })
      }else if(samePlan(writtenPlan.current,next)){
        if(!samePlan(latestValues.current[key],next))throw Error(planChanged)
      }else{
        account.set(key,(current:unknown)=>{
          const expected=writtenPlan.current??originalPlan.current
          if(current!==expected && !(expected&&samePlan(current,expected)))throw Error(planChanged)
          return next
        })
        writtenPlan.current=next
        await account.flush()
      }
      if(mounted.current){
        if(liveSession)liveSession.onSaved(next,focusId)
        else onSaved(start&&allowOpen&&plan.type!=='recovery')
      }
    }catch(error){
      if(mounted.current){
        const conflict=error instanceof Error && error.message===repeatPlanChanged
        if(conflict)setRepeatConflict(true)
        setMessage(conflict?repeatPlanChanged:error instanceof Error && error.message===planChanged?planChanged:'No se pudo confirmar el guardado. Tus cambios siguen aquí. Vuelve a intentarlo con conexión.')
      }
    }finally{
      saving.current=false
      if(mounted.current)setBusy(false)
    }
  }
  const heading=liveSession?'Editar ejercicios':plan.type==='cardio'?'Editar cardio':plan.type==='recovery'?'Editar descanso':newRoutine?.fromRecent?plan.title:newRoutine?'Mi rutina':'Editar entrenamiento'
  return <section className="card training-planner day-plan-editor" aria-labelledby="plan-editor-title">
    <header className="plan-editor-header">
      <div><p>{liveSession?(liveSession.paused?'Entrenamiento en pausa':'Entrenamiento en curso'):new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long'}).format(parseDate(date))}</p><h2 id="plan-editor-title" ref={editorTitle} tabIndex={-1}>{heading}</h2></div>
      <button className="text-button" disabled={busy} onClick={close}>{liveSession?'Volver':'Cerrar'}</button>
    </header>
    <fieldset className="plan-editor-body" disabled={busy} aria-busy={busy}>
    {plan.type==='strength'&&<><div className="section-head"><h3>Ejercicios · {plan.exercises.length}</h3><button ref={addButton} className="secondary" aria-haspopup="dialog" onClick={event=>openLibrary(event.currentTarget)}><Plus size={16}/>Añadir ejercicios</button></div>
      {strengthEmpty&&<p className="small-note">Añade al menos un ejercicio para guardar esta rutina.</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[({transform})=>({...transform,x:0})]} accessibility={{screenReaderInstructions:{draggable:'Pulsa espacio para recoger un ejercicio, flechas arriba o abajo para moverlo, espacio para soltar y Escape para cancelar.'},announcements:{onDragStart:({active})=>`Reordenando ${exerciseById.get(String(active.id))?.name}.`,onDragOver:({over})=>over?`Posición ${plan.exercises.findIndex(item=>item.exerciseId===over.id)+1}.`:undefined,onDragEnd:({over})=>over?'Orden actualizado. Guarda el entrenamiento para conservarlo.':'Movimiento cancelado.',onDragCancel:()=>'Movimiento cancelado.'}}} onDragStart={({active})=>{setDragging(String(active.id));setExpanded(null)}} onDragCancel={()=>setDragging(null)} onDragEnd={({active,over})=>{setDragging(null);if(over&&active.id!==over.id)setPlan(previous=>({...previous,exercises:arrayMove(previous.exercises,previous.exercises.findIndex(item=>item.exerciseId===active.id),previous.exercises.findIndex(item=>item.exerciseId===over.id))}))}}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}><ol className="planned-exercises compact-exercise-list">{plan.exercises.map((item,index)=><SortableExercise key={item.exerciseId} item={item} exercise={exerciseById.get(item.exerciseId)!} current={!!liveSession&&focusId===item.exerciseId} loggedSets={liveSession?.setLog?.[item.exerciseId]?.length} index={index} total={plan.exercises.length} expanded={expanded===item.exerciseId} disabled={busy} onExpand={()=>setExpanded(expanded===item.exerciseId?null:item.exerciseId)} onChange={patch=>change(index,patch)} onMove={direction=>move(index,direction)} onReplace={liveSession?trigger=>openLibrary(trigger,item.exerciseId):undefined} onRemove={()=>removeExercise(item.exerciseId)}/>)}</ol></SortableContext>
        {createPortal(<DragOverlay>{dragging&&<div className="exercise-drag-preview"><ExerciseRowContent exercise={exerciseById.get(dragging)!} item={plan.exercises.find(item=>item.exerciseId===dragging)!}/></div>}</DragOverlay>,document.body)}
      </DndContext>
      {!strengthEmpty&&<p className="reorder-hint">Toca un ejercicio para ajustarlo o arrástralo por el asa.</p>}
      {libraryOpen&&<LibraryDialog count={plan.exercises.length} replaceName={replacingExercise?.name} onClose={()=>closeLibrary()}>
        <div className="exercise-library">
          <div className="library-filters">
            <label className="library-search"><span><Search size={16} aria-hidden="true"/>Buscar ejercicio</span><input type="search" value={query} onChange={e=>{setQuery(e.target.value);setResultsLimit(24)}} placeholder={replacingExercise?'Nombre':'Nombre o músculo'}/></label>
            <label><span>{replacingExercise?'Material disponible':'Material'}</span><span className="library-select">
              <select value={equipment} onChange={e=>{setEquipment(e.target.value);setResultsLimit(24)}}>
                <option value={allReplacementEquipment}>{replacingExercise?'Cualquiera':'Todo el material'}</option>
                {Object.entries(equipmentNames).map(([key,label])=><option key={key} value={key}>{replacingExercise&&key==='none'?'Sin carga':label}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden="true"/>
            </span></label>
            {!suggest&&<label className="library-muscle-filter"><span>Grupo muscular</span><span className="library-select">
              <select value={muscle} onChange={e=>{setMuscle(e.target.value);setResultsLimit(24)}}>{['Todos',...new Set(exerciseLibrary.map(exercise=>exercise.muscle))].map(group=><option key={group}>{group}</option>)}</select>
              <ChevronDown size={16} aria-hidden="true"/>
            </span></label>}
          </div>
          {replacingExercise&&<div className="library-replacement-heading">
            <h3 id="replacement-results-title">{suggest?'Alternativas sugeridas':'Catálogo de ejercicios'}</h3>
            <button type="button" className="text-button" aria-label={suggest?'Ver catálogo completo':undefined} onClick={()=>{
              setBrowseReplacements(!!suggest);setQuery('');setMuscle('Todos');setResultsLimit(24)
            }}>{suggest?'Ver catálogo':'Ver sugerencias'}</button>
          </div>}
          {replacingExercise&&equipment==='none'&&<p className="library-replacement-note">Algunas variantes sin carga externa requieren un apoyo estable.</p>}
          <section className="library-results" aria-labelledby={replacingExercise?'replacement-results-title':undefined}>{visible.slice(0,resultsLimit).map(exercise=>{
            const added=selectedHevy.includes(exercise.hevyId)
            return <div key={exercise.hevyId} className="library-exercise">
              <ExercisePhoto exercise={exercise}/><span><strong>{exercise.name}</strong><small>{exercise.muscle}{replacingExercise&&<>
                {' · '}{replacementEquipmentLabel(catalogById.get(exercise.hevyId)?.equipment)}{' · '}
                {exercise.unit==='seconds'?'Segundos':exercise.unit==='meters'?'Metros':exercise.perSide?'Reps por lado':'Reps'}</>}</small></span>
              <button type="button" className="library-exercise-choice" data-added={added||undefined}
                aria-label={added?'En rutina: '+exercise.name+(replacing?'':'. Quitar'):(replacing?'Usar ':'Añadir ')+exercise.name}
                disabled={replacing?added:!added&&plan.exercises.length>=30} onClick={()=>selectExercise(exercise)}>
                {added?<Check size={16} aria-hidden="true"/>:<Plus size={16} aria-hidden="true"/>}{added?'En rutina':replacing?'Usar':'Añadir'}
              </button>
            </div>
          })}{visible.length>resultsLimit&&<button type="button" className="secondary full" onClick={()=>setResultsLimit(limit=>limit+24)}>Ver más ejercicios</button>}{visible.length===0&&<p className="empty">{suggest?'No hay alternativas sugeridas con este material. Puedes cambiar el filtro o abrir el catálogo.':'No hay coincidencias. Ajusta la búsqueda o los filtros.'}</p>}</section>
          {guideAlternatives.length>0&&<div className="library-alternatives">{guideAlternatives.map(guide=>
            <details key={guide.name}><summary>{guide.name} · técnica</summary><p>{guide.instruction}</p></details>)}</div>}
          {!suggest&&<p className="small-note">{visible.length} de {exerciseLibrary.length} ejercicios del catálogo estándar de Hevy.</p>}
        </div>
      </LibraryDialog>}
    </>}
    {plan.type==='cardio'&&<CardioPicker key={plan.type} activity={plan.cardio.activity}
      minutes={plan.cardio.minutes?String(plan.cardio.minutes):''} disabled={busy}
      onActivity={activity=>setPlan(previous=>({...previous,
        title:previous.title===previous.cardio.activity||previous.title===cardioLabel(previous.cardio.activity)?cardioLabel(activity):previous.title,
        cardio:{...previous.cardio,activity}}))}
      onMinutes={minutes=>setPlan(previous=>({...previous,cardio:{...previous.cardio,minutes:Number(minutes)}}))}/>}
    {plan.type==='recovery'&&<p className="plan-editor-rest">Día de descanso. Puedes añadir una nota para esta fecha.</p>}
    {!liveSession&&<><details className="plan-editor-fold">
      <summary>Notas{plan.notes?' de la sesión':' (opcional)'}</summary>
      <label>Nota para este día<textarea maxLength={2000} value={plan.notes} onChange={event=>setPlan({...plan,notes:event.target.value})}/></label>
    </details>
    <details className="plan-editor-fold">
      <summary>Más opciones</summary>
      <div className="plan-advanced">
        <label>Nombre del entrenamiento<input maxLength={100} value={plan.title} onChange={event=>setPlan({...plan,title:event.target.value})}/></label>
        {!newRoutine?.fromRecord&&<><details className="plan-editor-fold">
          <summary>Cambiar de rutina</summary>
          <div className="routine-picker">{choices.map(day=><button className="routine-option" key={day.day} onClick={()=>chooseRoutine(day)}>
            <strong>{day.title}</strong><span>{day.type==='strength'?`${day.exercises.length} ejercicios`:day.type==='cardio'?'Cardio':'Descanso'}{day.optional?' · opcional':''}</span>
          </button>)}
          {!wednesday&&<button className="routine-option" onClick={()=>{setPlan({...planFromRoutine(workoutDays[0]),title:'Mi entrenamiento',exercises:[]});setLibraryOpen(true);setStartOnSave(false);setMessage('')}}>
            <strong>Crear desde cero</strong><span>Elige tus ejercicios</span>
          </button>}</div>
        </details>
        <details className="plan-editor-fold">
          <summary>Copiar de otra fecha</summary>
          <label>Fecha de la rutina<input type="date" value={copyDate} onChange={event=>setCopyDate(event.target.value)}/></label>
          <button className="secondary" disabled={!copyDate} onClick={()=>{
            const saved=account.values[`training:${copyDate}`]
            if(!trainingEntryValid(`training:${copyDate}`,saved))return setMessage('Esa fecha todavía no tiene una selección guardada.')
            if(wednesday&&saved.type==='strength')return setMessage('El miércoles solo puedes copiar cardio o descanso.')
            setPlan(structuredClone(saved))
            setStartOnSave(false)
            setMessage('Selección copiada. Guarda los cambios para usarla este día.')
          }}>Copiar a este día</button>
        </details>
        {allowOpen&&!newRoutine&&plan.type!=='recovery'&&<label className="plan-start-toggle"><input type="checkbox" checked={startOnSave} onChange={event=>setStartOnSave(event.target.checked)}/>Abrir la guía al guardar</label>}
        </>}
      </div>
    </details></>}
    {newRoutine && plan.type==='strength' && !strengthEmpty && <div className="plan-editor-extra">
        <RoutineDuration short={short} onChange={setShort} disabled={busy}/>
        {shortVersion&&<div className="routine-lineup" aria-live="polite"><strong>Para este día · unos 20 min</strong>
          <ul>{shortVersion.exercises.map(item=><li key={item.exerciseId}>{exerciseById.get(item.exerciseId)?.name} <small>· {item.sets} {item.sets===1?'serie':'series'}</small></li>)}</ul>
          <p className="small-note">Se usan tus dos primeros ejercicios, con hasta dos series de cada uno y sus descansos habituales.</p>
        </div>}
    </div>}
    {!liveSession && plan.type==='strength' && <RoutineGifDownload key={date} exercises={(shortVersion??plan).exercises.flatMap(item=>exerciseById.get(item.exerciseId)??[])}/>}
    {message&&<p ref={messageRef} className="planner-message" role="status" tabIndex={-1}>{message}</p>}
    {showSave&&<footer className="plan-editor-footer">
      {!online&&<p role="status">Conéctate a internet para guardar tus cambios.</p>}
      {repeatIssue&&<p role="status">{repeatIssue}</p>}
      {newRoutine?.fromRecord&&newRoutine.previous&&<p>Al guardar, se reemplazará «{newRoutine.previous.title}» en esta fecha.</p>}
      {newRoutine?.fromRecord&&(repeatConflict||repeatIssue)&&<button className="secondary full" type="button" disabled={busy||!online} onClick={reconsider}>Revisar fecha</button>}
      {online&&!account.loading&&!account.complete&&<button className="text-button" onClick={()=>account.refresh().catch(()=>setMessage('No se pudieron cargar tus datos. Vuelve a intentarlo.'))}>Cargar mis datos para guardar</button>}
      {cardioIncomplete&&<p>Elige la actividad e indica entre 1 y 180 minutos.</p>}
      {canStart&&<button className="primary full" disabled={saveDisabled} onClick={()=>save(true)}>{busy?'Guardando…':'Guardar y empezar'}</button>}
      <button className={canStart?'text-button':'primary full'} disabled={saveDisabled} onClick={()=>save(!newRoutine&&startOnSave)}>{busy&&!canStart?'Guardando…':liveSession?'Guardar y volver al entrenamiento':newRoutine?.fromRecord?(newRoutine.previous?'Reemplazar el plan':'Programar rutina'):newRoutine?'Guardar mi rutina':'Guardar cambios'}</button>
    </footer>}
    </fieldset>
  </section>
}

function LibraryDialog({children,onClose,count,replaceName}:{children:ReactNode;onClose:()=>void;count:number;replaceName?:string}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current;if(!dialog)return;const overflow=document.body.style.overflow;document.body.style.overflow='hidden';dialog.showModal();dialog.querySelector<HTMLElement>('h2')?.focus();return()=>{dialog.close();document.body.style.overflow=overflow}},[])
  return <dialog ref={ref} className="library-dialog" data-replacement={!!replaceName||undefined} aria-labelledby="library-title" onCancel={onClose} onKeyDownCapture={event=>{if(event.key==='Escape'&&event.currentTarget.contains(event.target as Node)){event.preventDefault();event.stopPropagation();onClose()}}} onClick={event=>{if(event.target!==event.currentTarget)return;const bounds=event.currentTarget.getBoundingClientRect();if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)onClose()}}>
    <header><h2 id="library-title" tabIndex={-1}>{replaceName?'Cambiar '+replaceName:'Elegir ejercicios'}</h2><button className="icon-button" aria-label="Cerrar biblioteca" onClick={onClose}><X/></button></header>
    {children}
    <footer>{!replaceName&&<span role="status">{count} {count===1?'ejercicio':'ejercicios'} en tu rutina</span>}<button className="primary" onClick={onClose}>{replaceName?'Volver a la lista':count?'Ver mi rutina':'Volver'}</button></footer>
  </dialog>
}
