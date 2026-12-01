import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Activity, ArrowLeft, Check, ChevronRight, Dumbbell, History, Leaf, ListPlus, Play } from 'lucide-react'
import { workoutDays } from './data/training'
import { useAccount } from './lib/account'
import { isoDate, parseDate, shortDate } from './lib/dates'
import { planFromRoutine, trainingEntryValid, type TrainingPlan } from './lib/training-plan'
import { samePlan } from './lib/today-replacement'
import ExercisePhoto from './ExercisePhoto'
import { cardioLabel } from './lib/cardio-options'
import { copyStrengthRoutine, recentStrengthRoutines } from './lib/recent-routines'
import { exerciseById, exerciseImage } from './lib/exercise-library'
import { CardioPicker } from './CardioPicker'
import { TrainingPlanner } from './TrainingPlanner'
import { twentyMinuteRoutine } from './lib/short-strength'
import { RoutineDuration } from './RoutineDuration'
import { RoutineGifDownload } from './RoutineGifDownload'

const noDirtyChange = () => {}
type DayChoiceProps = {
  date: string
  initialKind?: TrainingPlan['type']
  onBegin: () => void
  onSaved: (start: boolean) => void
  pendingDate?:string
  onOpenPending?:()=>void
  returnToRecord?: boolean
  previousPlan?: TrainingPlan
  onCancel?: () => void
  onDirtyChange?: (dirty: boolean) => void
}
export function ActivityMenu({date,onChoose}:{date:string;onChoose:(kind:TrainingPlan['type'])=>void}) {
  const weekday=parseDate(date).getDay()
  return <>
    {weekday===3 && <p>Los miércoles puedes hacer cardio o descansar.</p>}
    {weekday===5 && <p>Entrenar el viernes es opcional.</p>}
    <div className="choice-menu" role="group" aria-label="Tipo de actividad">
      {([
        ['strength','Fuerza','Escoge tus ejercicios',Dumbbell],
        ['cardio','Cardio','Elige la actividad y el tiempo',Activity],
        ['recovery','Descanso','Deja el día para recuperar',Leaf]
      ] as const).filter(([type])=>weekday!==3||type!=='strength').map(([type,label,description,Icon])=>
        <button type="button" key={type} id={'choose-activity-'+type} className={'choice-menu-row choice-menu-'+type}
          aria-label={label} onClick={()=>onChoose(type)}>
          <span className="choice-menu-icon"><Icon size={22} aria-hidden="true"/></span>
          <span className="choice-menu-copy"><strong>{label}</strong><small>{description}</small></span>
          <ChevronRight size={17} aria-hidden="true"/>
        </button>
      )}
    </div>
  </>
}
export function DayChoice({date,initialKind,onBegin,onSaved,onCancel,previousPlan,pendingDate,onOpenPending,returnToRecord=false,onDirtyChange=noDirtyChange}:DayChoiceProps) {
  const account=useAccount()
  const [kind,setKind]=useState(initialKind)
  const [routineDay,setRoutineDay]=useState<number>()
  const [short,setShort]=useState(false)
  const [activity,setActivity]=useState(''),[minutes,setMinutes]=useState('')
  const [preview,setPreview]=useState(false)
  const [custom,setCustom]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [recent,setRecent]=useState<{date:string;plan:TrainingPlan}|null>(null)
  const [recentsOpen,setRecentsOpen]=useState(false)
  const today=isoDate()
  const otherSession=!!pendingDate&&pendingDate!==date
  const hasOtherSession=useRef(otherSession)
  hasOtherSession.current=otherSession
  const pendingLink=otherSession&&date===today?<p className="small-note">Hay un entrenamiento pendiente del {shortDate(pendingDate!)}. Puedes preparar el de hoy.
    {onOpenPending&&<button type="button" className="text-button" onClick={onOpenPending}>Ver sesión pendiente</button>}</p>:null
  const recents=useMemo(()=>kind==='strength'&&account.complete
    ?recentStrengthRoutines(account.confirmedValues,date,today):[],[kind,account.complete,account.confirmedValues,date,today])
  const previous=useRef(previousPlan)
  const heading=useRef<HTMLHeadingElement>(null)
  const customButton=useRef<HTMLButtonElement>(null)
  const previewButton=useRef<HTMLButtonElement>(null)
  const previewId=useId()
  const hasChoice=kind==='recovery'||(kind==='strength'&&routineDay!==undefined)||(kind==='cardio'&&!!activity)
  const [customDirty,setCustomDirty]=useState(false)
  const hasUnsavedChanges=hasChoice || (custom && customDirty)
  const startAfterSave=useRef(false)
  const sending=useRef(false),alive=useRef(true),written=useRef(false)
  const [online,setOnline]=useState(navigator.onLine)
  const key='training:'+date
  useEffect(()=>{
    if(previous.current||returnToRecord)heading.current?.focus()
  },[returnToRecord])
  useEffect(()=>{
    alive.current=true
    const connectivity=()=>setOnline(navigator.onLine)
    window.addEventListener('online',connectivity);window.addEventListener('offline',connectivity)
    return ()=>{alive.current=false;window.removeEventListener('online',connectivity);window.removeEventListener('offline',connectivity)}
  },[])
  useEffect(()=>{
    onDirtyChange(hasUnsavedChanges)
    return ()=>onDirtyChange(false)
  },[hasUnsavedChanges,onDirtyChange])
  useEffect(()=>{
    if(!hasChoice || (custom && customDirty))return
    const guard=(event:BeforeUnloadEvent)=>{
      event.preventDefault()
      event.returnValue=''
    }
    window.addEventListener('beforeunload',guard)
    return ()=>window.removeEventListener('beforeunload',guard)
  },[hasChoice,custom,customDirty])

  const routines=workoutDays.filter(day=>day.type==='strength')
  const choices=short?routines.map(twentyMinuteRoutine):routines
  const strength=choices.find(day=>day.day===routineDay)
  const duration=Number(minutes)
  const ready=kind==='recovery'||(kind==='strength'&&!!strength)||(kind==='cardio'&&!!activity&&Number.isInteger(duration)&&duration>=1&&duration<=180)
  function choose(next:TrainingPlan['type']) {
    onBegin()
    setRecentsOpen(false);setRecent(null);setPreview(false);setKind(next);setRoutineDay(undefined);setShort(false);setActivity('');setMinutes('');setError('')
    requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}))
  }
  async function save(start=false) {
    if(sending.current||!ready||!online||!account.complete||start&&otherSession)return
    let plan:TrainingPlan
    if(kind==='strength'&&strength)plan=planFromRoutine(strength)
    else if(kind==='cardio')plan={...planFromRoutine(workoutDays.find(day=>day.type==='cardio')!),title:cardioLabel(activity),cardio:{activity,minutes:duration}}
    else plan=planFromRoutine(workoutDays.find(day=>day.day===0)!)
    if(!trainingEntryValid(key,plan))return
    if(!written.current)startAfterSave.current=start
    sending.current=true;setBusy(true);setError('')
    try {
      await account.flush()
      if(!alive.current)return
      if(!written.current){
        account.set(key,(current:unknown)=>{
          const changed=previous.current?!samePlan(current,previous.current):current!==undefined
          if(changed)throw Error('La planificación ha cambiado. Vuelve a Inicio para consultar la elección guardada.')
          return plan
        })
        written.current=true
      }
      await account.flush()
      if(alive.current)onSaved(startAfterSave.current&&!hasOtherSession.current)
    } catch(e) {
      if(alive.current)setError(e instanceof Error?e.message:'No se pudo confirmar la elección. Reintenta con conexión.')
    } finally {
      sending.current=false
      if(alive.current)setBusy(false)
    }
  }
  if(custom)return <>{pendingLink}<TrainingPlanner date={date} newRoutine={{previous:previous.current,allowStart:!returnToRecord&&!otherSession,short:recent?false:short,fromRecent:!!recent}}
    initial={recent?.plan??{...planFromRoutine(workoutDays[0]),title:'Mi rutina',exercises:[]}}
    onDirtyChange={setCustomDirty} onCancel={()=>{
      setCustom(false);setRecent(null)
      requestAnimationFrame(()=>{
        const trigger=recent?document.getElementById('recent-routine-'+recent.date):null
        const target=trigger??customButton.current
        target?.focus({preventScroll:true})
      })
    }} onSaved={onSaved}/></>
  return <section className={'card day-choice'+(!kind?' day-choice-index':'')}>
    <p className="day-date">{new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long'}).format(parseDate(date))}</p>
    {kind&&<button type="button" className="choice-type-back" disabled={busy||written.current}
      onClick={()=>{setKind(undefined);setPreview(false);setError('');requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}))}}>
      <ArrowLeft size={16}/>Cambiar tipo de actividad
    </button>}
    <h2 tabIndex={-1} ref={heading}>{kind==='cardio'?'Prepara tu cardio':kind==='strength'?'Prepara tu sesión de fuerza':kind==='recovery'?'Día de descanso':date===isoDate()?'¿Qué quieres hacer hoy?':'¿Qué quieres hacer este día?'}</h2>
    {!kind&&<ActivityMenu date={date} onChoose={choose}/>}
    {kind==='strength'&&<div className="day-choice-options strength-choice" role="group" aria-label="Elige tu rutina">
      <button type="button" ref={customButton} className="primary strength-choice-create" disabled={busy||written.current} onClick={()=>setCustom(true)}>
        <ListPlus size={22} aria-hidden="true"/><span>Elegir mis ejercicios</span><ChevronRight size={18} aria-hidden="true"/>
      </button>
      {recents.length>0&&<div className="recent-routines">
        <button type="button" className="recent-routines-toggle" aria-expanded={recentsOpen} aria-controls="recent-routines-list"
          disabled={busy||written.current} onClick={()=>setRecentsOpen(open=>!open)}>
          <History size={17} aria-hidden="true"/>Mis rutinas recientes<ChevronRight size={16} aria-hidden="true"/>
        </button>
        <ul id="recent-routines-list" hidden={!recentsOpen}>{recents.map(({date:sourceDate,plan})=><li key={sourceDate}>
          <button type="button" id={'recent-routine-'+sourceDate} disabled={busy||written.current}
            onClick={()=>{setRecent({date:sourceDate,plan:copyStrengthRoutine(plan)});setCustom(true)}}>
            <span><strong>{plan.title}</strong><small>{shortDate(sourceDate)} · {plan.exercises.length} {plan.exercises.length===1?'ejercicio':'ejercicios'}</small>
              <small>{plan.exercises.slice(0,2).map(item=>exerciseById.get(item.exerciseId)?.name).join(' · ')}{plan.exercises.length>2?'…':''}</small></span>
            <ChevronRight size={16} aria-hidden="true"/>
          </button>
        </li>)}</ul>
      </div>}
      <h3>Rutinas del plan</h3>
      <RoutineDuration short={short} onChange={setShort} disabled={busy||written.current}/>
      {choices.map((day,index)=><button key={day.day} disabled={busy||written.current}
        className="day-choice-option secondary" aria-pressed={routineDay===day.day} onClick={()=>setRoutineDay(day.day)}><img src={exerciseImage(day.exercises[0])} width="40" height="40" loading="lazy" alt=""/><span>{routines[index].title}<small>{day.exercises.length} ejercicios{short?' · 20 min aprox.':''}</small></span>{routineDay===day.day&&<Check size={17} aria-hidden="true"/>}</button>)}
      {strength&&!preview&&<div className="routine-lineup" aria-live="polite"><strong>Tu selección para este día</strong>
        <ul>{strength.exercises.map(exercise=><li key={exercise.id}>{exercise.name} <small>· {exercise.sets} series</small></li>)}</ul>
      </div>}
    </div>}
    {kind==='cardio'&&<CardioPicker activity={activity} minutes={minutes} disabled={busy||written.current}
      onActivity={setActivity} onMinutes={setMinutes}/>}
    {kind==='recovery'&&<p>El descanso quedará en tu plan. Tus días entrenados se cuentan por separado.</p>}
    {!online&&<p className="small-note" role="status">Conéctate para guardar tu elección.</p>}
    {ready&&(kind==='strength'||((!online||preview)&&kind==='cardio'))&&<button type="button" ref={previewButton} className="text-button choice-preview-toggle" aria-expanded={preview} aria-controls={preview?previewId:undefined} onClick={()=>setPreview(!preview)}>
      {preview?'Ocultar vista previa':!online?'Consultar esta guía sin guardar':'Ver fotos y técnica'}<ChevronRight size={16} aria-hidden="true"/>
    </button>}
    {preview&&ready&&kind!=='recovery'&&<section id={previewId} className="day-choice-preview" aria-label="Guía temporal"
      onKeyDown={event=>{
        if(event.key==='Escape'&&event.currentTarget.contains(event.target as Node)){
          setPreview(false)
          previewButton.current?.focus()
        }
      }}>
      <h3>{kind==='strength'?strength?.title:cardioLabel(activity)}</h3><p className="small-note">{!online?'Consulta temporal. Puedes guardar tu elección cuando vuelvas a tener conexión.':kind==='strength'?'Toca una foto para ver la técnica.':'Tu elección aún no está guardada.'}</p>
      {kind==='strength'?<div className="choice-preview-exercises">{strength?.exercises.map(exercise=><article key={exercise.id}>
        <ExercisePhoto exercise={exercise}/><div><strong>{exercise.name}</strong><small>{exercise.sets} series · {exercise.reps.join('–')} {exercise.unit==='seconds'?'s':'reps'}</small></div>
      </article>)}</div>:<p>{minutes} minutos de {cardioLabel(activity).toLocaleLowerCase('es')}.</p>}
    </section>}
    {kind==='strength' && strength && <RoutineGifDownload key={date} exercises={strength.exercises}/>}
    {kind&&ready&&<div className="choice-save-actions">
      {pendingLink}
      {!otherSession&&date===isoDate()&&kind!=='recovery'&&!returnToRecord&&online&&!written.current&&<button type="button" className="primary full" disabled={busy||!account.complete} onClick={()=>save(true)}>
        <Play size={17} aria-hidden="true"/>{busy?'Guardando…':'Guardar y empezar'}
      </button>}
      <button type="button" className={!otherSession&&date===isoDate()&&kind!=='recovery'&&!returnToRecord&&online&&!written.current?'text-button':'primary full'} disabled={busy||!online||!account.complete}
        onClick={()=>save(false)}>{busy?'Guardando…':written.current?'Reintentar guardado':kind==='recovery'?'Guardar descanso':'Guardar mi elección'}</button>
    </div>}
    {!account.complete&&online&&!account.loading&&<button className="text-button" onClick={()=>account.refresh().catch(()=>setError('No se pudo cargar el plan. Reintenta con conexión.'))}>Cargar mis datos para elegir</button>}
    {(previous.current || returnToRecord) && !written.current && <button type="button" className="text-button day-choice-back" disabled={busy} onClick={onCancel}>Cancelar cambio</button>}
    {error&&<p role="alert" className="warning">{error}</p>}
  </section>
}
