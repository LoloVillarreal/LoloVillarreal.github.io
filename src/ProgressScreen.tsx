import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronRight, Dumbbell, Heart, Ruler, Scale, X } from 'lucide-react'
import { AccountGate, useAccount, useCloudValue } from './lib/account'
import { attendanceFromValues } from './lib/attendance'
import { weightFormat } from './lib/weight-format'
import { hipThrustProgress, movingAverage } from './lib/calculations'
import { isoDate, parseDate, shortDate, validDate } from './lib/dates'
import { emptyProgress, progressDraft, progressEntry, mergeProgressEdit, resolveProgressEdit, ProgressEditConflict } from './lib/progress-entry'
import { barbellHipMarks, dailyBarbellBest, hipGoalDayStatus, hipGoalValid, hipMarksThrough } from './lib/hip-goal'
import { progressDraftValid } from './lib/db'
import { TrainingInsights } from './TrainingInsights'
import { TrainingCalendar } from './TrainingCalendar'
import ProgressChart from './ProgressChart'
import { HipGoalPanel, MonthlyReport } from './ProgressMilestones'
import type { Exercise, ProgressDraft, ProgressLog } from './types'

const fmt=weightFormat.format
const markDate=(date:string)=>new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',year:'numeric'}).format(parseDate(date))
const energyLabels=['Muy baja','Baja','Normal','Buena','Mucha energía']
type Notify=(message:string)=>void
type Capture='weight'|'strength'|'measures'|'wellbeing'
const captures:[Capture,string][]=[['weight','Peso'],['strength','Hip thrust'],['measures','Medidas'],['wellbeing','Bienestar']]
const captureIcons={weight:Scale,strength:Dumbbell,measures:Ruler,wellbeing:Heart}
function draftCategory(draft:ProgressDraft,hide:boolean):Capture|null{
  if(draft.hipThrustKg||draft.hipThrustReps)return 'strength'
  if(!hide&&draft.weight)return 'weight'
  if(!hide&&(draft.waist||draft.hip))return 'measures'
  if(draft.energy!==''||draft.sleep||draft.notes)return 'wellbeing'
  return hide?null:'weight'
}
const hasDraft=(form:ProgressDraft)=>['weight','waist','hip','hipThrustKg','hipThrustReps','sleep','notes'].some(key=>String(form[key as keyof ProgressDraft]??'').trim())||form.energy!==''
function sameDraft(a:ProgressDraft,b:ProgressDraft) {
  return (Object.keys(b) as (keyof ProgressDraft)[]).filter(key=>key!=='base'&&key!=='newDay').every(key=>(a[key]??'')===(b[key]??''))
}
function Metric({label,value,sub}:{label:string;value:string;sub:string}){return <article className="metric"><p>{label}</p><strong>{value}</strong><small>{sub}</small></article>}

type ProgressProps={hide:boolean;notify:Notify;onTraining:(date?:string)=>void;initialCapture?:'strength';initialExercise?:Exercise}

export function ProgressScreen({hide,notify,onTraining,initialCapture,initialExercise}:ProgressProps){
  const owner=useAccount().session?.user.id??''
  return <AccountGate><ProgressDashboard key={owner} hide={hide} notify={notify} onTraining={onTraining} initialCapture={initialCapture} initialExercise={initialExercise}/></AccountGate>
}

