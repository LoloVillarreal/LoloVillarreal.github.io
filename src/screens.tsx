import { MachineSettings } from './MachineSettings'
import { techniqueFor } from './lib/exercise-technique'
import ExercisePhoto from './ExercisePhoto'
import { ExerciseWeightButton } from './ExerciseWeight'
import { ExerciseMovement } from './ExerciseMovement'
import { ExerciseSetLog } from './ExerciseSetLog'
import type { SetEntry, SetLog } from './lib/workout-sets'
import { previousExerciseSets } from './lib/previous-exercise-sets'
import { ActiveSessionControls, type SessionReview } from './ActiveSessionControls'
import { RoutineGifDownload } from './RoutineGifDownload'
import BarbellDrawing from './BarbellDrawing'
import { WorkoutReturn, pendingWorkout } from './WorkoutReturn'
import { exerciseUnit } from './lib/exercise-library'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type SetStateAction } from 'react'
import { Apple, ArrowLeft, Calculator, Check, ChevronDown, ChevronLeft, ChevronRight, Dumbbell, Heart, ListOrdered, Play, Salad, Wrench } from 'lucide-react'
import { workoutDays, hevyExport } from './data/training'
import { foods, menu } from './data/nutrition'
import { dayNutrients } from './lib/calculations'
import { attendanceCsv, backupJson, download, progressCsv } from './lib/files'
import { loadBackup, validateBackup } from './lib/db'
import { useStorage, useStored } from './lib/storage'
import { AccountGate, AccountPanel, useAccount } from './lib/account'
import { addDays, isoDate, parseDate, shortDate, validDate, weekDates } from './lib/dates'
import type { AppSettings, Backup, Exercise, NavSection, ProgressDraft, ProgressLog, WorkoutDay, WorkoutLog } from './types'
import { currentExerciseIndex, type GuidePosition, type SessionClock } from './lib/guide-position'
import { attendanceEntryValid, attendanceFromValues, type Attendance } from './lib/attendance'
import { PendingSessionSummary, SessionRecovery } from './SessionRecovery'
import { canCloseConfirmed, workoutClockKey } from './lib/guide-position'
import { samePlan } from './lib/today-replacement'
import { TrainingPlanner } from './TrainingPlanner'
import { RepeatRoutinePicker } from './RepeatRoutinePicker'
import { routineFromAttendance, type RepeatSelection } from './lib/repeat-routine'
import { LoveNote } from './LoveNote'
import { DayChoice } from './DayChoice'
import { planFromRoutine, trainingEntryValid, workoutForDate, type TrainingPlan } from './lib/training-plan'
import { currentTheme } from './lib/appearance'
import { ThemeOptions } from './Appearance'
import { PreferenceSwitch } from './PreferenceSwitch'
import { WorkoutScreenOption } from './WorkoutScreenAwake'
import { RestTimer } from './RestTimer'
import { WeekPlan } from './WeekPlan'
import './daily-simple.css'
import './home-journey.css'
import { cardioLabel } from './lib/cardio-options'
import { TrainingCalendar, AttendanceControl } from './TrainingCalendar'

const fmt=(n:number,digits=0)=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:digits}).format(n)
const uid=()=>crypto.randomUUID()
const dateLabel=(date:string)=>new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long'}).format(parseDate(date))
type Notify=(message:string)=>void
type Setter<T>=(value:SetStateAction<T>)=>void
const failure='No se ha podido guardar. Tus cambios siguen en pantalla; reintenta.'

function SavedDayChoice({date,plan,onChoose,onStart,onDetails,changeRef,pendingDate,onOpenPending}:{
  date:string;plan:TrainingPlan;onChoose:()=>void;onStart:()=>void;onDetails:()=>void;changeRef:React.Ref<HTMLButtonElement>;pendingDate?:string;onOpenPending?:()=>void
}){
  const viewOnly=date!==isoDate()
  const resumePending=!viewOnly && !!pendingDate && pendingDate!==date && !!onOpenPending
  const action=resumePending?'Ver sesión pendiente':viewOnly?'Consultar guía':plan.type==='recovery'?'Ver descanso':plan.type==='cardio'?'Empezar cardio':'Empezar entrenamiento'
  const canStart=resumePending||plan.type!=='strength'||plan.exercises.length>0
  const title=viewOnly?'Plan del día':'Plan de hoy'
  return <section className="card saved-day-choice training-overview" tabIndex={-1}>
    <p className="day-date">{title} · {shortDate(date)}</p>
    <h2>{plan.title}</h2>
    <div className="saved-day-actions">
      {canStart&&<button className="primary full" type="button" aria-label={action} onClick={resumePending?onOpenPending:onStart}>
        {viewOnly||plan.type==='recovery'?<ChevronRight size={16} aria-hidden="true"/>:<Play size={16} aria-hidden="true"/>}
        {action}
      </button>}
      <div>
        <button type="button" ref={changeRef} className="text-button" onClick={onChoose}>Cambiar actividad</button>
        <button type="button" className="text-button" onClick={onDetails} aria-label={'Editar detalles: '+plan.title}>Editar detalles</button>
      </div>
    </div>
  </section>
}

