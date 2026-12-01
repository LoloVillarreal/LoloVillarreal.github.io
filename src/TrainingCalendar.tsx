import { useEffect, useId, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Undo2 } from 'lucide-react'
import { useAccount } from './lib/account'
import { attendanceEntryValid, createAttendance, type Attendance } from './lib/attendance'
import { addDays, isoDate, mondayOf, parseDate, shortDate, validDate } from './lib/dates'
import { trainingEntryValid } from './lib/training-plan'
import { WorkoutSummary } from './WorkoutSummary'
import type { WorkoutDay } from './types'
import type { SetLog } from './lib/workout-sets'

const fullDate=(date:string)=>new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(parseDate(date))

export function TrainingCalendar({date,onChange}:{date:string;onChange:(date:string,openSummary?:boolean)=>void}){
  const account=useAccount(),headingId=useId(),today=isoDate()
  const [expanded,setExpanded]=useState(false)
  const first=`${date.slice(0,7)}-01`,monthDate=parseDate(first),offset=(monthDate.getDay()+6)%7
  const nextMonth=parseDate(first);nextMonth.setMonth(nextMonth.getMonth()+1)
  const days=parseDate(addDays(isoDate(nextMonth),-1)).getDate(),cells=Math.ceil((offset+days)/7)*7
  const loaded=!!account.session && !!account.complete && !account.loading
  const known=account.session?account.confirmedValues??{}:{}
  const monthCount=expanded&&loaded?Object.entries(known).filter(([key,value])=>key.startsWith('attendance:'+date.slice(0,7))&&attendanceEntryValid(key,value)&&value.date<=today).length:null
  const moveMonth=(direction:number)=>{const next=parseDate(first);next.setMonth(next.getMonth()+direction);const value=isoDate(next);if(validDate(value))onChange(value)}
  return <section className={`card date-browser training-calendar${expanded?'':' is-compact'}`} aria-labelledby={headingId}>
    <header className="training-calendar-header">
      <div><p className="calendar-kicker">Calendario de entrenos</p><h2 id={headingId}>{!expanded ? `Semana del ${shortDate(mondayOf(date))}` : new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric'}).format(monthDate)}</h2></div>
      <div className="training-calendar-arrows"><button className="icon-button" aria-label={expanded?'Mes anterior':'Semana anterior'} onClick={()=>expanded?moveMonth(-1):onChange(addDays(date,-7))}><ChevronLeft/></button><button className="icon-button" aria-label={expanded?'Mes siguiente':'Semana siguiente'} onClick={()=>expanded?moveMonth(1):onChange(addDays(date,7))}><ChevronRight/></button></div>
    </header>
    {expanded&&<label className="date-browser-jump">Ir a una fecha<input aria-label="Consultar entrenamiento" type="date" value={date} onChange={event=>{if(validDate(event.target.value))onChange(event.target.value)}}/></label>}
    {!expanded?<div className="training-week-strip" aria-label="Días de la semana">
      {Array.from({length:7},(_,i)=>addDays(mondayOf(date),i)).map(value=>{
        const trained=value<=today && attendanceEntryValid(`attendance:${value}`,known[`attendance:${value}`])
        const planned=trainingEntryValid(`training:${value}`,known[`training:${value}`])
        const status=trained?'✓ Hecho':planned?'Planificado':!loaded?'Historial pendiente':value<=today?'Sin registro':'Por venir'
        return <button key={value} className={`${date===value?'selected':''} ${trained?'is-trained':''}`}
          aria-pressed={date===value} aria-current={value===today?'date':undefined}
          aria-label={[fullDate(value),trained?'entrenado, ver resumen':status].filter(Boolean).join(', ')}
          onClick={()=>onChange(value,trained)}>
          <small>{['D','L','M','X','J','V','S'][parseDate(value).getDay()]}</small>
          <b>{parseDate(value).getDate()}</b><span className="week-mark" aria-hidden="true">{trained?<Check size={13}/>:planned?<i className="calendar-plan-marker"/>:null}</span>
        </button>
      })}
    </div>:<>    <div className="training-calendar-weekdays" aria-hidden="true">{['L','M','X','J','V','S','D'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="training-calendar-grid" aria-label="Días del mes">
      {Array.from({length:cells},(_,index)=>{
        const number=index-offset+1
        if(number<1||number>days)return <span key={`empty-${index}`} aria-hidden="true"/>
        const value=`${date.slice(0,7)}-${String(number).padStart(2,'0')}`,plan=known[`training:${value}`],entry=known[`attendance:${value}`]
        const planned=trainingEntryValid(`training:${value}`,plan),trained=value<=today&&attendanceEntryValid(`attendance:${value}`,entry)
        return <button key={value} className={`training-calendar-day${date===value?' is-selected':''}${value===today?' is-today':''}${trained?' is-trained':''}`} aria-pressed={date===value} aria-current={value===today?'date':undefined} aria-label={`${fullDate(value)}${trained?`, entrenado: ${entry.title}, ver resumen`:''}${planned?`, planificado: ${plan.title}`:''}${!trained&&!planned?(loaded?', sin registro':', historial pendiente'):''}`} onClick={()=>onChange(value,trained)}>
          <span>{number}</span><small>{trained?'Hecho':loaded&&value<=today?'—':''}</small><span className="training-calendar-markers" aria-hidden="true">{planned&&<i className="calendar-plan-marker"/>}{trained&&<Check className="calendar-attendance-marker" size={12} strokeWidth={3}/>}</span>
        </button>
      })}
    </div>
</>}
    {!loaded&&<p className="training-calendar-note" role="status">Historial pendiente. Los días sin confirmar se mostrarán al cargar la cuenta.</p>}
    {monthCount!==null&&<p className="attendance-month-summary">{monthCount} {monthCount===1?'día entrenado':'días entrenados'} este mes.</p>}
    <footer className="training-calendar-legend">{expanded&&loaded&&<span><span className="calendar-unrecorded">—</span>Sin registro</span>}<span><i className="calendar-plan-marker"/>Planificado</span><span><Check className="calendar-attendance-marker" size={14} strokeWidth={3}/>Entrenado · toca para ver el resumen</span></footer>
    <div className="date-browser-actions">
      <button className="text-button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}><CalendarDays size={16}/>{expanded?'Ver semana':'Ver mes completo'}</button>
      {date!==today&&<button className="text-button" onClick={()=>onChange(today)}>Volver a hoy</button>}
    </div>
    {account.loading&&<p className="training-calendar-note" role="status">Cargando tus días guardados…</p>}
    {!account.loading&&account.session&&account.error&&<p className="training-calendar-note">La conexión de tu cuenta requiere atención; revisa el aviso de guardado.</p>}
  </section>
}

export function AttendanceControl({date,day,cardioActivity,setLog,notify,finishGuide=false,recent=false,existingOnly=false,onRegistered,sessionReview}:{
  date:string; day:WorkoutDay; cardioActivity?:string; setLog?:SetLog; notify:(message:string)=>void
  existingOnly?:boolean; finishGuide?:boolean; recent?:boolean; onRegistered?:()=>void
  sessionReview?:{stopClock:()=>number|undefined;setBusy:(busy:boolean)=>void;submission?:Attendance;prepare?:(receipt:Attendance)=>boolean}
}){
  const account=useAccount(),key=`attendance:${date}`,value=account.values[key],today=isoDate()
  const entry=attendanceEntryValid(key,value)?value:undefined
  const receipt=account.confirmedValues?.[key]
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[removed,setRemoved]=useState<Attendance|null>(null),[online,setOnline]=useState(()=>navigator.onLine)
  const marking=useRef(false)
  const context=`${account.session?.user.id??''}:${date}`,contextRef=useRef(context)
  useEffect(()=>{contextRef.current=context;return()=>{contextRef.current=''}},[context])
  useEffect(()=>{setBusy(false);setError('');setRemoved(null)},[context])
  useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}},[])
  const disabled=busy||account.saving||!online
  const allowed=!existingOnly&&date<=today&&(day.type==='cardio'||day.type==='strength'&&day.exercises.length>0)&&(parseDate(date).getDay()!==3||day.type==='cardio')
  const closeLocally=()=>{
    if(!sessionReview?.prepare || marking.current || !allowed || !account.session)return
    const snapshot=createAttendance(date,day,{durationSeconds:sessionReview.stopClock(),cardioActivity,setLog})
    if(!sessionReview.prepare(snapshot))setError('La sesión ha cambiado. Revisa las series antes de volver a guardar.')
  }
  const mark=async()=>{
    if(marking.current||busy||account.saving||entry||!allowed||!account.session||account.loading)return
    if(!online){setError(sessionReview?'Sin conexión. Puedes seguir entrenando y guardar cuando vuelvas a tener internet.':'Registro pendiente. Conéctate y pulsa Reintentar registro.');return}
    marking.current=true
    sessionReview?.setBusy(true)
    setBusy(true);setError('')
    try{
      if(!account.complete){
        await account.refresh()
        if(contextRef.current===context)setError('Datos actualizados. Revisa tu rutina y vuelve a pulsar para registrar el día.')
        return
      }
      await account.flush()
      if(contextRef.current!==context)return
      const snapshot=sessionReview?.submission??createAttendance(date,day,{durationSeconds:sessionReview?.stopClock(),cardioActivity,setLog})
      if(sessionReview?.prepare&&!sessionReview.prepare(snapshot)){
        setError('La sesión ha cambiado. Revisa las series antes de volver a guardar.')
        return
      }
      account.set(key,(current:unknown)=>{
        if(current!==undefined)throw Error('Esta fecha ya tiene un registro.')
        return snapshot
      })
      await account.flush()
      if(contextRef.current===context){setRemoved(null);notify('Día entrenado guardado en tu cuenta.');onRegistered?.()}
    }catch{if(contextRef.current===context)setError('No se pudo confirmar el guardado. Revisa la conexión y pulsa Reintentar guardado.')}
    finally{marking.current=false;if(contextRef.current===context){setBusy(false);sessionReview?.setBusy(false)}}
  }
  const remove=async()=>{
    if(disabled||!entry||!confirm(`¿Quitar el día entrenado del ${shortDate(date)}? Dejará de contar en tus estadísticas. Tu rutina y tus medidas se conservarán.`))return
    setBusy(true);setError('')
    try{
      await account.flush()
      if(contextRef.current!==context)return
      await account.remove(key)
      if(contextRef.current===context){setRemoved(entry);notify('Día retirado de las estadísticas. Puedes deshacerlo.')}
    }catch{if(contextRef.current===context)setError('No se pudo quitar el día entrenado. Comprueba la conexión y vuelve a intentarlo.')}
    finally{if(contextRef.current===context)setBusy(false)}
  }
  const undo=async()=>{
    if(disabled||!removed||entry)return
    setBusy(true);setError('')
    try{
      await account.flush()
      if(contextRef.current!==context)return
      account.set(key,removed)
      await account.flush()
      if(contextRef.current===context){setRemoved(null);notify('Día entrenado recuperado.')}
    }catch{if(contextRef.current===context)setError('No se pudo confirmar la recuperación. Revisa la conexión y pulsa Reintentar guardado.')}
    finally{if(contextRef.current===context)setBusy(false)}
  }
  const retry=async(reload=false)=>{
    if(disabled||marking.current)return
    marking.current=true
    sessionReview?.setBusy(true)
    setBusy(true);setError('')
    try{
      if(reload)await account.discardAndReload()
      else if(!account.complete)await account.refresh()
      else {await account.flush();if(finishGuide&&entry&&contextRef.current===context)onRegistered?.()}
    }
    catch{if(contextRef.current===context)setError('No se pudo confirmar el cambio. Comprueba tu conexión y vuelve a intentarlo.')}
    finally{marking.current=false;if(contextRef.current===context){setBusy(false);sessionReview?.setBusy(false)}}
  }
  if(existingOnly&&!entry&&!removed)return null
  if(account.loading&&(!sessionReview||!sessionReview.prepare))return <section className="card attendance-control"><p role="status">Cargando tu historial de entrenamiento…</p></section>
  if(!account.session)return <section className="card attendance-control"><p>Inicia sesión en Progreso para guardar tus días entrenados.</p></section>
  if(sessionReview)return <div aria-busy={busy}>
    {(account.error||error)&&<p className="warning" role="alert">{account.error||error}</p>}
    {allowed&&sessionReview.prepare&&!online?<button type="button" className="primary full" disabled={busy||!!entry} onClick={closeLocally}>Terminar y guardar aquí</button>
    :allowed&&<button type="button" className="primary full" disabled={busy||account.saving||!!entry&&!online}
      onClick={()=>entry?retry():mark()}><Check size={18} aria-hidden="true"/>{busy||account.saving?'Guardando…':error||entry?'Reintentar guardado':'Guardar entrenamiento'}</button>}
    {sessionReview.prepare && online && !entry && !busy && (error||!account.complete)&&<button type="button" className="secondary full" onClick={closeLocally}>Terminar y guardar aquí</button>}
    {account.error?.includes('otro dispositivo')&&<button type="button"  className="secondary full" disabled={disabled} onClick={()=>retry(true)}>Volver a cargar</button>}
  </div>
  return <section tabIndex={-1} className={`card attendance-control${entry?' attendance-control--done':''}`} aria-busy={busy}>
    {entry?attendanceEntryValid(key,receipt)?<><WorkoutSummary entry={receipt} confirmedValues={account.complete ? account.confirmedValues : undefined}/><button className="text-button attendance-remove" disabled={disabled} onClick={remove}>{recent?'Deshacer registro':'Quitar día entrenado'}</button></>:<p role="status">{account.error||error?'Registro pendiente de confirmar.':'Guardando tu entrenamiento…'}</p>:existingOnly?null:<>
      <h3>{date>today?'Una sesión por venir':day.type==='recovery'?'Un día para recuperar':finishGuide?'Final de tu guía':'Registrar entrenamiento'}</h3>
      <p>{date>today?'Podrás registrarlo cuando llegue la fecha.':day.type==='recovery'?'El descanso no suma días entrenados.':day.type==='strength'&&!day.exercises.length?'Añade ejercicios a la rutina antes de registrar este día.':'Regístralo al terminar para que cuente en Progreso.'}</p>
      {allowed&&<button className="primary full" disabled={busy||account.saving||(!online&&!finishGuide)} onClick={mark}><Check size={18}/>{busy?'Guardando…':error?'Reintentar registro':finishGuide?'Terminar y registrar':'Registrar entrenamiento realizado'}</button>}
    </>}
    {removed&&!entry&&<div className="attendance-undo" role="status"><span>Día retirado de las estadísticas.</span><button className="secondary" disabled={disabled} onClick={undo}><Undo2 size={16}/>Deshacer</button></div>}
    {!online&&<p className="small-note" role="status">Necesitas conexión a internet para guardar, quitar o recuperar un día entrenado.</p>}
    {(account.error||error)&&<p className="warning" role="alert">{account.error||error}</p>}
    {(account.error||error&&entry)&&<div className="button-row"><button className="secondary" disabled={disabled} onClick={()=>retry()}>Reintentar guardado</button>{account.error?.includes('otro dispositivo')&&<button className="secondary" disabled={disabled} onClick={()=>retry(true)}>Volver a cargar</button>}</div>}
  </section>
}
