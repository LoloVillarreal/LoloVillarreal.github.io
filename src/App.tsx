import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { canCloseConfirmed, useGuidePosition, workoutClockKey, type GuidePosition } from './lib/guide-position'
import { trainingEntryValid } from './lib/training-plan'
import { selectRestSession } from './lib/rest-clock'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { ArrowLeft, Check, Dumbbell, Home, RefreshCw, Wrench, Settings, TrendingUp, WifiOff } from 'lucide-react'
import { getAll, defaultSettings } from './lib/db'
import { StorageProvider, useStorage, useStored } from './lib/storage'
import { AccountPanel, AccountProvider, useAccount } from './lib/account'
import { isoDate } from './lib/dates'
import { defaultNavigation, readNavigation, sameDestination, saveNavigation, type FitnessNavigation } from './lib/fitness-navigation'
import { backupJson, download } from './lib/files'
import { currentTheme } from './lib/appearance'
import { ThemeControl } from './Appearance'
import { WorkoutScreenAwake } from './WorkoutScreenAwake'
import { toolTitle } from './lib/tool-titles'
import { HomeScreen, TrainingScreen, MoreScreen } from './screens'
import { initialBarSetup } from './lib/gym-tools'
import { ExerciseWeightProvider } from './ExerciseWeight'
import { RememberedGifShelf, SavedRoutineGifs } from './SavedRoutineGifs'
import { useGymSettings } from './GymInventory'
import { latestHipMark } from './lib/gym-inventory'
import SectionSwitch from './SectionSwitch'
import { pendingWorkout, WorkoutReturn } from './WorkoutReturn'
import './access.css'
import './main-dock.css'
import type { AppSettings, CardioLog, Exercise, NavSection, ProgressLog, WorkoutLog } from './types'

const ToolsScreen = lazy(()=>import('./ToolsScreen'))
const BarbellCalculator = lazy(()=>import('./BarbellCalculator'))
const ProgressScreen = lazy(()=>import('./ProgressScreen').then(module=>({default:module.ProgressScreen})))
const loadingCalculator = <p role="status">Abriendo la calculadora…</p>
const GymPreview=lazy(()=>import('./GymPreview'))
const PolicePanel=lazy(()=>import('./police/PolicePanel'))
const dockSections = [
  ['training','Entrenos',Dumbbell], ['progress','Progreso',TrendingUp],
  ['home','Inicio',Home], ['nutrition','Herramientas',Wrench], ['more','Ajustes',Settings],
] as const
const fitnessTitles = {home:'Inicio',training:'Entrenamientos',nutrition:'Herramientas',progress:'Tu progreso',more:'Ajustes'}

function App(){return <StorageProvider><AccountProvider><Workspace/></AccountProvider></StorageProvider>}