export function HomeScreen({go,reader,startTraining,onStrength,onOpenPlates,onDirtyChange}:{
  go:(section:NavSection,date?:string,tab?:'calc'|'tips'|'settings')=>void
  reader:GuidePosition|null
  startTraining:(date:string,index?:number)=>void
  onStrength:()=>void
  onOpenPlates:()=>void
  onDirtyChange?:(dirty:boolean)=>void
}){
  const account=useAccount(),today=isoDate(),saved=account.values[`training:${today}`]
  const hasPlan=trainingEntryValid(`training:${today}`,saved)
  const [pickingDate,setPickingDate]=useState(''),[startChosen,setStartChosen]=useState(false)
  const changeActivity=useRef<HTMLButtonElement>(null)
  const confirmed = account.confirmedValues ?? account.values
  const activeWorkout = pendingWorkout(reader,account.values,today,confirmed,account.complete)
  useEffect(()=>{
    if(startChosen&&hasPlan){setStartChosen(false);startTraining(today,0)}
  },[startChosen,hasPlan,today,startTraining])
  const attendanceKey = 'attendance:' + today
  const attendance = confirmed[attendanceKey]
  const trainedToday = attendanceEntryValid(attendanceKey, attendance)
  const savedSession = reader && account.values['training:'+reader.date]
  const waitingForPlan = reader && !attendanceEntryValid('attendance:'+reader.date,confirmed['attendance:'+reader.date]) &&
    (!trainingEntryValid('training:'+reader.date,savedSession) || savedSession.type==='recovery')
  const weekStrip = weekDates(today).map(date => ({
    date, trained: date <= today && attendanceEntryValid('attendance:' + date, confirmed['attendance:' + date])
  }))
  const trainingDays = weekStrip.filter(day => day.trained).length
  const showNext = !activeWorkout && !waitingForPlan && !account.loading && !account.error && pickingDate!==today &&
    (trainedToday || parseDate(today).getDay()===3 || (hasPlan && saved.type==='recovery'))
  let nextDate = addDays(today,1)
  if(showNext) {
    while (true) {
      const nextPlan = account.values['training:'+nextDate]
      const available = !trainingEntryValid('training:'+nextDate,nextPlan) || nextPlan.type==='strength'
      if(parseDate(nextDate).getDay()!==3 && available && !attendanceEntryValid('attendance:'+nextDate,account.values['attendance:'+nextDate])) break
      nextDate=addDays(nextDate,1)
    }
  }
  return <div className="simple-day-home">
    <div className="home-decision">
    {activeWorkout ? <WorkoutReturn workout={activeWorkout} home onResume={()=>startTraining(activeWorkout.date,activeWorkout.index)}/>
      : account.loading ? <section className="card" role="status">Recuperando tu elección…</section>
      : waitingForPlan && reader ? <section className="card simple-day-intro">
        <p className="day-date">{dateLabel(reader.date)}</p>
        <h2>{reader.clock?.runningSince!=null?'Tu entrenamiento sigue en curso':reader.clock?'Entrenamiento en pausa':'Sesión pendiente'}</h2>
        <p>{reader.index>0 ? `Te quedaste en el ejercicio ${reader.index+1}. ` : ''}{account.complete?'La rutina de esa fecha ha cambiado.':'Al recuperar la conexión podrás volver a tu rutina.'}</p>
        <button className="secondary" onClick={()=>go('training',reader.date)}>Ver mi sesión</button>
        <button className="text-button" onClick={()=>go('nutrition')}>Abrir herramientas</button>
      </section>
      : trainedToday && pickingDate!==today ? <section className="card training-completed-home">
        <p className="day-date">{dateLabel(today)}</p>
        <div className="completed-headline"><span className="completed-icon"><Check aria-hidden="true"/></span>
          <div><small>Entrenamiento registrado</small><h2>{attendance.title}</h2></div>
        </div>
        <div className="completed-actions">
          <button className="primary" onClick={()=>go('training',today)}>Ver mi registro<ChevronRight size={16}/></button>
          {attendance.type==='strength' && <button className="text-button" onClick={onStrength}>Anotar marca de hip thrust</button>}
        </div>
      </section> : !hasPlan || pickingDate===today ? <>
        <DayChoice key={today} date={today} previousPlan={hasPlan?saved:undefined} onCancel={()=>{
          setPickingDate('')
          requestAnimationFrame(()=>changeActivity.current?.focus())
        }} onDirtyChange={onDirtyChange} onBegin={()=>setPickingDate(today)}
          onSaved={start=>{setPickingDate('');onDirtyChange?.(false);setStartChosen(start)}}/>
      </> : <section className="card home-prepared">
        <p className="day-date">{dateLabel(today)}</p>
        <h2>{saved.title}</h2>
        <p className="home-prepared-detail">{saved.type==='strength'?saved.exercises.length+' '+(saved.exercises.length===1?'ejercicio':'ejercicios'):saved.type==='cardio'?saved.cardio.minutes+' min · '+saved.cardio.activity:'Día de recuperación'}</p>
        <div className="home-prepared-actions">
          <button type="button" className="primary" onClick={()=>{
            if(saved.type==='strength'&&!saved.exercises.length)setPickingDate(today)
            else if(saved.type==='recovery')go('training',today)
            else startTraining(today,0)
          }}>{saved.type==='recovery'?<ChevronRight size={17} aria-hidden="true"/>:<Play size={17} aria-hidden="true"/>}{saved.type==='cardio'?'Empezar cardio':saved.type==='recovery'?'Ver descanso':saved.exercises.length?'Empezar entrenamiento':'Elegir ejercicios'}</button>
          <button type="button" className="home-change-activity" ref={changeActivity} onClick={()=>setPickingDate(today)}>Cambiar actividad<ChevronRight size={16} aria-hidden="true"/></button>
        </div>
      </section>}
      <div className="home-gym-shortcuts">
        <button type="button" className="home-gym-plates" onClick={onOpenPlates}>
          <span className="home-gym-art" aria-hidden="true"><BarbellDrawing shape="straight" miniature
            plates={[{weight:20,count:1,color:'#759bd2'},{weight:10,count:1,color:'#69a98e'}]}/></span>
          <strong>Calcular peso de la barra</strong><ChevronRight size={16} aria-hidden="true"/>
        </button>
        <button type="button" className="icon-button" aria-label="Ver todas las herramientas" title="Ver todas las herramientas"
          onClick={()=>go('nutrition')}><Wrench size={17} aria-hidden="true"/></button>
      </div>
    </div>
    <div className="home-notebook">
    {showNext && <button className="next-strength-link" onClick={()=>go('training',nextDate)}>
      <Dumbbell size={19} aria-hidden="true"/><span><small>Fuerza otro día</small><strong>
        {dateLabel(nextDate)}
      </strong></span><ChevronRight size={16} aria-hidden="true"/>
    </button>}
    <section className="card home-week-card">
      <button className="home-week-open" onClick={()=>go('progress')}><span>
        <strong>Mi progreso</strong><small>{account.loading?'Cargando…':account.error?'Consultar mis registros':`${trainingDays} ${trainingDays===1?'día entrenado':'días entrenados'} esta semana`}</small>
      </span><ChevronRight size={18}/></button>
      {!account.loading && !account.error && <><ol aria-label="Actividad de la semana" className="home-week-strip">
        {weekStrip.map(({date,trained},i)=><li key={date} className={trained?'trained':''}><button type="button" onClick={()=>go('training',date)} aria-current={date===today?'date':undefined}
          aria-label={dateLabel(date)+(date===today?', hoy':'')+(trained?', entrenado':date<=today?', sin registro':', próximo')}>
          <span aria-hidden="true">{['L','M','X','J','V','S','D'][i]}</span>
          <i aria-hidden="true">{parseDate(date).getDate()}{trained&&<Check size={10} strokeWidth={3}/>}</i>
        </button></li>)}
      </ol></>}
    </section>
    </div>
  </div>
}

