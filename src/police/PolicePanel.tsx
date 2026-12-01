import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useAccount } from '../lib/account'
import SectionSwitch from '../SectionSwitch'
import { CalendarDays, ChartNoAxesCombined, House, SlidersHorizontal, Coffee } from 'lucide-react'
import { readPanel, saveItem, removeItem, panelReadError, type PanelReadError } from './client'
import { type Item, type Kind, type Timer, type Prefs, defaultPrefs, labels, dateInZone, duration, stats, coffeeStats, comparableKey, goalProgress, exportCsv } from './model'
import { shortDate } from '../lib/dates'
import { download } from '../lib/files'
import EntryEditor, { newItem } from './EntryEditor'
import StudyTimer from './StudyTimer'
import './police.css'
import './dashboard.css'
import { TaskList, Goals, PlannerCalendar, CoffeePanel, tasksFor, taskDone } from './Dashboard'
export default function PolicePanel({themeControl,onExit,onUpdateBlockedChange}:{themeControl:ReactNode;onExit:()=>void;onUpdateBlockedChange?:(blocked:boolean)=>void}){
 const account=useAccount(),session=account.session!
 const [items,setItems]=useState<Item[]>([]),[timer,setTimer]=useState<Timer|null>(null),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[tab,setTab]=useState('today'),[editor,setEditor]=useState<Item|null>(null),[now,setNow]=useState(Date.now()),[selectedDay,setSelectedDay]=useState(''),[taskFilter,setTaskFilter]=useState('all'),[history,setHistory]=useState<Kind>('study'),[limit,setLimit]=useState(20)
 const [loadIssue,setLoadIssue]=useState<PanelReadError|null>(null)
 const [timerBlocked,setTimerBlocked]=useState(false)
 const [lastAddedCoffee,setLastAddedCoffee]=useState<string|null>(null)
 useEffect(()=>{
   onUpdateBlockedChange?.(Boolean(editor)||busy||timerBlocked)
 },[editor,busy,timerBlocked,onUpdateBlockedChange])
 useEffect(()=>()=>onUpdateBlockedChange?.(false),[onUpdateBlockedChange])
 const identity=useRef<string|null>(null),requestNumber=useRef(0),pendingCoffee=useRef<Item|null>(null),focusTimer=useRef(false)
 const refresh=useCallback(async()=>{
   const owner=identity.current
   if(!owner)return
   const request=++requestNumber.current
   const isCurrent=()=>identity.current===owner && request===requestNumber.current
   try{
     const data=await readPanel()
     if(!isCurrent())return
     setItems(data.items);setTimer(data.timer);setNow(Date.now());setLoaded(true);setLoadIssue(null);setError('')
   }catch(cause){
     if(!isCurrent())return
     const issue=panelReadError(cause)
     if(issue.kind==='access'||issue.kind==='session'){
       setLoaded(false);setItems([]);setTimer(null);setEditor(null);setTimerBlocked(false);setMessage('');setError('')
     }
     setLoadIssue(issue)
     throw issue
   }
 },[])
 const retry=useCallback(()=>{void refresh().catch(()=>{ /* The current request owns its visible status. */ })},[refresh])
 useEffect(()=>{identity.current=session.user.id;return()=>{identity.current=null}},[session.user.id])
 useEffect(()=>{if(!session)return;const reload=()=>{if(document.visibilityState==='visible')retry()};reload();window.addEventListener('focus',reload);window.addEventListener('online',reload);document.addEventListener('visibilitychange',reload);const id=setInterval(reload,60000);return()=>{clearInterval(id);window.removeEventListener('focus',reload);window.removeEventListener('online',reload);document.removeEventListener('visibilitychange',reload)}},[session?.user.id,retry])
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(id)},[])
 useEffect(()=>{
   if(tab==='today' && focusTimer.current){
     focusTimer.current=false
     const clock=document.getElementById('police-timer')
     clock?.focus({preventScroll:true})
     clock?.scrollIntoView({block:'start'})
   }else window.scrollTo(0,0)
 },[tab,editor?.id])
 useEffect(()=>{if(!message)return;const id=setTimeout(()=>setMessage(''),5000);return()=>clearTimeout(id)},[message])
 const prefs=useMemo<Prefs>(()=>({...defaultPrefs,...items.find(i=>i.kind==='prefs')?.payload}),[items])
 const minute=Math.floor(now/60000),summary=useMemo(()=>stats(items,prefs,now),[items,prefs,minute]),coffee=useMemo(()=>coffeeStats(items,prefs.timezone,now),[items,prefs,minute]),today=summary.today,day=selectedDay||today

 const act=async(action:()=>Promise<void>,text='Guardado en tu cuenta.')=>{if(busy)return;setBusy(true);setError('');try{await action();await refresh();setMessage(text);return true}catch(e){setError((e as Error).message);return false}finally{setBusy(false)}}
 const create=(kind:Kind,date=today)=>setEditor(newItem(kind,prefs,date))
 const editPrefs=()=>setEditor(items.find(i=>i.kind==='prefs')??newItem('prefs',prefs))
 const remove=(item:Item)=>{
   const label=item.kind==='coffee'
     ? 'el café del '+new Intl.DateTimeFormat('es-ES',{dateStyle:'medium',timeStyle:'short',timeZone:prefs.timezone}).format(new Date(item.payload.at))
     : 'este registro de '+labels[item.kind].toLowerCase()
   if(confirm('¿Borrar '+label+'? Sus estadísticas se recalcularán.')) void act(()=>removeItem(item),'Registro eliminado.')
 }
 const list=(rows:Item[])=>rows.length?<div className="police-list">{rows.slice(0,limit).map(item=><article key={item.id}><div><small>{item.day&&shortDate(item.day)} · {labels[item.kind]}</small><strong>{item.payload.title||item.payload.name||item.payload.label||item.payload.activity||labels[item.kind]}</strong><span>{item.kind==='study'?duration((item.payload.segments as any[]).filter(s=>s.kind==='study').reduce((n,s)=>n+(Date.parse(s.end)-Date.parse(s.start))/1000,0)):item.kind==='coffee'?item.payload.price===undefined?'Sin precio':`${item.payload.price} €`:item.kind==='result'?`${item.payload.score} / ${item.payload.scale} · ${item.payload.category}`:item.kind==='training'?`${item.payload.minutes} min${item.payload.mark===undefined?'':` · ${item.payload.mark} ${item.payload.unit}`}`:item.kind==='plan'?`${item.payload.minutes} min · ${item.payload.category} · ${{pending:'Pendiente',done:'Hecho',rescheduled:'Reprogramado'}[item.payload.state as string]}`:item.kind==='goal'?`${goalProgress(item,items,prefs,now).toFixed(1)} / ${item.payload.target}${goalProgress(item,items,prefs,now)>=item.payload.target?' · Objetivo conseguido':''}`:item.kind==='priority'?item.payload.done?'Completada':'Pendiente':`Energía actual ${item.payload.energy??'—'}/5 · concentración ${item.payload.focus??'—'}/5 · ánimo ${item.payload.mood??'—'}/5`}</span></div><div className="police-row-actions"><button className="secondary" disabled={busy} onClick={()=>setEditor(item)}>Editar</button><button className="text-button" disabled={busy} onClick={()=>remove(item)}>Borrar</button></div></article>)}{rows.length>limit&&<button className="secondary" onClick={()=>setLimit(n=>n+20)}>Ver más registros</button>}</div>:<p className="police-empty">Todavía no hay registros. Empieza con uno cuando te venga bien.</p>
 const updateTask=(item:Item)=>{void act(()=>saveItem(item,session.user.id,true),'Tarea actualizada.')}
 const taskActions={busy,onEdit:setEditor,onUpdate:updateTask,onRemove:remove}
 const addCoffee=async()=>{
   const item=pendingCoffee.current??newItem('coffee',prefs)
   pendingCoffee.current=item
   if(await act(()=>saveItem(item,session.user.id,false),'Café guardado.')){
     setLastAddedCoffee(item.id)
     pendingCoffee.current=null
   }
 }
 const todayTasks=tasksFor(items,today),doneToday=todayTasks.filter(taskDone).length
 const pendingToday=todayTasks.filter(item=>!taskDone(item))
 const nextTask=pendingToday.find(item=>item.kind==='priority')??pendingToday[0]
 const earlierTasks=items.filter(item=>
   (item.kind==='plan'||item.kind==='priority') && item.day && item.day<today &&
   item.day!==day && !taskDone(item)
 ).sort((a,b)=>a.day!.localeCompare(b.day!))
 const filterEmptyText=taskFilter==='done'?'Todavía no hay tareas completadas para esta fecha.':
   taskFilter==='pending'?'No quedan tareas pendientes para esta fecha.':'No hay tareas para este día.'
 const exit=()=>{if(editor&&!confirm('Hay un formulario abierto. ¿Salir sin guardar sus cambios?'))return;onExit()}
 return <div className="police-panel"><header className="police-top"><span>PLAN Lolo & alexia</span><div className="header-actions">{themeControl}<SectionSwitch police onClick={exit}/></div></header><main className="police-main"><div className="police-title"><h1>Policía Nacional</h1></div>{error&&error!==loadIssue?.message&&<div className="warning" role="alert">{error}</div>}{message&&<p className="police-notice" role="status">{message}</p>}

 {loaded&&session&&timer&&tab!=='today'&&!editor&&<button className="police-active" onClick={()=>{focusTimer.current=true;setTab('today')}}>● Cronómetro {timer.phase==='paused'?'en pausa':'activo'} · Ver sesión</button>}
 {loaded&&loadIssue&&<div className="warning" role="status">{loadIssue.message} Se muestra la última lectura. <button className="text-button" onClick={retry}>Reintentar</button></div>}
 {!loaded?<section className="card police-load-state">
   {loadIssue?<><div role="status"><h2>{loadIssue.message}</h2></div>
     {loadIssue.kind==='session'&&<button className="primary" onClick={()=>account.logout().catch(e=>setError(e.message))}>Volver al inicio de sesión</button>}
     {loadIssue.kind!=='access'&&loadIssue.kind!=='session'&&<button className="primary" onClick={retry}>Reintentar</button>}
     <button className={loadIssue.kind==='access'?'primary':'text-button'} onClick={exit}>Volver a entrenamientos</button>
   </>:<p role="status">Cargando tu panel…</p>}
 </section>:editor?<EntryEditor key={editor.id} item={editor} prefs={prefs} onClose={()=>setEditor(null)} onSave={async item=>{await saveItem(item,session.user.id,items.some(i=>i.id===item.id));await refresh();setMessage('Guardado en tu cuenta.')}}/>:<>
 {tab==='today'&&<>
 <StudyTimer timer={timer} prefs={prefs} nextTask={nextTask?.payload.title} onUpdateBlockedChange={setTimerBlocked} onRefresh={refresh}/>
 <section className="police-hero"><p>{shortDate(today)} · Mi panel</p><h2>Mi avance de hoy</h2><div className="pn-summary"><div><small>Estudio de hoy</small><strong>{duration(summary.day)}</strong><span>Meta: {prefs.dailyHours} h</span></div><div><small>Tareas de hoy</small><strong>{doneToday} / {todayTasks.length}</strong><span>completadas</span></div></div><progress aria-label="Objetivo diario de estudio" value={summary.day} max={Math.max(1,prefs.dailyHours*3600)}/></section><div className="pn-shortcuts"><button onClick={()=>setTab('plan')}><CalendarDays/><strong>Mi agenda</strong><small>Calendario y tareas</small></button><button onClick={()=>setTab('progress')}><ChartNoAxesCombined/><strong>{duration(summary.week)}</strong><small>Estudio esta semana</small></button><button onClick={()=>setTab('coffee')}><Coffee/><strong>{coffee.today} cafés hoy</strong><small>Registrar mi pausa</small></button></div><Goals items={items} prefs={prefs} now={now} onAdd={()=>create('goal')} onEdit={setEditor}/><section className="card"><div className="police-heading"><h2>Mis tareas de hoy</h2><button className="secondary" onClick={()=>create('plan')}>＋ Nueva tarea</button></div><TaskList rows={todayTasks} {...taskActions}/><button className="text-button" onClick={()=>{setSelectedDay(today);setTab('plan')}}>Abrir agenda y pendientes →</button><p className="small-note">Completar tareas no añade horas: registra el estudio con el cronómetro o una sesión manual.</p></section><div className="police-quick"><button className="secondary" onClick={()=>create('study')}>＋ Sesión manual</button><button className="secondary" onClick={()=>setTab('coffee')}>☕ Mis cafés · {coffee.today} hoy</button><button className="secondary" onClick={()=>create('training')}>Registrar entrenamiento</button><button className="secondary" onClick={()=>create('checkin')}>Cómo estoy ahora</button></div><section className="card"><h2>Tu siguiente paso</h2>{prefs.motivation&&<blockquote>{prefs.motivation}</blockquote>}{prefs.examDate&&<p>{Math.max(0,Math.ceil((Date.parse(prefs.examDate+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000))} días hasta tu fecha personal · {shortDate(prefs.examDate)}</p>}{prefs.academyUrl?<a className="primary" href={prefs.academyUrl} target="_blank" rel="noopener noreferrer">Abrir mi academia ↗</a>:<button className="secondary" onClick={editPrefs}>Añadir enlace de mi academia</button>}<p className="small-note">La academia se abre fuera del panel. No guardamos sus credenciales.</p></section></>}
 {tab==='progress'&&<><section className="police-hero"><p>ESTUDIO EFECTIVO</p><h2>{duration(summary.week)}</h2><p>Esta semana · objetivo {prefs.weeklyHours} h</p><progress aria-label="Objetivo semanal" value={summary.week} max={Math.max(1,prefs.weeklyHours*3600)}/></section><div className="police-metrics">{[['Hoy',duration(summary.day)],['Mes',duration(summary.month)],['Total',duration(summary.total)],['Sesiones',summary.sessions],['Media diaria',duration(summary.average)],['Días de estudio',Object.keys(summary.days).length]].map(([label,value])=><section className="card" key={label}><small>{label}</small><strong>{value}</strong></section>)}</div><section className="card"><h2>Una semana con perspectiva</h2><p>{summary.studiedExpectedDays} de {summary.expectedDays} días previstos transcurridos con estudio; {summary.restDays} días de descanso excluidos.</p><p>Semana anterior completa: {duration(summary.previousWeek)}. Esta semana aún puede estar en curso.</p><p className="small-note">Media diaria = tiempo total dividido entre {summary.elapsed} días naturales desde el primer estudio hasta hoy. Las pausas no suman; intervalos solapados cuentan una sola vez. No mide preparación para aprobar.</p><div className="police-chart" aria-label="Estudio de las últimas ocho semanas">{summary.weeks.map(w=><div key={w.start}><span>{duration(w.seconds)}</span><i style={{height:Math.max(3,w.seconds/Math.max(1,...summary.weeks.map(x=>x.seconds))*110)}}/><small>{shortDate(w.start)}</small></div>)}</div><button className="secondary" onClick={editPrefs}>Ajustar objetivos y descansos</button></section><section className="card"><h2>Resultados comparables</h2><button className="secondary" onClick={()=>create('result')}>Añadir resultado de academia</button><Comparisons items={items.filter(i=>i.kind==='result')}/></section><section className="card"><h2>Tu entrenamiento</h2><p>{items.filter(i=>i.kind==='training').length} sesiones registradas.</p><Comparisons items={items.filter(i=>i.kind==='training'&&i.payload.mark!==undefined)}/></section><Goals items={items} prefs={prefs} now={now} onAdd={()=>create('goal')} onEdit={setEditor}/></>}
 {tab==='plan'&&<><PlannerCalendar day={day} today={today} items={items} studyDays={summary.days} onDay={setSelectedDay}/><section className="card"><div className="police-heading"><h2>Tareas · {shortDate(day)}</h2><button className="secondary" onClick={()=>create('plan',day)}>＋ Nueva tarea</button></div><div className="pn-filters" aria-label="Filtrar tareas">{[['all','Todas'],['pending','Pendientes'],['done','Hechas']].map(([id,label])=><button key={id} aria-pressed={taskFilter===id} onClick={()=>setTaskFilter(id)}>{label}</button>)}</div><TaskList rows={tasksFor(items,day).filter(i=>taskFilter==='all'||(taskFilter==='done'?taskDone(i):!taskDone(i)))} emptyText={filterEmptyText} {...taskActions}/><p className="small-note">Para cambiar la fecha, toca Editar. Completar una tarea no añade minutos de estudio.</p></section>{earlierTasks.length>0&&<section className="card"><h2>Pendientes de otros días</h2><p className="small-note">Puedes completarlas o editar su fecha para reorganizarte.</p><TaskList rows={earlierTasks} {...taskActions}/></section>}<section className="card"><details><summary>Actividad registrada · {duration(summary.days[day]??0)} de estudio</summary>{list(items.filter(i=>i.day===day&&['study','training'].includes(i.kind)))}</details></section></>}
 {tab==='coffee'&&<CoffeePanel lastAddedId={lastAddedCoffee} items={items} prefs={prefs} now={now} busy={busy} onAdd={addCoffee} onEdit={setEditor} onRemove={remove}/>}
 {tab==='more'&&<><section className="card"><h2>Historial y correcciones</h2><label>Tipo de registro<select value={history} onChange={e=>{setHistory(e.target.value as Kind);setLimit(20)}}>{Object.entries(labels).filter(([k])=>k!=='prefs').map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label><button className="secondary" onClick={()=>create(history)}>Añadir {labels[history].toLowerCase()}</button>{list(items.filter(i=>i.kind===history).sort((a,b)=>(b.day??'').localeCompare(a.day??'')))}</section><section className="card"><h2>A tu ritmo</h2><button className="secondary full" onClick={editPrefs}>Objetivos, academia y preferencias</button><p className="small-note">Zona horaria: {prefs.timezone}. Semanas de lunes a domingo.</p></section><section className="card"><h2>Tus datos</h2><p>Privados en tu cuenta. Necesitas conexión para confirmar cambios; la sesión se recuerda solo en navegadores donde entres.</p><div className="police-actions"><button className="secondary" onClick={()=>download(JSON.stringify({version:1,exportedAt:new Date().toISOString(),records:items,activeTimer:timer},null,2),'panel-lolo.json')}>Exportar JSON</button><button className="secondary" onClick={()=>download(exportCsv(items),'panel-lolo.csv','text/csv')}>Exportar CSV</button><button className="secondary" disabled={busy} onClick={()=>refresh().catch(e=>setError(e.message))}>Actualizar datos</button></div><button className="text-button" onClick={()=>account.logout().catch(e=>setError(e.message))}>Cerrar sesión</button><p className="small-note">Cierra el acceso a entrenamiento y Policía en este navegador. Panel personal, sin relación oficial con Policía Nacional.</p></section></>}
 </>}</main>{loaded&&session&&!editor&&<nav className="police-nav" aria-label="Panel personal">{([['today','Mi panel',House],['progress','Progreso',ChartNoAxesCombined],['plan','Agenda',CalendarDays],['coffee','Café',Coffee],['more','Más',SlidersHorizontal]] as const).map(([id,label,Icon])=><button key={id} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}><Icon size={20}/>{label}</button>)}</nav>}</div>
}
function Comparisons({items}:{items:Item[]}){
 const grouped:Record<string,Item[]>={};for(const item of items)(grouped[comparableKey(item)]??=[]).push(item)
 return Object.keys(grouped).length?<div className="police-comparisons">{Object.entries(grouped).map(([key,rows])=>{rows.sort((a,b)=>a.day!.localeCompare(b.day!));const value=(i:Item)=>Number(i.kind==='result'?i.payload.score:i.payload.mark),first=value(rows[0]),last=value(rows[rows.length-1]),best=rows[0].kind==='training'&&rows[0].payload.direction==='lower'?Math.min(...rows.map(value)):Math.max(...rows.map(value));return <article key={key}><h3>{key}</h3><p>Primero {first} → último {last} · mejor {best}</p><p className="small-note">{rows.length} registros comparables{rows.length<2?' · añade otro para ver el cambio.':` · diferencia ${last-first>0?'+':''}${Number((last-first).toFixed(2))}`}</p></article>})}</div>:<p className="police-empty">Las tendencias aparecerán cuando registres tus resultados.</p>
}