function Workspace(){
  const [route,setRoute]=useState(location.hash)
  const police=route==='#police'
  useEffect(()=>{const change=()=>setRoute(location.hash);window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change)},[])
  const storage=useStorage()
  const account=useAccount()
  const gym=useGymSettings()
  useLayoutEffect(()=>{
    if(account.session || !account.loading)selectRestSession(account.session?.user ?? null)
  },[account.session,account.loading])
  const [barSetup,setBarSetup]=useState(initialBarSetup)
  useEffect(()=>{setBarSetup(initialBarSetup())},[account.session?.user.id])
  const [navigation,setNavigation]=useState(()=>readNavigation(history.state)?.screen??defaultNavigation())
  const navigationRef=useRef(navigation)
  navigationRef.current=navigation
  const historyPosition=useRef(readNavigation(history.state)?.position??0)
  const pendingHistoryReturn=useRef<number>()
  const [libraryQuery,setLibraryQuery]=useState('')
  useEffect(()=>setLibraryQuery(''),[account.session?.user.id])
  function changeNavigation(next:FitnessNavigation,replace=false){
    if(location.hash!=='#police'&&location.hash!=='#prueba-gimnasio'){
      const same=sameDestination(navigationRef.current,next)
      if(!replace&&!same)historyPosition.current++
      saveNavigation(history,{position:historyPosition.current,screen:next},replace||same)
    }
    navigationRef.current=next
    setNavigation(next)
  }
  const hipMark=useMemo(()=>account.complete ? latestHipMark(account.confirmedValues,navigation.day) : undefined,[account.complete,account.confirmedValues,navigation.day])
  const [homeVisit,setHomeVisit]=useState(0)
  const [keyboardHeight,setKeyboardHeight]=useState<number>()
  useEffect(()=>{
    const viewport=window.visualViewport
    if(!viewport)return
    const update=()=>{
      const editing=document.activeElement?.matches('input, textarea, [contenteditable=true]')
      setKeyboardHeight(editing && viewport.scale===1 && window.innerHeight-viewport.height>120 ? viewport.height : undefined)
    }
    viewport.addEventListener('resize',update)
    document.addEventListener('focusin',update)
    document.addEventListener('focusout',update)
    return ()=>{
      viewport.removeEventListener('resize',update)
      document.removeEventListener('focusin',update)
      document.removeEventListener('focusout',update)
    }
  },[])
  const [settings,saveSettings]=useStored<AppSettings>('settings',defaultSettings)
  const [checks]=useStored<Record<string,boolean>>('mealChecks',{})
  const [workoutLogs,setWorkoutLogs]=useState<WorkoutLog[]>([])
  const [cardioLogs,setCardioLogs]=useState<CardioLog[]>([])
  const [progressLogs,setProgressLogs]=useState<ProgressLog[]>([])
  const [loadError,setLoadError]=useState(false)
  const [online,setOnline]=useState(navigator.onLine)
  const [limitedData,setLimitedData]=useState(false)
  useEffect(()=>{
    const network=(navigator as Navigator & {connection?:EventTarget & {saveData?:boolean;effectiveType?:string}}).connection
    if(!network)return
    const update=()=>setLimitedData(Boolean(network.saveData || ['slow-2g','2g','3g'].includes(network.effectiveType??'')))
    update()
    network.addEventListener('change',update)
    return ()=>network.removeEventListener('change',update)
  },[])
  const [toast,notify]=useState('')
  const [trainingDirty,setTrainingDirty]=useState(false)
  const [exerciseHistory,setExerciseHistory]=useState<Exercise>()
  const [arrival,setArrival]=useState<'left'|'right'>()
  const [progressIntent,setProgressIntent]=useState<'strength'>()
  const {reader,bookmark,setReader:changeReader,finish,pause,resume,updateSet,completeSet,rememberPlan,rememberSubmission}=useGuidePosition(account.session?.user.id)
  const [initialPreview,setInitialPreview]=useState<GuidePosition|null>(null)
  const activeDate=bookmark?.date
  const localSessionSaved=Boolean(activeDate&&canCloseConfirmed(bookmark,account.confirmedValues['attendance:'+activeDate]))
  useEffect(()=>{
    if(bookmark&&localSessionSaved&&!account.saving)finish(bookmark.date,bookmark.clock?.startedAt??null,account.confirmedValues['attendance:'+bookmark.date])
  },[bookmark,localSessionSaved,account.saving,account.confirmedValues,finish])
  useEffect(()=>{
    if(!readNavigation(history.state)&&!location.hash){
      saveNavigation(history,{position:historyPosition.current,screen:navigationRef.current},true)
    }
    const restore=(event:PopStateEvent)=>{
      if(location.hash==='#police'||location.hash==='#prueba-gimnasio')return
      const entry=readNavigation(event.state)
      if(!entry)return
      const from=historyPosition.current
      if(pendingHistoryReturn.current===entry.position){
        pendingHistoryReturn.current=undefined
        return
      }
      if(trainingDirty&&!sameDestination(navigationRef.current,entry.screen)&&!confirm('¿Salir de esta pantalla y descartar los cambios de la rutina?')){
        if(from!==entry.position){
          pendingHistoryReturn.current=from
          history.go(from-entry.position)
        }
        return
      }
      historyPosition.current=entry.position
      setExerciseHistory(undefined)
      setProgressIntent(undefined)
      setInitialPreview(null)
      setArrival(entry.position>from?'right':'left')
      const next={...entry.screen,day:isoDate()}
      navigationRef.current=next
      setNavigation(next)
    }
    window.addEventListener('popstate',restore)
    return()=>window.removeEventListener('popstate',restore)
  },[trainingDirty])
  const [registration,setRegistration]=useState<ServiceWorkerRegistration>()
  const [policeUpdateBlocked,setPoliceUpdateBlocked]=useState(false)
  const [cacheReady,setCacheReady]=useState(false)
  const [cacheError,setCacheError]=useState(false)
  const {needRefresh:[needRefresh],updateServiceWorker}=useRegisterSW({
    onRegisteredSW(_url,registration){setRegistration(registration)},
    onOfflineReady(){setCacheReady(true)},
    onRegisterError(){setCacheError(true)}
  })
  useEffect(()=>{
    if(!registration)return
    let mounted=true
    void navigator.serviceWorker.ready.then(active=>{
      if(mounted && active.active)setCacheReady(true)
    })
    return ()=>{mounted=false}
  },[registration])
  useEffect(()=>{
    if(!registration)return
    const check=()=>{if(navigator.onLine&&document.visibilityState==='visible')void registration.update().catch(()=>{})}
    check()
    const interval=window.setInterval(check,60000)
    window.addEventListener('focus',check);window.addEventListener('online',check)
    return()=>{clearInterval(interval);window.removeEventListener('focus',check);window.removeEventListener('online',check)}
  },[registration])
  const reload=async()=>{
    const [w,c,p]=await Promise.all([getAll<WorkoutLog>('workoutLogs'),getAll<CardioLog>('cardioLogs'),getAll<ProgressLog>('progressLogs')])
    setWorkoutLogs(w);setCardioLogs(c);setProgressLogs(p);setLoadError(false)
  }
  useEffect(()=>{void reload().catch(()=>setLoadError(true))},[])
  const theme=currentTheme(settings)
  useEffect(()=>{
    document.documentElement.classList.toggle('dark',theme==='dark');document.documentElement.classList.toggle('glass',theme==='glass')
    document.documentElement.dataset.theme=theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='glass'?'#f5f7fd':theme==='dark'?'#18231f':'#f7f4ec')
  },[theme])
  useEffect(()=>{document.getElementById('fitness-scroll')?.scrollTo(0,0)},[navigation.section])
  useEffect(()=>{
    const sync=()=>{setOnline(navigator.onLine);const day=isoDate();if(day!==navigationRef.current.day&&!trainingDirty){const v=navigationRef.current;changeNavigation(activeDate?{...v,day,nutritionDate:day}:{...v,day,section:'home',trainingDate:day,nutritionDate:day},true)}}
    const dayTick=window.setInterval(sync,30000)
    window.addEventListener('online',sync);window.addEventListener('offline',sync);window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync)
    sync()
    return()=>{clearInterval(dayTick);window.removeEventListener('online',sync);window.removeEventListener('offline',sync);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync)}
  },[navigation.day,trainingDirty,activeDate])
  useEffect(()=>{if(toast){const id=setTimeout(()=>notify(''),4500);return()=>clearTimeout(id)}},[toast])
  const go=(section:NavSection,date?:string,tab?:'calc'|'tips'|'settings',tool='')=>{
    if(trainingDirty&&(section==='home'||section!==navigation.section||(date&&date!==navigation.trainingDate)||(tab&&tab!==navigation.tab))&&!confirm('Hay cambios sin guardar en tu rutina. ¿Quieres salir y descartarlos?'))return false
    const destination = tab === 'calc' ? 'nutrition' : section
    if (destination !== navigation.section) {
      const currentIndex = dockSections.findIndex(([id]) => id === navigation.section)
      const nextIndex = dockSections.findIndex(([id]) => id === destination)
      setArrival(nextIndex > currentIndex ? 'right' : 'left')
    }
    setExerciseHistory(undefined)
    setProgressIntent(undefined)
    setInitialPreview(null)
    if(section==='training'&&reader&&date===reader.date)changeReader(null)
    changeNavigation({...navigationRef.current,section:destination,tool:tab==='calc'?'calc':tool,...(date?{trainingDate:date}:{}),...(tab?{tab:tab==='calc'?'settings':tab}:{})})
    return true
  }
  const setReader=(position:GuidePosition|null,expectedStartedAt?:number|null)=>{
    if(position && activeDate && !localSessionSaved && position.date!==activeDate) {
      notify('Hay un entrenamiento pendiente. Ábrelo para finalizarlo o cancelarlo.')
      return
    }
    if(!position){changeReader(null,expectedStartedAt);return}
    const key='training:'+position.date
    const plan=account.values[key]??bookmark?.plan
    const confirmed=account.confirmedValues[key]
    changeReader({
      ...position,
      exerciseId:position.exerciseId??(trainingEntryValid(key,plan)?plan.exercises[position.index]?.exerciseId:undefined),
      ...(trainingEntryValid(key,confirmed)&&confirmed.type!=='recovery'&&{plan:confirmed}),
    },expectedStartedAt)
  }
  const startTraining=(date:string,index=0)=>{
    const pending=pendingWorkout(bookmark,account.values,isoDate(),account.confirmedValues,account.complete)
    if(pending?.date===date&&(pending.conflict||pending.awaiting)){go('training',date);return}
    const plan=account.values['training:'+date]
    const consultation=trainingEntryValid('training:'+date,plan) && plan.type==='recovery'
    if(!go('training',date))return
    if(consultation){setInitialPreview({date,index});return}
    if(bookmark?.date===date && bookmark.clock?.runningSince===null)resume(date)
    setReader({date,index})
  }
  const emergencyCopy=()=>download(backupJson({schemaVersion:2,exportedAt:new Date().toISOString(),workoutLogs,cardioLogs,progressLogs,mealChecks:checks,settings,localState:storage.values}),'plan-la-recuperacion.json')
  const themeControl=<ThemeControl theme={theme} onChange={next=>saveSettings(v=>({...v,theme:next,darkMode:next==='dark'}))}/>
  const economize=!online||limitedData||undefined
  if(!account.session)return <div className="access-shell" data-economize={economize}><header><Koala/><div><p className="brand-signature"><b>Plan</b> Lolo &amp; alexia</p><h1>{route==='#prueba-gimnasio'?'Práctica de gimnasio':'Tu espacio personal'}</h1></div>{themeControl}</header><RememberedGifShelf online={online}/><AccountPanel practice={route==='#prueba-gimnasio'}/></div>
  const blockedUpdate=trainingDirty||policeUpdateBlocked||storage.saving||account.saving||!!storage.error||!!account.error
  const serviceNotice=<>
    {!online&&<div className="offline-banner"><WifiOff size={16}/>Sin conexión. Para guardar en tu cuenta necesitas internet.</div>}
    {needRefresh&&<div className="update-banner" role="status"><RefreshCw size={18}/>
      <span>{blockedUpdate?'Actualización disponible. Termina de editar y guardar para aplicarla.':'Nueva versión disponible'}</span>
      <button disabled={blockedUpdate} onClick={async()=>{
        try{await storage.flush();await account.flush();await updateServiceWorker(true)}
        catch{notify('No se pudo actualizar. Revisa el guardado y vuelve a intentarlo.')}
      }}>Actualizar</button>
    </div>}
  </>
  const exerciseCalculator={
    calculator:<Suspense fallback={loadingCalculator}><BarbellCalculator setup={barSetup} setSetup={setBarSetup} gym={gym}/></Suspense>,
    hipMark,
    prepareHip:(load?:number)=>{
      const bar=gym.saved?.hipBar
      if(!bar&&load===undefined)return
      setBarSetup(s=>({...s,...(bar?{barId:bar.id,barWeights:{...s.barWeights,[bar.id]:String(bar.kg).replace('.',',')}}:{}),
        ...(load===undefined?{}:{target:String(load).replace('.',','),manual:false})}))
    },
  }
  if(route==='#prueba-gimnasio')return <ExerciseWeightProvider value={exerciseCalculator}><Suspense fallback={<div className="splash">Abriendo la guía…</div>}><GymPreview key={account.session.user.id} userId={account.session.user.id} onExit={()=>{setNavigation(v=>({...v,section:'home'}));location.hash=''}}/></Suspense></ExerciseWeightProvider>
  if(police)return <>{toast&&<p className="toast" role="status">{toast}</p>}<Suspense fallback={<div className="splash">Abriendo tu panel…</div>}><PolicePanel key={account.session.user.id} themeControl={themeControl} serviceNotice={serviceNotice} keyboardHeight={keyboardHeight} onUpdateBlockedChange={setPoliceUpdateBlocked} onExit={()=>{setNavigation(v=>({...v,section:'training'}));location.hash=''}}/></Suspense></>
  const legacyCalc=navigation.section==='more'&&navigation.tab==='calc'
  const section=legacyCalc?'nutrition':navigation.section
  const tool=section==='nutrition'?(legacyCalc?'calc':navigation.tool??''):''
  const closeTool=()=>changeNavigation({...navigationRef.current,section:'nutrition',tool:'',tab:'settings'})
  const activeWorkout=pendingWorkout(bookmark,account.values,isoDate(),account.confirmedValues,account.complete)
  const workoutScreenOpen=section==='training' && reader?.date===navigation.trainingDate &&
    !!activeWorkout && !activeWorkout.conflict && !activeWorkout.awaiting && activeWorkout.clock?.runningSince!=null
  const floatingWorkout=section==='home'||section==='training'&&activeWorkout?.date===navigation.trainingDate?null:activeWorkout
  const cacheMessage=cacheReady?'Guía disponible sin conexión':cacheError||!('serviceWorker' in navigator)?'Guía disponible con conexión':'Preparando la guía para usarla sin conexión…'
  return <WorkoutScreenAwake enabled={settings.keepWorkoutScreenOn===true} inWorkout={workoutScreenOpen}
    onChange={enabled=>saveSettings(value=>({...value,keepWorkoutScreenOn:enabled}))}>
    <ExerciseWeightProvider value={exerciseCalculator}><div className="fitness-viewport" data-economize={economize} data-section={section} style={keyboardHeight ? {height:keyboardHeight} : undefined}>
    <div id="fitness-scroll"><div className="app-shell">
    {serviceNotice}
    {section==='more'&&loadError&&<div className="save-state" role="status">
      <span>El archivo de la versión anterior está temporalmente inaccesible.</span>
      <button onClick={()=>void reload().catch(()=>setLoadError(true))}>Reintentar archivo antiguo</button>
    </div>}
    <header className="topbar" data-context={tool?true:undefined}>
      <div className="header-actions">{tool?<button type="button" className="icon-button" aria-label="Todas las herramientas" onClick={closeTool}><ArrowLeft aria-hidden="true"/></button>:themeControl}</div>
      <div className="brand">
        <div className="brand-signature"><Koala/><b>Plan</b> Lolo &amp; alexia</div>
        <h1 id="fitness-page-title" tabIndex={tool?-1:undefined}>{tool?toolTitle(tool):fitnessTitles[section]}</h1>
      </div>
      <div className="header-actions">{tool?themeControl:<SectionSwitch onClick={async()=>{if(trainingDirty&&!confirm('¿Salir sin guardar los cambios de la rutina?'))return;try{await account.flush();location.hash='#police'}catch{notify('Guarda los cambios pendientes antes de cambiar de apartado.')}}}/>}</div></header>
    {(section==='more'||storage.error||storage.saving||(!cacheReady&&section==='home')) && <div className={`save-state ${storage.error?'failed':''}`} role="status" aria-live="polite">{storage.error?<><span>{storage.error}</span><button onClick={()=>void storage.refresh().then(()=>storage.flush()).catch(()=>{})}>Reintentar</button><button onClick={emergencyCopy}>Exportar cambios</button></>:<><Check size={14}/>{storage.saving?'Guardando preferencia…':cacheMessage}</>}</div>}
    <main key={section} className={`workspace workspace--${section}`} aria-labelledby="fitness-page-title" data-arrival={arrival} tabIndex={-1}>
      {section==='training'&&(!reader||!online||!account.values['training:'+reader.date])&&<SavedRoutineGifs key={account.session.user.id} userId={account.session.user.id}/>}
      {section==='home'&&<HomeScreen key={homeVisit} onDirtyChange={setTrainingDirty} go={go} reader={bookmark} startTraining={startTraining}
        onOpenPlates={()=>go('nutrition',undefined,undefined,'plates')}
        onStrength={()=>{if(go('progress'))setProgressIntent('strength')}}/>}
      {section==='training'&&<TrainingScreen date={navigation.trainingDate} setDate={date=>{setInitialPreview(null);changeNavigation({...navigationRef.current,trainingDate:date},true)}} notify={notify} reader={reader} bookmark={bookmark} setReader={setReader} initialPreview={initialPreview} pause={pause} resume={resume} updateSet={updateSet} completeSet={completeSet} rememberPlan={rememberPlan} rememberSubmission={rememberSubmission} onExerciseHistory={exercise=>{if(go('progress'))setExerciseHistory(exercise)}} discard={finish} finish={finish} onDirtyChange={setTrainingDirty}/>}
      {section==='nutrition'&&<Suspense fallback={<p role="status">Abriendo las herramientas…</p>}><ToolsScreen notify={notify} tool={tool} embeddedHeader={!!tool} hideSensitive={settings.hideSensitive} libraryQuery={libraryQuery} onLibraryQuery={setLibraryQuery} workout={bookmark&&activeWorkout&&!activeWorkout.conflict&&!activeWorkout.awaiting?workoutClockKey(bookmark):undefined}
        barCalculator={<BarbellCalculator setup={barSetup} setSetup={setBarSetup} gym={gym}/>}
        setTool={tool=>changeNavigation({...navigationRef.current,section:'nutrition',tool,tab:'settings'})}/></Suspense>}
      {section==='progress'&&<Suspense fallback={<p role="status">Abriendo tu progreso…</p>}><ProgressScreen initialExercise={exerciseHistory} initialCapture={progressIntent} hide={settings.hideSensitive} notify={notify} onTraining={(date=isoDate())=>go('training',date)}/></Suspense>}
      {section==='more'&&<MoreScreen tab={navigation.tab} setTab={tab=>{if(tab==='calc')go('nutrition',undefined,'calc');else changeNavigation({...navigationRef.current,tab})}} settings={settings} saveSettings={saveSettings} legacyAvailable={workoutLogs.length+cardioLogs.length+progressLogs.length>0||Object.keys(checks).length>0} notify={notify}/>}
    </main>
    </div></div>
    {toast&&<div className="toast" role="status">{toast}</div>}
    {floatingWorkout&&<WorkoutReturn workout={floatingWorkout} typing={keyboardHeight!==undefined}
      onResume={()=>startTraining(floatingWorkout.date,floatingWorkout.index)}/>}
    <nav className="bottom-nav main-dock" aria-label="Navegación principal" hidden={keyboardHeight!==undefined}>
      {dockSections.map(([id,label,Icon])=>
        <button key={id} type="button" aria-label={label} className={id==='home'?'dock-home':undefined}
          aria-current={id===section?'page':undefined}
          onClick={event=>{
            if(!go(id,undefined,id==='more'?'settings':undefined))return
            if(id==='home'){
              setHomeVisit(previous=>previous+1)
              document.getElementById('fitness-scroll')?.scrollTo(0,0)
            }
            if(event.detail===0)requestAnimationFrame(()=>document.querySelector<HTMLElement>('#fitness-scroll main')?.focus({preventScroll:true}))
          }}>
          <span className="dock-glyph"><Icon aria-hidden="true"/></span>
          <span className="dock-label" aria-hidden="true">{label}</span>
        </button>
      )}
      <span className="dock-current" aria-hidden="true">{dockSections.find(([id])=>id===section)?.[1]}</span>
    </nav>
  </div></ExerciseWeightProvider></WorkoutScreenAwake>
}

function Koala(){return <img className="koala-logo" src="./plan-la-koala.png" alt="Koala L&A" width="64" height="64"/>}
export default App