export function MoreScreen({tab,setTab,settings,saveSettings,legacyAvailable,notify}:{tab:'calc'|'tips'|'settings';setTab:(tab:'calc'|'tips'|'settings')=>void;settings:AppSettings;saveSettings:Setter<AppSettings>;legacyAvailable:boolean;notify:Notify}){
  return <><div className="segmented settings-sections" role="group" aria-label="Apartados de ajustes">{([['settings','Mi cuenta'],['tips','Ayuda']] as const).map(([id,label])=><button key={id} className={tab===id?'active':''} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>{tab==='tips'?<>
    <section className="card simple-day-links"><WeekPlan from="Ayuda"/></section>
    <section className="card simple-day-links"><a href="#prueba-gimnasio"><span><strong>Practicar con un ejemplo</strong><small>Prueba una sesión sin cambiar tu plan ni tu progreso.</small></span><ChevronRight size={18} aria-hidden="true"/></a></section>
    <section className="card install-card"><Apple/><div><h2>Llévala a tu pantalla de inicio</h2><ol><li>Abre la web en Safari del iPhone.</li><li>Toca Compartir.</li><li>Elige «Añadir a pantalla de inicio».</li><li>Abre el plan e inicia sesión con tu cuenta.</li></ol></div></section>
  </>:<SettingsScreen settings={settings} saveSettings={saveSettings} legacyAvailable={legacyAvailable} notify={notify}/>}</>
}

function SettingsScreen({settings,saveSettings,legacyAvailable,notify}:{settings:AppSettings;saveSettings:Setter<AppSettings>;legacyAvailable:boolean;notify:Notify}){
  const account=useAccount(),storage=useStorage()
  const [candidate,setCandidate]=useState<Backup|null>(null),[busy,setBusy]=useState(false)
  const cloudLogs=Object.entries(account.confirmedValues??{}).filter(([key])=>key.startsWith('progress:')).map(([,value])=>value as ProgressLog)
  const hasWorkouts=attendanceFromValues(account.confirmedValues??{}).length>0
  const copyingUnavailable=busy||account.loading||account.saving||!account.complete
  const downloadBackup=(data:Backup)=>download(backupJson(data),`plan-la-copia-${isoDate()}.json`)
  const exportCloud=async(format:'json'|'progress'|'training')=>{
    if(copyingUnavailable)return
    setBusy(true)
    try{
      const backup=await account.getBackup()
      if(format==='json')downloadBackup(backup)
      else if(format==='progress')download(progressCsv(backup.progressLogs),`medidas-y-marcas-${isoDate()}.csv`,'text/csv')
      else download(attendanceCsv(backup.localState??{}),`entrenos-y-series-${isoDate()}.csv`,'text/csv')
    }catch{notify('No se pudo obtener una copia completa. Actualiza tus datos y vuelve a intentarlo.')}
    finally{setBusy(false)}
  }
  const readFile=async(file?:File)=>{if(!file)return;try{const data=JSON.parse(await file.text());if(!validateBackup(data))throw new Error();setCandidate(data)}catch{notify('El archivo no es una copia válida. No se ha cambiado ningún dato.')}}
  const restore=async()=>{if(!candidate||copyingUnavailable)return;setBusy(true);try{await account.restore(candidate,downloadBackup);setCandidate(null);notify('Copia restaurada en tu cuenta.')}catch{notify('No se pudo confirmar la restauración. Actualiza tus datos antes de reintentar.')}finally{setBusy(false)}}
  const accountStatus=account.loading?'Cargando…':account.error?'Revisar conexión':account.saving?'Guardando…':account.complete?'Sincronizada':'Pendiente de cargar'
  return <>
    <section className="card settings-appearance"><h2>Apariencia</h2>
      <ThemeOptions theme={currentTheme(settings)} onChange={theme=>saveSettings(value=>({...value,theme,darkMode:theme==='dark'}))}/>
      <PreferenceSwitch label="Ocultar peso y medidas" checked={settings.hideSensitive}
        onChange={hideSensitive=>saveSettings(value=>({...value,hideSensitive}))}/>
      <WorkoutScreenOption/>
    </section>
    <section className="settings-group" aria-label="Cuenta y datos">
      <details className="settings-section"><summary><span>Cuenta</span><small>{accountStatus}</small><ChevronRight size={15} aria-hidden="true"/></summary>
        <AccountPanel/>
      </details>
      {account.session&&<details className="settings-section"><summary><span>Copias y exportación</span><ChevronRight size={15} aria-hidden="true"/></summary><div className="settings-section-inner">
        {!account.complete&&<p role="status">Para exportar o restaurar, primero carga la cuenta completa desde «Actualizar datos».</p>}
        <div className="button-stack">
          <button className="primary" disabled={copyingUnavailable} onClick={()=>void exportCloud('json')}>Exportar copia de mi cuenta</button>
          <button className="secondary" disabled={copyingUnavailable||!cloudLogs.length} onClick={()=>void exportCloud('progress')}>Exportar medidas y marcas (CSV)</button>
          <button className="secondary" disabled={copyingUnavailable||!hasWorkouts} onClick={()=>void exportCloud('training')}>Exportar entrenos y series (CSV)</button>
          <label className="file-label">Importar copia JSON<input type="file" accept="application/json" onChange={e=>{void readFile(e.target.files?.[0]);e.target.value=''}}/></label>
        </div>
        {candidate&&<div className="import-review"><h3>Revisar antes de restaurar</h3>
          <p>{candidate.progressLogs.length} registros de progreso, {Object.keys(candidate.localState??{}).filter(key=>key.startsWith('training:')).length} entrenamientos planificados y {Object.keys(candidate.localState??{}).filter(key=>key.startsWith('attendance:')).length} días entrenados. Se sustituirán los datos de esta cuenta y se descargará primero una copia de la versión actual.</p>
          <p className="small-note">Las fotos y los registros de entreno de versiones anteriores no se subirán a la nube.</p>
          <div className="button-row"><button className="primary" disabled={copyingUnavailable} onClick={restore}>Restaurar y sustituir mis datos</button><button className="secondary" onClick={()=>setCandidate(null)}>Cancelar</button></div>
        </div>}
      </div></details>}
      <button type="button" className="settings-police-shortcut" onClick={()=>{location.hash='#police'}}>Panel de Policía Nacional<ChevronRight size={17} aria-hidden="true"/></button>
    </section>
    {legacyAvailable&&<section className="card"><h2>Datos de la versión anterior</h2><p>Se han conservado en este dispositivo; no se suben automáticamente a ninguna cuenta.</p><button className="secondary full" onClick={async()=>{try{await storage.flush();download(backupJson(await loadBackup()),'plan-la-copia-anterior.json')}catch{notify('No se pudo exportar la copia anterior.')}}}>Descargar copia anterior</button></section>}
    <section className="card"><details><summary>Compatibilidad con Hevy</summary><p>La guía usa únicamente nombres, IDs e imágenes del catálogo estándar de ejercicios. No contiene historial de ninguna cuenta ni sincroniza entrenamientos.</p><button className="secondary full" onClick={()=>download(JSON.stringify(hevyExport(),null,2),'plan-la-hevy-manual.json')}>Exportar rutina para uso manual</button></details><p className="privacy-note">La guía y el material descargado se pueden consultar sin conexión. Tu progreso y tus calculadoras se sincronizan con tu cuenta privada cuando hay internet.</p></section><LoveNote/>
  </>
}

function focusWorkoutSummary(date:string) {
  requestAnimationFrame(()=>{
    const summary=document.getElementById('workout-summary-'+date)
    summary?.focus({preventScroll:true})
    summary?.scrollIntoView({block:'start'})
  })
}

export function TrainingScreen({date,setDate,notify,reader,bookmark,setReader,finish,pause,resume:resumeClock,updateSet,completeSet,discard,rememberPlan,rememberSubmission,initialPreview,onDirtyChange,onExerciseHistory}:{
  date:string;setDate:(date:string)=>void;notify:Notify;reader:GuidePosition|null;bookmark:GuidePosition|null
  setReader:(position:GuidePosition|null,expectedStartedAt?:number|null)=>void;finish:(date:string,startedAt?:number|null,receipt?:unknown)=>void
  pause?:(date:string)=>void;resume?:(date:string)=>void;discard?:(date:string,startedAt?:number|null)=>void
  updateSet?:(date:string,startedAt:number,exerciseId:string,entry:SetEntry)=>boolean
  completeSet?:(date:string,startedAt:number,exerciseId:string,number:number,complete:boolean,restSeconds:number)=>boolean
  rememberPlan?:(date:string,startedAt:number|null,plan:TrainingPlan)=>boolean
  rememberSubmission?:(date:string,startedAt:number|null,receipt:Attendance,expectedSets?:SetLog)=>boolean
  initialPreview?:GuidePosition|null;onDirtyChange:(dirty:boolean)=>void;onExerciseHistory?:(exercise:Exercise)=>void
}){
  const account=useAccount(),[editing,setEditing]=useState(false),[removing,setRemoving]=useState(false),[deletedPlan,setDeletedPlan]=useState<TrainingPlan|null>(null)
  useEffect(()=>setDeletedPlan(null),[date,account.session?.user.id])
  const [recentRegistration,setRecentRegistration]=useState<string|null>(null)
  const [repeatReview,setRepeatReview]=useState<{owner:string;sourceDate:string;plan:TrainingPlan;selection?:RepeatSelection}|null>(null)
  useEffect(()=>setRepeatReview(null),[date,account.session?.user.id])
  const [liveEdit,setLiveEdit]=useState<{owner:string;date:string;startedAt:number|null;initial:TrainingPlan;exerciseId?:string;replace?:boolean}|null>(null)
  const previouslyActiveDate=useRef<string>()
  const [preview,setPreview]=useState<GuidePosition|null>(null)
  const previewRow=useRef<number|null>(null)
  const [summaryReview,setSummaryReview]=useState<SessionReview>(null)
  useEffect(()=>setSummaryReview(null),[date,bookmark?.clock?.startedAt,!!bookmark])
  const [pickingDate,setPickingDate]=useState('')
  const choiceTrigger=useRef<HTMLButtonElement>(null)
  const choiceDirty=useRef(false)
  const trackChoice=useCallback((dirty:boolean)=>{
    choiceDirty.current=dirty
    onDirtyChange(dirty)
  },[onDirtyChange])
  const key='training:'+date
  const mine=!!account.session&&bookmark?.date===date
  const confirmedPlan=account.confirmedValues?.[key]
  const offlinePlan=mine&&!account.complete&&!trainingEntryValid(key,account.values[key])?bookmark.plan:undefined
  const saved=account.values[key]??offlinePlan,hasPlan=trainingEntryValid(key,saved)
  const receipt=account.confirmedValues?.['attendance:'+date]
  const repeatSource=useMemo(()=>account.complete&&attendanceEntryValid('attendance:'+date,receipt)
    ?routineFromAttendance(receipt,confirmedPlan):undefined,[account.complete,date,receipt,confirmedPlan])
  const ownReceipt=mine&&canCloseConfirmed(bookmark,receipt)
  const conflicting=mine&&attendanceEntryValid('attendance:'+date,receipt)&&!ownReceipt
  useEffect(()=>{
    if(mine&&trainingEntryValid(key,confirmedPlan)&&!bookmark.submission&&!conflicting&&!ownReceipt)rememberPlan?.(date,bookmark.clock?.startedAt??null,confirmedPlan)
  },[mine,date,key,bookmark?.clock?.startedAt,bookmark?.submission,confirmedPlan,conflicting,ownReceipt,rememberPlan])
  useEffect(()=>{
    if(conflicting&&bookmark?.clock?.runningSince!=null)pause?.(date)
  },[conflicting,bookmark?.clock?.runningSince,pause,date])
  const selected=useMemo(()=>workoutForDate(date,hasPlan?saved:undefined),[date,hasPlan,saved])
  const recorded = attendanceEntryValid('attendance:'+date,account.values['attendance:'+date])
  const confirmed = attendanceEntryValid('attendance:'+date,account.confirmedValues?.['attendance:'+date])
  const active = bookmark?.date===date && hasPlan && saved.type!=='recovery' && !confirmed
  const startedAt=active?bookmark.clock?.startedAt:undefined
  const consult = (!active && (date!==isoDate() || recorded)) || selected.type==='recovery'
  useEffect(()=>{
    if(initialPreview?.date===date && consult)setPreview(initialPreview)
  },[initialPreview,date,consult])
  useEffect(()=>{
    if(ownReceipt && bookmark?.date===date){
      finish(date,bookmark.clock?.startedAt??null,receipt)
      if(previouslyActiveDate.current===date){
        setRecentRegistration(date)
        focusWorkoutSummary(date)
      }
    }
    previouslyActiveDate.current=active?date:undefined
  },[ownReceipt,date,bookmark,finish,active,receipt])
  const openGuide=(index=0)=>consult?setPreview({date,index}):setReader({date,index,exerciseId:selected.exercises[index]?.id})
  const liveEditorOpen=!!liveEdit && liveEdit.date===date && liveEdit.owner===account.session?.user.id &&
    liveEdit.startedAt===(startedAt??null) && active && !recorded && saved.type==='strength'
  useEffect(()=>{
    if(liveEdit&&!liveEditorOpen)setLiveEdit(null)
  },[liveEdit,liveEditorOpen])
  useEffect(()=>{document.getElementById('fitness-scroll')?.scrollTo(0,0)},[editing,liveEditorOpen,repeatReview,reader?.date,reader?.index,preview?.date,preview?.index])
  function closeGuide(destination:'summary'|'registration') {
    const fromRow=preview?.date===date?previewRow.current:null
    previewRow.current=null
    if(preview?.date===date)setPreview(null)
    else setReader(null)
    requestAnimationFrame(()=>{
      const selector=destination==='summary'?(consult?'.recorded-plan-options button, .saved-day-actions > .primary':'.live-session-return, .training-overview, .attendance-control--done'):'.attendance-control'
      const target=(fromRow===null?null:document.querySelectorAll<HTMLButtonElement>('.routine-preview-open')[fromRow])??document.querySelector<HTMLElement>(selector)
      target?.focus({preventScroll:true})
      target?.scrollIntoView({block:'center'})
    })
  }
  if(conflicting&&bookmark&&attendanceEntryValid('attendance:'+date,receipt))return <SessionRecovery key={date+':'+(bookmark.clock?.startedAt??'legacy')} bookmark={bookmark} receipt={receipt}
    discard={()=>(discard??finish)(date,bookmark.clock?.startedAt??null)}/>
  if(mine&&bookmark.submission&&!ownReceipt)return <PendingSessionSummary key={account.session!.user.id+date+bookmark.submission.completedAt} receipt={bookmark.submission} onContinue={()=>{
    setReader({date,index:bookmark.index,exerciseId:bookmark.exerciseId},bookmark.clock?.startedAt??null);resumeClock?.(date);setSummaryReview(null)
  }}/>
  if(account.session&&account.loading&&!offlinePlan)return <><TrainingCalendar key="calendar" date={date} onChange={setDate}/><section className="card" role="status"><p>Recuperando tu entrenamiento…</p></section></>
  if(repeatReview?.sourceDate===date&&repeatReview.owner===account.session?.user.id){
    const selection=repeatReview.selection
    const cancel=()=>{
      setRepeatReview(null)
      requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.repeat-routine-open')?.focus())
    }
    if(!selection)return <RepeatRoutinePicker source={{plan:repeatReview.plan,review:'same',omitted:0}} values={account.values} pendingDate={bookmark?.date}
      onCancel={cancel} onReview={next=>setRepeatReview({...repeatReview,selection:next})}/>
    return <TrainingPlanner
      key={'repeat:'+selection.date} date={selection.date} initial={repeatReview.plan}
      newRoutine={{previous:selection.previous,allowStart:false,fromRecent:true,fromRecord:{pendingDate:bookmark?.date,
        onReconsider:plan=>setRepeatReview({...repeatReview,plan,selection:undefined})}}}
      onDirtyChange={onDirtyChange} onCancel={cancel} onSaved={()=>{
        setRepeatReview(null);setDate(selection.date)
        notify('Rutina programada para el '+shortDate(selection.date)+'.')
        requestAnimationFrame(()=>document.getElementById('fitness-scroll')?.scrollTo(0,0))
      }}/>
  }
  if(liveEdit && liveEditorOpen)return <AccountGate><TrainingPlanner
    key={liveEdit.owner+date+liveEdit.startedAt} date={date} initial={liveEdit.initial}
    onDirtyChange={onDirtyChange} onCancel={()=>{
      setLiveEdit(null)
      requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.live-edit-exercises')?.focus({preventScroll:true}))
    }}
    liveSession={{exerciseId:liveEdit.exerciseId,replace:liveEdit.replace,setLog:bookmark?.setLog,paused:bookmark?.clock?.runningSince===null,onSaved:(plan,exerciseId)=>{
      const index=currentExerciseIndex({index:bookmark?.index??0,exerciseId},plan.exercises)
      setReader({date,index,exerciseId:plan.exercises[index]?.exerciseId},liveEdit.startedAt)
      setLiveEdit(null)
      notify('Ejercicios actualizados para esta sesión.')
    }}}/></AccountGate>
  if(editing&&hasPlan)return <>{!account.session&&<button className="text-button" onClick={()=>setEditing(false)}>Volver al resumen</button>}<AccountGate><TrainingPlanner key={`${account.session?.user.id}:${date}`} date={date} initial={saved} allowOpen={!bookmark||bookmark.date===date||date!==isoDate()} onDirtyChange={onDirtyChange} onCancel={()=>setEditing(false)} onSaved={start=>{setEditing(false);if(start)openGuide();notify('Entrenamiento guardado en tu cuenta.')}}/></AccountGate></>
  const resume = bookmark?.date===date && hasPlan?currentExerciseIndex(bookmark,saved.exercises):0
  function confirmedRegistration() {
    setRecentRegistration(date)
    focusWorkoutSummary(date)
  }
  const calendar=<TrainingCalendar key="calendar" date={date} onChange={(value,openSummary)=>{
      if(value===date&&!openSummary)return
      if(choiceDirty.current&&!confirm('¿Cambiar de fecha y descartar esta elección?'))return
      setPickingDate('');setPreview(null);previewRow.current=null;onDirtyChange(false);setDate(value)
      if(openSummary)focusWorkoutSummary(value)
    }}/>
  const management=<section className="card plan-management"><p className="small-note">La planificación y los días entrenados se guardan por separado.</p>{hasPlan&&<button className="text-button" disabled={removing||account.saving||!navigator.onLine} onClick={async()=>{if(!confirm('¿Borrar la planificación de este día? Su marca de entrenado y tus medidas se conservarán.'))return;setRemoving(true);const previous=saved;try{await account.remove(`training:${date}`);setDeletedPlan(previous);notify('Planificación eliminada. Puedes deshacerlo.')}catch{notify('No se pudo borrar. Comprueba la conexión y reintenta.')}finally{setRemoving(false)}}}>Borrar planificación del día</button>}{deletedPlan&&<div className="undo-strip"><span>Planificación eliminada</span><button className="secondary" disabled={removing||account.saving||hasPlan||!navigator.onLine} onClick={async()=>{setRemoving(true);try{account.set(`training:${date}`,deletedPlan);await account.flush();setDeletedPlan(null);notify('Planificación recuperada.')}catch{notify('No se pudo recuperar. Reintenta con conexión.')}finally{setRemoving(false)}}}>Deshacer</button></div>}</section>
  const attendanceControl=<div key={'record:'+date} className="simple-day-register">
    <AttendanceControl key={date} date={date} day={selected} cardioActivity={hasPlan?saved.cardio.activity:undefined} notify={notify} existingOnly={!hasPlan || pickingDate===date} secondaryPrompt onRegistered={confirmedRegistration} recent={recentRegistration===date}
      repeat={repeatSource&&account.session&&pickingDate!==date?<RepeatRoutinePicker source={repeatSource} values={account.values} pendingDate={bookmark?.date}
        onReview={selection=>setRepeatReview({selection,owner:account.session!.user.id,sourceDate:date,plan:repeatSource.plan})}/>:undefined}/>
  </div>
  const viewingPreview=preview?.date===date
  const guide=viewingPreview?preview:!consult?reader:null
  const pendingPlan=active && !offlinePlan && (account.saving || !!account.error) && !samePlan(confirmedPlan,saved)
  const planNotice=offlinePlan?<p className="small-note" role="status">Rutina disponible en este dispositivo. Puedes anotar tus series y guardar el entrenamiento al volver a conectarte.</p>
    :pendingPlan?<div className="warning" role="status">{account.saving?'Guardando los cambios del plan…':'Cambios del plan pendientes de confirmar.'}
      {!account.saving&&<button className="text-button" type="button" onClick={()=>account.flush().catch(()=>notify('Tu plan sigue pendiente de guardar.'))}>Reintentar guardado del plan</button>}
    </div>:null
  const sessionActions={
    submission:mine?bookmark.submission:undefined,
    prepareSubmission:mine&&rememberSubmission?(next:Attendance)=>rememberSubmission(date,bookmark.clock?.startedAt??null,next,bookmark.setLog):undefined,
    clock:bookmark?.clock, pause:()=>pause?.(date), resume:()=>resumeClock?.(date),
    setLog:active?bookmark.setLog:undefined,
    pendingSave:recorded&&!confirmed,
    discard:()=>{
      (discard??finish)(date,bookmark?.clock?.startedAt??null)
      setSummaryReview(null)
      notify('Sesión cancelada.')
      requestAnimationFrame(()=>document.querySelector<HTMLElement>('.training-overview, .training-calendar button[aria-pressed=true]')?.focus())
    }
  }
  if(hasPlan && !editing && pickingDate!==date && guide?.date===date)return <SessionView key={date+':'+(viewingPreview?'consulta':bookmark?.clock?.startedAt??'anterior')} day={selected} date={date} index={currentExerciseIndex(guide,saved.exercises)}
    cardio={saved.cardio} notes={saved.notes} preview={viewingPreview} onStep={index=>viewingPreview?setPreview({date,index}):openGuide(index)}
    onEditExercises={active && !offlinePlan && account.complete && !recorded && !viewingPreview && saved.type==='strength' && account.session?(replace=false)=>setLiveEdit({
      owner:account.session!.user.id,date,startedAt:startedAt??null,initial:saved,replace,exerciseId:saved.exercises[currentExerciseIndex(guide,saved.exercises)]?.exerciseId
    }):undefined}
    planNotice={planNotice}
    onExerciseHistory={onExerciseHistory}
    completedSets={active?bookmark.completedSets:undefined}
    onSet={startedAt!==undefined&&updateSet?(id,entry)=>updateSet(date,startedAt,id,entry):undefined}
    onCompleteSet={startedAt!==undefined&&completeSet?(id,number,complete,restSeconds)=>completeSet(date,startedAt,id,number,complete,restSeconds):undefined}
    {...sessionActions}
    onExit={()=>closeGuide('summary')} notify={notify} onRegistered={confirmedRegistration}/>
  if(bookmark?.date===date&&!recorded&&(!hasPlan||saved.type==='recovery'))return <>
    <ActiveSessionControls day={selected} date={date} notify={notify} onRegistered={confirmedRegistration} {...sessionActions}
      review={summaryReview} setReview={setSummaryReview}
      unavailable={account.complete?'La rutina original ya no está disponible para esta fecha.':'Conéctate para recuperar los ejercicios de esta sesión.'}/>
    {calendar}
  </>
  if(recorded && !active && pickingDate!==date)return <>
    {attendanceControl}
    {calendar}
    <section className="card recorded-plan-options">
      <h2>Plan de este día</h2>
      {hasPlan && <button className="secondary full" onClick={()=>openGuide()}>Ver la guía de {selected.title}</button>}
      {hasPlan && selected.type==='strength' && <RoutineGifDownload key={date} exercises={selected.exercises}/>}
      <button ref={choiceTrigger} className="text-button" onClick={()=>setPickingDate(date)}>{hasPlan?'Cambiar mi elección':'Añadir un plan a este día'}</button>
      {hasPlan && <button className="text-button" onClick={()=>setEditing(true)}>Editar detalles</button>}
    </section>
    {(hasPlan||deletedPlan)&&management}
  </>
  if(!hasPlan || pickingDate===date)return <>
    {pickingDate!==date&&calendar}
    {attendanceControl}
    <DayChoice key={'choice:'+date} date={date} previousPlan={hasPlan?saved:undefined} returnToRecord={recorded} pendingDate={bookmark?.date} onOpenPending={()=>{if(bookmark){if(choiceDirty.current&&!confirm('¿Descartar esta elección y volver a tu sesión pendiente?'))return;setPickingDate('');setDate(bookmark.date)}}} onCancel={()=>{
      setPickingDate('')
      requestAnimationFrame(()=>choiceTrigger.current?.focus())
    }} onDirtyChange={trackChoice} onBegin={()=>setPickingDate(date)}
      onSaved={start=>{setPickingDate('');onDirtyChange(false);if(start)setReader({date,index:0});notify('Elección guardada en tu cuenta.')}}/>
    {pickingDate===date&&calendar}
    {deletedPlan&&management}
  </>
  return <>
    {planNotice}
    {active&&<ActiveSessionControls day={selected} date={date} cardioActivity={saved.cardio.activity} notify={notify} onRegistered={confirmedRegistration} {...sessionActions}
      review={summaryReview} setReview={setSummaryReview} continueWorkout={()=>openGuide(resume)}/>}
    {calendar}
    {!active&&<SavedDayChoice date={date} plan={saved} changeRef={choiceTrigger} pendingDate={bookmark?.date} onOpenPending={()=>{if(bookmark)setDate(bookmark.date)}} onChoose={()=>setPickingDate(date)}
      onStart={()=>openGuide()} onDetails={()=>setEditing(true)}/>}
    {!active&&attendanceControl}
    {selected.type==='strength' ? <section className="card routine-preview">
      <h2>Ejercicios del día</h2>
      <RoutineGifDownload key={date} exercises={selected.exercises}/>
      {selected.exercises.length===0&&<p className="empty">Edita el plan de este día para añadir un ejercicio.</p>}
      {selected.exercises.map((exercise,index)=><div key={exercise.id} className="routine-preview-row">
        <ExercisePhoto exercise={exercise}/>
        <button className="routine-preview-open" onClick={()=>{if(active)openGuide(index);else{previewRow.current=index;setPreview({date,index})}}}><span><strong>{exercise.name}</strong><small>{exercise.sets} series · {exercise.reps.join('–')} {exerciseUnit(exercise)}</small></span><ChevronRight size={18}/></button>
      </div>)}
      <details><summary>Antes de empezar</summary><p>Dedica unos minutos a moverte y realiza series de aproximación antes de las cargas de trabajo.</p><p className="small-note">RIR indica cuántas repeticiones más crees que podrías hacer con buena técnica.</p></details>
    </section> : null}
    {!active&&management}
    <section className="card simple-day-links"><WeekPlan from="Entrenos"/></section>
    <p className="source-note">Fichas e imágenes del catálogo estándar de <a href="https://www.hevyapp.com/" target="_blank" rel="noreferrer">Hevy</a>, consultado para esta guía. No hay sincronización con cuentas.</p>
  </>
}

function NonStrengthGuide({day,cardio}:{day:WorkoutDay;cardio?:{activity:string;minutes:number}}){
  return day.type==='cardio'?<section className="card cardio-guide"><span className="illustrated-symbol">🚶‍♀️</span><h2>Muévete a un ritmo cómodo</h2><p>{cardio?`Tu selección: ${cardio.minutes} minutos de ${cardioLabel(cardio.activity).toLocaleLowerCase('es')}, ajustados a tus sensaciones.`:'Referencia de la sesión: 25–45 minutos de caminata, bicicleta o elíptica, adaptados a tu recuperación.'}</p><ul><li>Empieza suave y aumenta gradualmente.</li><li>Un ritmo moderado permite hablar sin quedarte sin aire.</li><li>Termina bajando el ritmo.</li></ul><div className="goal-callout"><strong>Objetivo de hoy</strong><p>Actividad cardiovascular y recuperación.{day.day===3?' El miércoles es exclusivamente de cardio':''}</p></div></section>:<section className="card cardio-guide"><span className="illustrated-symbol">🌿</span><h2>Recuperar también es avanzar</h2><p>Descansar, caminar si te apetece o hacer movilidad suave. Sin fuerza programada ni un objetivo rígido de pasos.</p></section>
}

function SessionView({day,date,index,cardio,notes,preview,clock,pause,resume,discard,pendingSave,setLog,completedSets,onSet,onCompleteSet,onStep,onExit,onEditExercises,onExerciseHistory,planNotice,submission,prepareSubmission,notify,onRegistered}:{
  day:WorkoutDay;date:string;index:number;cardio?:{activity:string;minutes:number};notes:string;preview:boolean
  clock?:SessionClock;pause:()=>void;resume:()=>void;discard:()=>void;pendingSave:boolean
  planNotice:ReactNode;submission?:Attendance;prepareSubmission?:(receipt:Attendance)=>boolean
  setLog?:SetLog;onSet?:(exerciseId:string,entry:SetEntry)=>boolean
  completedSets?:GuidePosition['completedSets'];onCompleteSet?:(exerciseId:string,number:number,complete:boolean,restSeconds:number)=>boolean
  onStep:(index:number)=>void;onExit:()=>void;onEditExercises?:(replace?:boolean)=>void;onExerciseHistory?:(exercise:Exercise)=>void;notify:Notify;onRegistered:()=>void
}) {
  const count=day.exercises.length
  const step=Math.max(0,Math.min(index,count-1))
  const exercise=day.exercises[step]
  const {confirmedValues}=useAccount()
  const loggingSets=!preview && !!onSet && day.type==='strength'
  const previous=useMemo(()=>loggingSets && exercise && confirmedValues
    ? previousExerciseSets(confirmedValues,date,exercise) : undefined,[loggingSets,confirmedValues,date,exercise])
  const page=useRef<HTMLElement>(null)
  const [indexOpen,setIndexOpen]=useState(false)
  const [review,setReview]=useState<SessionReview>(null)
  const indexButton=useRef<HTMLButtonElement>(null)
  const lastTap=useRef<{direction:1|-1; time:number}|null>(null)
  const next=step<count-1?day.exercises[step+1]:undefined
  function move(direction:1|-1,event:React.MouseEvent<HTMLButtonElement>) {
    const previous=lastTap.current
    // WebKit can report two single clicks for one double tap.
    if(event.detail>0 && previous?.direction===direction && (event.detail>1 || event.timeStamp-previous.time<350))return
    lastTap.current=event.detail>0 ? {direction,time:event.timeStamp} : null
    onStep(step+direction)
  }
  function focusExercise() {
    const target=page.current?.querySelector<HTMLElement>('[data-exercise-title]') ?? page.current
    target?.focus({preventScroll:true})
  }
  useEffect(()=>{
    setIndexOpen(false)
    focusExercise()
  },[date,step])
  return <section className="training-session" ref={page} tabIndex={-1} aria-label={day.title}>
    {planNotice}
    {!preview&&<ActiveSessionControls day={day} date={date} cardioActivity={cardio?.activity} setLog={setLog} clock={clock} pause={pause} resume={resume}
      submission={submission} prepareSubmission={prepareSubmission} minimize={onExit} discard={discard} notify={notify} onRegistered={onRegistered} pendingSave={pendingSave}
      review={review} setReview={setReview}/>}
    {preview&&<div className="training-session-preview"><button type="button" className="text-button training-session-return" onClick={onExit}><ArrowLeft size={16} aria-hidden="true"/>Volver a la rutina</button><p className="small-note">{shortDate(date)}</p></div>}
    {exercise&&<nav aria-label="Recorrer la guía" onKeyDown={event=>{
      if(indexOpen && event.key==='Escape'){
        setIndexOpen(false)
        indexButton.current?.focus()
      }
    }}>
      <div className="training-session-nav">
        {count>1&&<button type="button" className="session-step-button" disabled={step===0} aria-label="Ejercicio anterior" title="Ejercicio anterior" onClick={event=>move(-1,event)}>
          <ChevronLeft size={20} aria-hidden="true"/>
        </button>}
        {count>1?<button className="session-index-toggle" ref={indexButton} aria-expanded={indexOpen} aria-controls="session-exercise-index"
          aria-label={`${indexOpen?'Ocultar':'Ver'} ejercicios. Ejercicio ${step+1} de ${count}`} onClick={event=>{
            event.currentTarget.focus({preventScroll:true})
            setIndexOpen(!indexOpen)
          }}>
          <span className="session-index-label">Ejercicio</span><b>{step+1}/{count}</b><ChevronDown size={16} aria-hidden="true"/>
        </button>:<span>Ejercicio 1 de 1</span>}
        {count>1&&<button type="button" className="session-step-button training-session-next" disabled={!next}
          aria-label={next?'Siguiente ejercicio '+next.name:'Siguiente ejercicio'} onClick={event=>move(1,event)}>
          <span>Siguiente</span><ChevronRight size={18} aria-hidden="true"/>
        </button>}
        {onEditExercises&&<button type="button" className="live-edit-exercises" aria-label="Editar ejercicios" onClick={()=>onEditExercises()}>
          <ListOrdered size={16} aria-hidden="true"/><span>Editar</span>
        </button>}
      </div>
      {count>1&&<ol id="session-exercise-index" className="session-exercise-index" aria-label="Ejercicios de esta sesión" hidden={!indexOpen}>
        {day.exercises.map((item,position)=><li key={item.id}><button type="button" aria-current={position===step?'step':undefined}
          onClick={()=>{lastTap.current=null;setIndexOpen(false);if(position===step)focusExercise();else onStep(position)}}>
          <span>{position+1}</span><strong>{item.name}</strong>{position===step&&<small>Actual</small>}
        </button></li>)}
      </ol>}
    </nav>}
    {exercise?<div className="card training-session-card">
      {count>1&&<div className="session-position-track" aria-hidden="true"><i style={{transform:`scaleX(${(step+1)/count})`}}/></div>}
      <ExerciseHeading key={'heading:'+exercise.id} exercise={exercise} showRest={preview}/>
      <div className="session-tool-row">
        <ExerciseWeightButton exerciseName={exercise.name} hevyId={exercise.hevyId} compact/>
        {!preview&&exercise.rest[1]>0&&<RestTimer key={exercise.id} seconds={exercise.rest[1]} workout={workoutClockKey({date,clock})} compact/>}
      </div>
      {!preview&&day.type==='strength'&&onSet&&
        <ExerciseSetLog key={'sets:'+exercise.id} exercise={exercise} previous={previous} sets={setLog?.[exercise.id]??[]} disabled={pendingSave}
          completed={completedSets?.[exercise.id]}
          onComplete={onCompleteSet?(number,complete)=>onCompleteSet(exercise.id,number,complete,exercise.rest[1]):undefined}
          onChange={entry=>onSet(exercise.id,entry)} onHistory={onExerciseHistory?()=>onExerciseHistory(exercise):undefined}/>}
      {!next&&!preview&&<button type="button" className="primary full session-finish" aria-haspopup="dialog" onClick={e=>{e.currentTarget.focus({preventScroll:true});setReview('finish')}}>Finalizar entrenamiento</button>}
      {onEditExercises&&<button type="button" className="text-button session-change-exercise" onClick={()=>onEditExercises(true)}>Cambiar este ejercicio</button>}
      <ExerciseTechnique key={exercise.id} exercise={exercise} initiallyOpen={preview}/>
      <details className="session-details" key={'equipment:'+exercise.id}>
        <summary>Ajustes del ejercicio</summary>
        <MachineSettings exerciseId={exercise.hevyId}/>
      </details>
      {notes.trim()&&<details className="session-details"><summary>Notas de la sesión</summary><p className="session-note-text">{notes}</p></details>}
      <details className="session-details">
        <summary>GIF de la rutina sin conexión</summary>
        <RoutineGifDownload key={'gifs:'+date} exercises={day.exercises}/>
      </details>
      {preview&&!next&&<button type="button" className="secondary full session-finish" onClick={onExit}>Cerrar consulta</button>}
    </div>:<>
      <NonStrengthGuide day={day} cardio={cardio}/>
      {notes.trim()&&<details className="session-details"><summary>Notas de la sesión</summary><p className="session-note-text">{notes}</p></details>}
      {preview&&<button className="secondary full" onClick={onExit}>Cerrar consulta</button>}
    </>}
  </section>
}

function ExerciseHeading({exercise,showRest}:{exercise:Exercise;showRest:boolean}) {
  const amount=exercise.reps[0]===exercise.reps[1]?String(exercise.reps[0]):exercise.reps.join('–')
  const [minRest,maxRest]=exercise.rest
  const rest=minRest===maxRest?maxRest:String(minRest)+'–'+maxRest
  return <div className="guided-top">
    <div className="guided-photo"><ExercisePhoto exercise={exercise}/></div>
    <div>
      <h2 data-exercise-title tabIndex={-1}>{exercise.name}</h2>
      <p className="training-session-dose"><strong>{exercise.sets} × {amount} {exerciseUnit(exercise)}{exercise.perSide?' por lado':''}</strong><span>{exercise.muscle}</span>
        {showRest&&maxRest>0&&<span>{rest} s de descanso</span>}</p>
    </div>
  </div>
}

function ExerciseTechnique({exercise,initiallyOpen}:{exercise:Exercise;initiallyOpen:boolean}) {
  const [open,setOpen]=useState(initiallyOpen)
  return <details className="session-details" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Técnica y demostración</summary>
    {open&&<>
      <ExerciseMovement exercise={exercise}/>
      <p>{techniqueFor(exercise).text}</p>
      {exercise.avoid&&<p className="warning">{exercise.avoid}</p>}
    </>}
  </details>
}

type FoodCategory='breakfast'|'lunch'|'dinner'|'snack'
const foodIdeas:Record<FoodCategory,{title:string;description:string;tile:number;swap:string;tip:string}[]>={
  breakfast:[
    {title:'Yogur, fruta y frutos secos',description:'Yogur natural o skyr, fruta de temporada y nueces; añade avena si te apetece.',tile:0,swap:'Yogur sin lactosa o alternativa de soja enriquecida.',tip:'Una opción rápida que puedes dejar preparada.'},
    {title:'Tostada de tomate y queso',description:'Pan integral con tomate, queso fresco y un poco de aceite de oliva.',tile:1,swap:'Huevo o hummus en lugar del queso.',tip:'Acompaña con una pieza de fruta si tienes apetito.'},
    {title:'Avena con plátano',description:'Copos de avena con leche, plátano y una pequeña cantidad de crema de cacahuete.',tile:2,swap:'Leche sin lactosa o bebida de soja; otra fruta en lugar del plátano.',tip:'Caliente o preparada la noche anterior, según te resulte cómodo.'},
    {title:'Huevos y tostada',description:'Huevos revueltos con pan integral y fruta.',tile:3,swap:'Tofu revuelto como variante vegetal.',tip:'Una opción salada para variar los desayunos.'},
  ],
  lunch:[
    {title:'Arroz, pollo y verduras',description:'Combina arroz con pollo y verduras variadas; aliña con aceite de oliva.',tile:4,swap:'Pavo, tofu o legumbres; también puedes cambiar arroz por pasta o patata.',tip:'Cocinar varias raciones facilita organizar la semana.'},
    {title:'Lentejas con verduras',description:'Lentejas con tomate, zanahoria y hojas verdes, en ensalada o guiso.',tile:5,swap:'Garbanzos o alubias en lugar de lentejas.',tip:'Las legumbres cocidas de bote también sirven; escúrrelas y acláralas.'},
  ],
  dinner:[
    {title:'Salmón, patata y verdura',description:'Pescado al horno con patata y verduras que te gusten.',tile:6,swap:'Merluza, huevos o tofu; arroz o boniato en lugar de patata.',tip:'Una cena sencilla no necesita eliminar los carbohidratos.'},
    {title:'Un plato completo con lo que tengas',description:'Aprovecha verduras y arroz o legumbres preparados, y añade una fuente de proteína.',tile:4,swap:'Cambia ingredientes manteniendo una combinación que te sacie.',tip:'Ajusta la cantidad a tu hambre y al resto del día.'},
  ],
  snack:[
    {title:'Fruta, yogur y almendras',description:'Una combinación fácil de llevar para los días en que necesites una merienda.',tile:7,swap:'Otra fruta, yogur sin lactosa o frutos secos distintos.',tip:'La merienda es opcional: organízala según tu apetito y horarios.'},
    {title:'Un bol de yogur y fruta',description:'Yogur natural con fruta; añade avena si necesitas algo más consistente.',tile:0,swap:'Alternativa de soja enriquecida o queso fresco batido.',tip:'Los productos específicos varían: comprueba su etiqueta.'},
  ],
}

export function NutritionScreen(){
  const [category,setCategory]=useStored<FoodCategory>('nutritionCategory','breakfast')
  const [day,setDay]=useState(new Date().getDay())
  const selected=menu.find(item=>item.day===day)!,total=dayNutrients(selected)
  const activeCategory=Object.keys(foodIdeas).includes(category)?category:'breakfast'
  return <div className="food-guide">
    <div className="food-tabs" role="group" aria-label="Tipo de comida">
      {([['breakfast','Desayunos'],['lunch','Comidas'],['dinner','Cenas'],['snack','Meriendas']] as const).map(([id,label])=>
        <button key={id} className={activeCategory===id?'active':''} aria-pressed={activeCategory===id} onClick={()=>setCategory(id)}>{label}</button>)}
    </div>
    <div className="food-recipes">
      {foodIdeas[activeCategory].map(idea=><details key={idea.title} className="food-recipe">
        <summary>
          <img src={'./food/'+idea.tile+'.jpg'} alt="" loading="lazy" width="112" height="88"/>
          <span>{idea.title}</span><ChevronDown size={18} aria-hidden="true"/>
        </summary>
        <div className="food-recipe-body">
          <p>{idea.description}</p><p className="food-tip">{idea.tip}</p>
          <details className="food-swaps"><summary>Alternativas</summary><p>{idea.swap}</p></details>
        </div>
      </details>)}
    </div>
    <section className="card food-reference" aria-label="Referencias de alimentación">
      <details>
        <summary>Menú semanal de referencia</summary>
        <label>Día del menú<select value={day} onChange={event=>setDay(+event.target.value)}>
          {menu.map(item=><option key={item.day} value={item.day}>{item.name}</option>)}
        </select></label>
        {selected.meals.map(meal=><details className="menu-reference" key={day+'-'+meal.id}>
          <summary>{meal.name}</summary>
          <ul>{meal.ingredients.map(i=><li key={i.foodId}><span>{foods[i.foodId].name}</span><span>{fmt(i.amount)} {foods[i.foodId].unit==='unit'?'ud.':'g'}</span></li>)}</ul>
          {!!meal.alternatives?.length&&<details className="food-swaps"><summary>Alternativas</summary><p>{meal.alternatives.join(' · ')}</p></details>}
        </details>)}
        <p className="small-note">Estimación del día: {fmt(total.kcal)} kcal · proteína {fmt(total.protein)} g · carbohidratos {fmt(total.carbs)} g · grasas {fmt(total.fat)} g.</p>
        <p className="source-note">Los valores genéricos proceden principalmente de <a href="https://fdc.nal.usda.gov/data-documentation/" target="_blank" rel="noreferrer">USDA FoodData Central</a>. Comprueba la etiqueta de cada producto. Las cantidades se indican en crudo, salvo que se especifique otra cosa. El menú es orientativo.</p>
      </details>
      <details>
        <summary>Cómo combinar tus comidas</summary>
        <p>Combina alimentos que aporten proteína, verduras o fruta, carbohidratos y grasas que te gusten. Ajusta las cantidades a tu apetito y actividad.</p>
        <p>Antes de entrenar, elige algo que digieras bien y deja el tiempo que necesites. Después puedes volver a tus comidas habituales.</p>
      </details>
    </section>
  </div>
}
