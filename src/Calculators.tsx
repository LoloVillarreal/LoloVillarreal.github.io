import { useEffect, useRef, useState } from 'react'
import { useAccount } from './lib/account'
import { bmi, carbsForCalories, macroCalories, maintenanceRange, mifflin } from './lib/calculations'
import { applyCalculatorChanges, calculatorFields, emptyCalculator, keepCalculatorChanges, mergeCalculatorChanges, readCalculatorChanges, type CalculatorChanges } from './lib/calculator-profile'
import type { CalculatorProfile } from './types'

const format=(value:number,digits=0)=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:digits}).format(value)
const links = ['Edad','Altura (cm)','Peso para el cálculo (kg)','Calorías de referencia','Proteína de referencia (g)','Grasas de referencia (g)'] as const
const numericFields = ['age','height','weight','calories','protein','fat'] as const
const activities = [[1.2,'Sedentaria'],[1.375,'Ligera'],[1.55,'Moderada'],[1.725,'Alta']] as const

function Metric({label,value,description}:{label:string;value:string;description:string}){
  return <article className="metric"><p>{label}</p><strong>{value}</strong><small>{description}</small></article>
}

export function Calculators({hideSensitive=false}:{hideSensitive?:boolean}){
  const account=useAccount()
  const owner=account.session?.user.id??''
  return <CalculatorForm key={owner} owner={owner} hideSensitive={hideSensitive}/>
}