function ProgressDashboard({hide,notify,onTraining,initialCapture,initialExercise}:ProgressProps){
  const account=useAccount()
  const attendance=useMemo(()=>attendanceFromValues(account.confirmedValues),[account.confirmedValues])
  const logs=Object.entries(account.values).filter(([key])=>key.startsWith('progress:')).map(([,value])=>value as ProgressLog)
  const confirmedLogs=Object.entries(account.confirmedValues).filter(([key])=>key.startsWith('progress:')).map(([,value])=>value as ProgressLog)
  const today=isoDate()
  const manualMarks=hipMarksThrough(confirmedLogs,today)
  const barbellMarks=useMemo(()=>barbellHipMarks(attendance,today),[attendance,today])
  const [hipSource,setHipSource]=useState<'manual'|'barbell'>()
  const showBarbell=barbellMarks.length>0&&(hipSource!=='manual'||!manualMarks.length)
  const confirmedMarks=showBarbell?barbellMarks:manualMarks
  const hipGoal=hipGoalValid(account.confirmedValues.hipGoal)?account.confirmedValues.hipGoal:undefined
  const chartGoalStatuses=useMemo(()=>{
    const byDate=new Map<string,typeof confirmedMarks>()
    if(hipGoal)for(const mark of confirmedMarks){const day=byDate.get(mark.date)??[];day.push(mark);byDate.set(mark.date,day)}
    return new Map([...byDate].map(([date,day])=>[date,hipGoalDayStatus(hipGoal!,day)]))
  },[confirmedMarks,hipGoal])
  const hipSourceLabel=showBarbell?'Series con barra':'Marcas manuales'
  const owner=account.session?.user.id
  const draftKey=owner?'la-progress-pending:'+owner:undefined
  const [form,updateForm]=useState<ProgressDraft>(()=>{
    try {
      const draft=draftKey&&JSON.parse(sessionStorage.getItem(draftKey)??'null')
      if(progressDraftValid(draft))return {...draft,photo:''}
    } catch { /* The form also works in memory. */ }
    return emptyProgress()
  })
  const formState=useRef(form)
  function setForm(change:ProgressDraft|((previous:ProgressDraft)=>ProgressDraft)){
    const next=typeof change==='function'?change(formState.current):change
    formState.current=next
    updateForm(next)
    if(!draftKey)return
    try {
      if((!next.base && !hasDraft(next)) || (next.base && sameDraft(next,progressDraft(next.base))))sessionStorage.removeItem(draftKey)
      else sessionStorage.setItem(draftKey,JSON.stringify({...next,photo:''}))
    } catch { /* The current tab still holds the draft. */ }
  }
  const legacy=account.confirmedValues.progressDraft
  const legacyLog=progressDraftValid(legacy)?confirmedLogs.find(log=>log.id===legacy.id||(!legacy.base&&log.date===legacy.date)):undefined
  const legacyPending=progressDraftValid(legacy)&&hasDraft(legacy)&&(!legacyLog||!sameDraft({...legacy,id:legacyLog.id},progressDraft(legacyLog)))
  const [goal,setGoal]=useCloudValue('personalGoal','')
  const [capture,setCapture]=useState<Capture|null>(hide?null:'weight'),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
  const [captureChoices,setCaptureChoices]=useState(false),[dateOpen,setDateOpen]=useState(false)
  const [calendarDate,setCalendarDate]=useState(today)
  const [calendarOpen,setCalendarOpen]=useState(false)
  const calendarDialog=useRef<HTMLDialogElement>(null)
  const [conflict,setConflict]=useState<ProgressEditConflict|null>(null)
  const [deleted,setDeleted]=useState<ProgressLog|null>(null)
  const formRef=useRef<HTMLElement>(null)
  const launcher=useRef<HTMLElement|null>(null)
  const existing=logs.find(log=>log.id===form.id)
  const pendingDraft=form.base?!sameDraft(form,progressDraft(form.base)):existing?!sameDraft(form,progressDraft(existing)):Boolean(hasDraft(form))
  const weights=movingAverage(confirmedLogs),lastWeight=weights[weights.length-1],firstWeight=weights[0]
  const {history:strength,best,first,latest,gain}=hipThrustProgress(showBarbell?dailyBarbellBest(barbellMarks):manualMarks)
  const [strengthExpanded,setStrengthExpanded]=useState(false)
  const [weightExpanded,setWeightExpanded]=useState(false)
  const latestOnDate=(date:string)=>[...logs].reverse().find(log=>log.date===date)
  const focusForm=()=>requestAnimationFrame(()=>{
    const formElement=formRef.current
    if(!formElement)return
    formElement.focus({preventScroll:true})
    const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
    const viewport=formElement.closest<HTMLElement>('#fitness-scroll')
    if(viewport)viewport.scrollTo({top:viewport.scrollTop+formElement.getBoundingClientRect().top-viewport.getBoundingClientRect().top,behavior})
    else formElement.scrollIntoView({behavior,block:'start'})
  })
  const begin=(kind:Capture,trigger?:HTMLElement)=>{
    if(!pendingDraft){const previous=latestOnDate(isoDate());setForm(previous?progressDraft(previous):emptyProgress())}
    launcher.current=trigger??null
    setDateOpen(false);setConflict(null);setCapture(kind);setOpen(true);setMessage('');focusForm()
  }
  const closeForm=()=>{
    setOpen(false);setConflict(null)
    requestAnimationFrame(()=>{
      const target=launcher.current?.isConnected?launcher.current:document.querySelector<HTMLButtonElement>('.progress-capture button[data-category="'+capture+'"]')??document.querySelector<HTMLButtonElement>('.insight-register')
      target?.focus()
    })
  }
  const openedFromToday=useRef(false)
  useEffect(()=>{
    if(!initialCapture){openedFromToday.current=false;return}
    if(!openedFromToday.current&&!account.loading){
      openedFromToday.current=true
      begin(initialCapture)
    }
  },[initialCapture,account.loading])
  const edit=(log:ProgressLog,trigger:HTMLElement)=>{if(pendingDraft&&!confirm('Hay un borrador pendiente. ¿Quieres sustituirlo por este registro?'))return;const draft=progressDraft(log);setDateOpen(false);setConflict(null);launcher.current=trigger;setForm(draft);setCapture(draftCategory(draft,hide));setOpen(true);setMessage('');focusForm()}
  const changeDate=(date:string)=>{
    if(!validDate(date)||date===form.date)return
    if(form.base&&form.base.date>today&&date<=today){
      if(logs.some(log=>log.date===date&&log.id!==form.id)){setMessage('Ya hay un registro en esa fecha. Elige otro día.');return}
      setConflict(null);setForm({...form,date});setMessage('Se corregirá la fecha de este registro al guardar.');return
    }
    if(pendingDraft&&!confirm('Al cambiar de fecha se cargará el registro de ese día. ¿Quieres dejar este borrador?'))return
    setConflict(null);const previous=latestOnDate(date);setForm(previous?progressDraft(previous):emptyProgress(date));if(hide)setCapture(null);setMessage('')
  }
  const save=async()=>{
    let log:ProgressLog
    try{log=progressEntry(form)}catch(error){setMessage((error as Error).message);return}
    setBusy(true);setMessage('')
    try{
      if(!existing&&!form.base){const previous=latestOnDate(log.date);log.id=previous?.id??`day-${log.date}`}
      const savedDraft={...form,id:log.id}
      if(form.id!==log.id)setForm(savedDraft)
      await account.editConfirmed(`progress:${log.id}`,current=>mergeProgressEdit(form,log,current))
      setForm(previous=>sameDraft(previous,savedDraft)?emptyProgress():previous);closeForm();notify('Progreso guardado en tu cuenta.')
    }catch(error){
      if(error instanceof ProgressEditConflict){setConflict(error);setMessage(error.message)}
      else setMessage('No se pudo confirmar el guardado. Conservamos tu borrador; reintenta con conexión.')
    }
    finally{setBusy(false)}
  }
  function resolveConflict(keepMine:boolean){
    if(!conflict)return
    if(conflict.latest){setForm(resolveProgressEdit(form,conflict,keepMine));setMessage('Revisa el registro y pulsa Guardar para confirmarlo.')}
    else{setForm({...form,id:`day-${form.date}`,newDay:true,base:undefined});setMessage('El borrador está listo para guardarse como un registro nuevo.')}
    setConflict(null)
  }
  const setField=(key:keyof ProgressDraft,value:string)=>setForm(previous=>({...previous,[key]:value}))
  const weightDelta=lastWeight&&firstWeight?lastWeight.weight!-firstWeight.weight!:undefined
  const registration = !open ? <section id="progress-registration" className="progress-capture" aria-label="Datos de progreso">
      {captureChoices&&<div className="capture-options" role="group" aria-label="¿Qué quieres registrar?">{captures.map(([id,label])=>{
        const Icon=captureIcons[id]
        return <button className="secondary" key={id} data-category={id} disabled={busy} onClick={event=>begin(id,event.currentTarget)}><Icon size={18} aria-hidden="true"/>{label}</button>
      })}</div>}
      {pendingDraft&&<button className="text-button draft-resume" onClick={event=>{launcher.current=event.currentTarget;setDateOpen(false);setCapture(draftCategory(form,hide));setMessage('');setOpen(true);focusForm()}}>Continuar {existing?'edición':'borrador'} del {shortDate(form.date)}<ChevronRight size={16}/></button>}
      {!pendingDraft&&legacyPending&&<button className="text-button draft-resume" onClick={event=>{launcher.current=event.currentTarget;setDateOpen(false);setForm({...legacy,date:validDate(legacy.date)?legacy.date:today,photo:''});setCapture(draftCategory(legacy,hide));setOpen(true);setMessage('');focusForm()}}>Recuperar borrador anterior{validDate(legacy.date)?` del ${shortDate(legacy.date)}`:''}<ChevronRight size={16}/></button>}
    </section> : <section id="progress-registration" ref={formRef} tabIndex={-1} className="progress-entry" aria-label="Registro de progreso">
      <div className="progress-entry-header"><h3>{capture ? captures.find(([id])=>id===capture)?.[1] : 'Registro'}</h3><div>
        <button type="button" className="secondary progress-date-chip" disabled={busy} aria-expanded={dateOpen} aria-controls="progress-entry-date" onClick={()=>setDateOpen(previous=>!previous)}><CalendarDays size={15} aria-hidden="true"/>{form.date===today?'Hoy':shortDate(form.date)}</button>
        <button type="button" className="icon-button" aria-label="Cerrar" disabled={busy} onClick={closeForm}><X size={19} aria-hidden="true"/></button>
      </div></div>
      <form onSubmit={event=>{event.preventDefault();void save()}}><fieldset className="progress-inputs" disabled={busy}>
        {dateOpen&&<label id="progress-entry-date">Fecha del registro<input type="date" max={today} value={form.date} onChange={event=>changeDate(event.target.value)} required/></label>}
        {capture==='weight'&&<div className="progress-fields"><label>Peso corporal (kg)<input inputMode="decimal" value={form.weight} onChange={e=>setField('weight',e.target.value)} placeholder="Por ejemplo, 54,5"/></label>{lastWeight&&!hide&&<p className="small-note">Último registrado: {fmt(lastWeight.weight!)} kg · {shortDate(lastWeight.date)}</p>}</div>}
        {capture==='strength'&&<div className="progress-fields"><div className="form-grid"><label>Carga máxima hip thrust (kg)<input inputMode="decimal" value={form.hipThrustKg??''} onChange={e=>setField('hipThrustKg',e.target.value)} placeholder="Barra y discos"/></label><label>Repeticiones de esa serie<input inputMode="numeric" value={form.hipThrustReps??''} onChange={e=>setField('hipThrustReps',e.target.value)} placeholder="Opcional"/></label></div></div>}
        {capture==='measures'&&<div className="progress-fields"><div className="form-grid"><label>Cintura (cm)<input inputMode="decimal" value={form.waist} onChange={e=>setField('waist',e.target.value)} placeholder="Opcional"/></label><label>Cadera (cm)<input inputMode="decimal" value={form.hip} onChange={e=>setField('hip',e.target.value)} placeholder="Opcional"/></label></div></div>}
        {capture==='wellbeing'&&<div className="progress-fields"><p id="energy-help" className="energy-description" aria-live="polite">Energía durante el día<span>{form.energy===''?' · opcional':` · ${form.energy}/5 · ${energyLabels[form.energy-1]}`}</span></p><div className="energy-scale" role="group" aria-labelledby="energy-help">{energyLabels.map((label,index)=><button type="button" key={label} aria-label={`${index+1} de 5, ${label}`} aria-pressed={form.energy===index+1} onClick={()=>setForm(previous=>({...previous,energy:previous.energy===index+1?'':index+1}))}>{index+1}</button>)}</div><label>Horas dormidas la noche anterior<input inputMode="decimal" value={form.sleep} onChange={e=>setField('sleep',e.target.value)} placeholder="Opcional, por ejemplo 7,5"/></label></div>}
        {message&&<p className="warning" role="alert">{message}</p>}
        {conflict&&<div className="button-row" aria-label="Resolver cambio de otro dispositivo">
          {conflict.latest?<><button className="secondary" type="button" onClick={()=>resolveConflict(false)}>Usar los cambios de la cuenta</button><button className="text-button" type="button" onClick={()=>resolveConflict(true)}>Mantener mis cambios</button></>:<button className="secondary" type="button" onClick={()=>resolveConflict(true)}>Preparar como registro nuevo</button>}
        </div>}
        <button className="primary full progress-save" disabled={busy||!!conflict||account.saving||!account.complete||!navigator.onLine}>{busy?'Confirmando en tu cuenta…':existing?'Guardar cambios':'Guardar registro'}</button>
        <details className="progress-entry-note"><summary>{form.notes?'Editar nota':'Añadir nota'}</summary><label>Nota (opcional)<textarea maxLength={2000} value={form.notes} onChange={e=>setField('notes',e.target.value)} placeholder="Algo que quieras recordar"/></label></details>
        <div className="capture-tabs" role="group" aria-label="Dato que quieres registrar">{captures.map(([id,label])=><button type="button" key={id} aria-pressed={capture===id} onClick={()=>setCapture(id)}>{label}</button>)}</div>
        {pendingDraft&&<button className="text-button account-switch" type="button" disabled={busy} onClick={()=>{if(confirm('¿Descartar este borrador? Los registros guardados se conservan.')){setForm(emptyProgress());closeForm()}}}>Descartar borrador</button>}
        <p className="small-note">{navigator.onLine?'El borrador se conserva en esta pestaña. Al guardar, podrás ver el registro en tus otros dispositivos.':'Sin conexión. Vuelve a conectarte para guardar este registro.'}</p>
      </fieldset></form>
    </section>
  return <>
    <TrainingInsights key={initialExercise?.id ?? 'overview'} initialExercise={initialExercise} receipts={attendance} today={today} complete={account.complete}
      onTraining={onTraining} onCalendar={()=>{setCalendarDate(today);setCalendarOpen(true);calendarDialog.current?.showModal()}}
      registerOpen={open||captureChoices} onRegister={()=>{if(!busy){if(open){setCaptureChoices(true);closeForm()}else setCaptureChoices(previous=>!previous)}}} registration={registration}/>
    <dialog ref={calendarDialog} className="progress-calendar-dialog" aria-labelledby="progress-calendar-title" onClose={()=>setCalendarOpen(false)}>
      <header><h2 id="progress-calendar-title">Historial de entrenos</h2><button type="button" className="icon-button" aria-label="Cerrar calendario" onClick={()=>calendarDialog.current?.close()}><X size={20} aria-hidden="true"/></button></header>
      {calendarOpen&&<TrainingCalendar date={calendarDate} onChange={setCalendarDate} initialMonth onSelect={date=>{calendarDialog.current?.close();onTraining(date)}}/>}
    </dialog>
    <section className="card hip-thrust-card strength-snapshot" aria-labelledby="strength-heading">
      <h2 id="strength-heading">Hip thrust</h2>
      {account.complete&&barbellMarks.length>0&&manualMarks.length>0&&<div className="insight-metrics hip-sources" role="group" aria-label="Origen de las marcas de hip thrust">
        <button type="button" aria-pressed={showBarbell} onClick={()=>setHipSource('barbell')}>Series con barra</button>
        <button type="button" aria-pressed={!showBarbell} onClick={()=>setHipSource('manual')}>Marcas manuales</button>
      </div>}
      {!account.complete?<p className="progress-empty">Conéctate para cargar tus marcas de hip thrust.</p>:best&&first&&latest?<>
        <p className="record-label">{best.hipThrustReps===undefined?'Mayor carga anotada':'Tu carga máxima'}</p>
        <p className="strength-latest"><strong>{fmt(best.hipThrustKg!)} <small>kg</small></strong>
          {best.hipThrustReps!==undefined&&<span>× {best.hipThrustReps} reps</span>}
        </p>
        <time dateTime={best.date}>{markDate(best.date)}</time>
        {best.hipThrustReps===undefined&&<p className="small-note">Esta carga se anotó sin repeticiones.</p>}
        <p className="small-note">{showBarbell?'Series de hip thrust con barra registradas en Entrenos.':'Marcas añadidas desde el registro de Progreso.'}</p>
        {gain>0&&<p className="record-gain">+{fmt(gain)} kg desde tu primera marca</p>}
        {(strength.length>1||!!hipGoal)?<details onToggle={event=>setStrengthExpanded(event.currentTarget.open)}>
          <summary>Ver evolución del hip thrust</summary>
          <div className="strength-metrics">{([['Primera marca',first],['Última marca',latest]] as const).map(([label,log])=><Metric key={label} label={label} value={`${fmt(log.hipThrustKg!)} kg`} sub={`${markDate(log.date)}${log.hipThrustReps===undefined?'':' · '+log.hipThrustReps+' reps'}`}/>)}</div>
          {strengthExpanded&&<ProgressChart kind="strength" points={strength.map(log=>({id:log.id,date:log.date,value:log.hipThrustKg,reps:log.hipThrustReps,goalStatus:chartGoalStatuses.get(log.date)}))} goal={hipGoal} onDate={showBarbell?onTraining:undefined}/>}
          <p className="small-note">Compara marcas de la misma variante, recorrido y repeticiones.</p>
        </details>:<p className="small-note">Con tu próxima marca podrás comparar las dos sesiones.</p>}
      </>:<p className="progress-empty">Anota la carga de una serie de hip thrust con barra en Entrenos o añade una marca desde Progreso.</p>}
      <HipGoalPanel key={account.session?.user.id} marks={confirmedMarks} source={hipSourceLabel} onSession={showBarbell?onTraining:undefined}/>
    </section>
    <MonthlyReport hipSource={hipSourceLabel} attendance={attendance} marks={confirmedMarks} complete={account.complete} onDate={onTraining}/>
    <section className="card progress-overview"><h2>Peso corporal</h2>
      {hide?<p className="progress-empty">Has ocultado el peso y las medidas en Ajustes.</p>:lastWeight&&firstWeight?<>
        <div className="progress-key-metrics">
          <Metric label="Último peso" value={`${fmt(lastWeight.weight!)} kg`} sub={markDate(lastWeight.date)}/>
          {weights.length>1&&<Metric label="Cambio de peso" value={`${weightDelta!>0?'+':''}${fmt(weightDelta!)} kg`} sub={`Desde ${shortDate(firstWeight.date)}`}/>}
        </div>
        {weights.length>1?<details className="progress-weight" onToggle={event=>setWeightExpanded(event.currentTarget.open)}><summary>Ver tendencia de peso</summary>{weightExpanded&&<ProgressChart kind="weight" points={weights.map(log=>({id:log.id,date:log.date,value:log.weight,average:log.average}))}/>}<p className="small-note">Peso registrado y media de los últimos 3 registros con peso.</p></details>:<p className="small-note">La tendencia aparece al registrar un segundo peso.</p>}
      </>:<p className="progress-empty">Cuando anotes tu peso, aquí verás cómo cambia con el tiempo.</p>}
    </section>
    <section className="card progress-history"><div className="section-head"><h2>Historial de progreso</h2><span className="status">{confirmedLogs.length}</span></div>{confirmedLogs.length===0&&<p className="empty">Tus registros aparecerán aquí por fecha. Podrás editarlos o eliminarlos.</p>}{[...confirmedLogs].sort((a,b)=>b.date.localeCompare(a.date)).map(log=><article className="history-entry" key={log.id}><div><strong>{new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric'}).format(parseDate(log.date))}</strong>{!hide&&(log.weight!==undefined||log.waist!==undefined||log.hip!==undefined)&&<p>{[log.weight===undefined?'':`Peso ${fmt(log.weight)} kg`,log.waist===undefined?'':`Cintura ${fmt(log.waist)} cm`,log.hip===undefined?'':`Cadera ${fmt(log.hip)} cm`].filter(Boolean).join(' · ')}</p>}{log.hipThrustKg!==undefined&&<p>Hip thrust: <b>{fmt(log.hipThrustKg)} kg{log.hipThrustReps?` × ${log.hipThrustReps}`:''}</b></p>}{(log.energy!==undefined||log.sleep!==undefined)&&<p>{[log.energy===undefined?'':`Energía del día: ${energyLabels[log.energy-1]??log.energy} (${log.energy}/5)`,log.sleep===undefined?'':`Sueño: ${fmt(log.sleep)} h`].filter(Boolean).join(' · ')}</p>}{hide&&(log.weight!==undefined||log.waist!==undefined||log.hip!==undefined)&&<p className="small-note">Peso y medidas ocultos</p>}{log.notes&&<p className="entry-notes">{log.notes}</p>}</div><div className="button-row"><button className="secondary" disabled={busy} onClick={event=>edit(log,event.currentTarget)}>Editar</button><button className="text-button" disabled={busy} onClick={async()=>{if(!confirm(`¿Eliminar el registro del ${shortDate(log.date)}? Se recalcularán sus gráficas y podrás deshacerlo.`))return;setBusy(true);try{await account.remove(`progress:${log.id}`);setDeleted(log);if(form.id===log.id){setForm(emptyProgress());setOpen(false)}notify('Registro eliminado. Puedes deshacerlo.')}catch{notify('No se pudo eliminar. Comprueba la conexión y reintenta.')}finally{setBusy(false)}}}>Eliminar</button></div></article>)}{deleted&&<div className="undo-strip"><span>Registro eliminado · {shortDate(deleted.date)}{logs.some(log=>log.date===deleted.date)&&' · Ya hay otro registro de esta fecha; revísalo antes de recuperar este.'}</span><button className="secondary" disabled={busy||logs.some(log=>log.date===deleted.date)} onClick={async()=>{setBusy(true);try{account.set(`progress:${deleted.id}`,deleted);await account.flush();setDeleted(null);notify('Registro recuperado.')}catch{notify('No se pudo recuperar. Reintenta con conexión.')}finally{setBusy(false)}}}>Deshacer</button></div>}</section>
    <section className="card progress-goal"><details><summary>Mi objetivo personal</summary><label>¿Qué te gustaría conseguir?<input maxLength={500} value={goal} onChange={e=>setGoal(e.target.value)} placeholder="Por ejemplo, mejorar mi hip thrust con buena técnica"/></label><p className="small-note">Se guarda en tu cuenta. Puedes cambiarlo cuando quieras.</p></details></section>
  </>
}