function CalculatorForm({owner,hideSensitive}:{owner:string;hideSensitive:boolean}){
  const account=useAccount()
  const [revealed,setRevealed]=useState(false)
  const [online,setOnline]=useState(()=>navigator.onLine)
  const [changes,setChanges]=useState(()=>readCalculatorChanges(owner))
  const latestChanges=useRef(changes)
  const [saving,setSaving]=useState(false)
  const inFlight=useRef(false)
  const [error,setError]=useState('')
  const saved=account.confirmedValues?.calculator as CalculatorProfile|undefined
  const profile={...emptyCalculator,...saved}
  const v=applyCalculatorChanges(profile,changes)
  const dirty=Object.keys(changes).length>0
  const masked=hideSensitive&&!revealed
  const canSave=Boolean(owner&&account.complete&&online&&!masked)
  const hasSavedValues=Boolean(saved)

  function updateChanges(next:CalculatorChanges){
    latestChanges.current=next
    setChanges(next)
    keepCalculatorChanges(owner,next)
  }
  useEffect(()=>{
    const sync=()=>setOnline(navigator.onLine)
    window.addEventListener('online',sync)
    window.addEventListener('offline',sync)
    return()=>{window.removeEventListener('online',sync);window.removeEventListener('offline',sync)}
  },[])
  useEffect(()=>{setRevealed(false)},[hideSensitive])

  async function save(){
    const submitted=latestChanges.current
    if(!canSave||inFlight.current||!Object.keys(submitted).length)return
    inFlight.current=true
    setError('')
    setSaving(true)
    try{
      await account.editConfirmed('calculator',latest=>mergeCalculatorChanges(latest,submitted))
      const remaining={...latestChanges.current}
      for(const field of calculatorFields){
        const sent=submitted[field]
        const pending=remaining[field]
        if(!sent||!pending)continue
        if(sent.value===pending.value)delete remaining[field]
        else remaining[field]={...pending,base:sent.value}
      }
      updateChanges(remaining)
    }catch(cause){
      setError(cause instanceof Error?cause.message:'No se pudo guardar en tu cuenta. Puedes reintentarlo.')
    }finally{
      inFlight.current=false
      setSaving(false)
    }
  }
  const saveRef=useRef(save)
  saveRef.current=save
  useEffect(()=>{
    if(!canSave||!dirty||saving||error||account.saving)return
    const timeout=window.setTimeout(()=>void saveRef.current(),500)
    return()=>window.clearTimeout(timeout)
  },[canSave,changes,dirty,saving,error,account.saving])

  const setField=<K extends keyof CalculatorProfile>(field:K,value:CalculatorProfile[K])=>{
    const draft=latestChanges.current
    const base=draft[field]?.base??profile[field]
    const next={...draft,[field]:{base,value}}
    if(value===base&&!inFlight.current)delete next[field]
    updateChanges(next)
    setError('')
  }

  if(masked)return <section className="card">
    <h2>IMC, energía y macros</h2>
    <p>Tu ajuste de privacidad mantiene ocultas las medidas que guardas en la calculadora.</p>
    <button className="secondary" type="button" onClick={()=>setRevealed(true)}>Mostrar datos para calcular</button>
  </section>

  const validBody=[v.age,v.height,v.weight].every(x=>x!==''&&Number.isFinite(+x)&&+x>0)
  const validMacros=[v.calories,v.protein,v.fat].every(x=>x!==''&&Number.isFinite(+x)&&+x>=0)&&+v.calories>0
  const basal=validBody?mifflin({weightKg:+v.weight,heightCm:+v.height,age:+v.age,sex:v.sex}):0
  const maint=maintenanceRange(basal,v.activity)
  const carbs=validMacros?carbsForCalories(+v.calories,+v.protein,+v.fat):0
  const incompatible=validMacros&&+v.protein*4+ +v.fat*9>+v.calories
  const input=(i:number)=>{
    const field=numericFields[i]
    return <label key={field}>{links[i]}<input type="number" inputMode="decimal" min={i<4?1:0} step="any"
      value={v[field]} onChange={event=>setField(field,event.target.value)}/></label>
  }
  const status=saving?'Guardando en tu cuenta…':dirty?'Pendiente de sincronizar en este dispositivo.'
    :account.complete ? hasSavedValues?'Valores confirmados en tu cuenta.':'Los valores se guardarán en tu cuenta al editarlos.'
    :account.loading?'Cargando valores guardados…':'Calculadora disponible. Conéctate para cargar o guardar valores.'
  return <>
    <section className="card calculator-sync" aria-label="Guardado de la calculadora">
      <p role="status">{status}</p>
      {error&&<p role="alert" className="small-note">{error}</p>}
      <div className="button-row">
        {error&&canSave&&<button type="button" className="secondary" disabled={saving||account.saving} onClick={()=>void save()}>Reintentar guardado</button>}
        {!account.complete&&!account.loading&&online&&<button type="button" className="secondary" onClick={()=>account.refresh().catch(()=>setError('No se pudo cargar tu cuenta. Vuelve a intentarlo.'))}>Cargar valores de mi cuenta</button>}
        {dirty&&error&&<button type="button" className="text-button" onClick={()=>{updateChanges({});setError('');void account.refresh().catch(()=>{})}}>Descartar cambios pendientes</button>}
        {hideSensitive&&<button className="text-button" type="button" onClick={()=>setRevealed(false)}>Volver a ocultar</button>}
      </div>
    </section>
    <section className="card">
      <h2>IMC y energía estimada</h2>
      <div className="form-grid">{[0,1,2].map(input)}
        <label>Fórmula<select value={v.sex} onChange={event=>setField('sex',event.target.value as CalculatorProfile['sex'])}><option value="female">Mifflin mujer</option><option value="male">Mifflin hombre</option></select></label>
        <label>Actividad<select value={v.activity} onChange={event=>setField('activity',+event.target.value)}>{activities.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      {validBody?<div className="result-grid">
        <Metric label="IMC" value={format(bmi(+v.weight,+v.height),1)} description="Estimación a partir del peso y la altura"/>
        <Metric label="Metabolismo basal" value={format(basal)+' kcal'} description="Estimación de energía en reposo"/>
        <Metric label="Mantenimiento estimado" value={format(maint.low)+'–'+format(maint.high)} description="kcal/día · rango orientativo"/>
      </div>:<p className="empty">Introduce edad, altura y peso positivos para ver la estimación.</p>}
      <p className="source-note">Estimaciones poblacionales para consulta.</p>
    </section>
    <section className="card">
      <h2>Distribución de macronutrientes</h2>
      <div className="form-grid">{[3,4,5].map(input)}</div>
      {incompatible?<p className="warning">Proteína y grasas ya superan las calorías introducidas. Revisa la combinación.</p>
        :validMacros?<div className="result-callout"><strong>{format(+v.protein)} g proteína · {format(+v.fat)} g grasas · {format(carbs)} g carbohidratos</strong><span>Suma de {format(macroCalories(+v.protein,carbs,+v.fat))} kcal</span></div>
        :<p className="empty">Completa los tres campos para ver la distribución.</p>}
    </section>
  </>
}
