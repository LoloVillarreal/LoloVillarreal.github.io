import { weightFormat as decimal } from './lib/weight-format'
import { useEffect, useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { parseDate, shortDate, validDate } from './lib/dates'
import './progress-trend.css'

type ChartPoint = { id:string; date:string; value?:number; average?:number; reps?:number; goalStatus?:string; detail?:string }
type ChartProps = { kind:'weight'|'strength'|'exercise'; points:ChartPoint[]; goal?:{kg:number;reps:number}; onDate?:(date:string)=>void; title?:string; unit?:string }
const chartWidth = 320
const chartHeight = 120
const plotInset = 7
const kg = (value:number) => decimal.format(value)+' kg'
const fullDate = new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',year:'numeric'})

export default function ProgressChart({kind,points,goal,onDate,title,unit='kg'}:ChartProps) {
  const caption = useId()
  const [selectedId,setSelectedId] = useState<string>()
  const [markerCue,setMarkerCue] = useState<string>()
  useEffect(()=>{
    if(markerCue===undefined)return
    const timer=window.setTimeout(()=>setMarkerCue(id=>id===markerCue?undefined:id),300)
    return ()=>window.clearTimeout(timer)
  },[markerCue])
  const rows = useMemo(() => points.flatMap(point => {
    if (!validDate(point.date) || point.value === undefined || !Number.isFinite(point.value) || point.value < 0) return []
    return [{ ...point, value:point.value, day:Date.parse(point.date+'T00:00:00Z') }]
  }).sort((a,b)=>a.day-b.day),[points])
  if (!rows.length) return <p>La gráfica aparecerá cuando guardes una marca.</p>

  const first = rows[0], last = rows[rows.length-1]
  const selected = rows.find(row=>row.id === selectedId) ?? last
  const index = rows.indexOf(selected)
  let min = first.value, max = first.value
  for (const point of rows) {
    const average = point.average !== undefined && Number.isFinite(point.average) ? point.average : point.value
    min = Math.min(min,point.value,average)
    max = Math.max(max,point.value,average)
  }
  if(goal){min=Math.min(min,goal.kg);max=Math.max(max,goal.kg)}
  const pad = Math.max(.5,(max-min)*.12)
  const low = Math.max(0,min-pad), high = max+pad
  const x = (day:number) => last.day===first.day ? chartWidth/2 :
    plotInset + (chartWidth-2*plotInset)*(day-first.day)/(last.day-first.day)
  const y = (value:number) => plotInset + (chartHeight-2*plotInset)*(high-value)/(high-low)
  const line = rows.map(row=>x(row.day)+','+y(row.value)).join(' ')
  const averageLine = kind==='weight' ? rows.flatMap(row=>row.average!==undefined && Number.isFinite(row.average) ? [x(row.day)+','+y(row.average)] : []).join(' ') : ''
  const name = title ?? (kind==='strength'?'Carga de hip thrust':'Peso corporal')
  const measure = (value:number) => `${decimal.format(value)} ${unit}`
  function selectPoint(id:string) {
    if(id===selected.id)return
    setSelectedId(id)
    setMarkerCue(id)
  }
  function pick(clientX:number,clientY:number,bounds:DOMRect) {
    if (!bounds.width || !bounds.height) return
    const targetX = chartWidth*(clientX-bounds.left)/bounds.width
    const targetY = chartHeight*(clientY-bounds.top)/bounds.height
    let nearest = first
    for (const row of rows) {
      const dx = Math.abs(x(row.day)-targetX)
      const bestDx = Math.abs(x(nearest.day)-targetX)
      if (dx < bestDx || (dx === bestDx && Math.abs(y(row.value)-targetY) <= Math.abs(y(nearest.value)-targetY))) nearest=row
    }
    selectPoint(nearest.id)
  }
  return <figure className="progress-trend" aria-labelledby={caption}>
    <figcaption id={caption}>{name}{goal&&<span>Meta · {kg(goal.kg)} × {goal.reps}</span>}{averageLine && <span><i aria-hidden="true"/> Media de 3 registros</span>}</figcaption>
    <div className="trend-chart-area">
      <div className="trend-scale" aria-hidden="true"><span>{measure(high)}</span><span>{measure(low)}</span></div>
      <svg viewBox={'0 0 '+chartWidth+' '+chartHeight} preserveAspectRatio="none" role="img"
        aria-label={name+' en el tiempo. Usa los botones de fecha para consultar cada registro.'}
        onClick={event=>pick(event.clientX,event.clientY,event.currentTarget.getBoundingClientRect())}>
        {[plotInset,chartHeight/2,chartHeight-plotInset].map(level=><line key={level} className="trend-gridline" x1="0" x2={chartWidth} y1={level} y2={level}/>)}
        {goal&&<line className="trend-goal" x1="0" x2={chartWidth} y1={y(goal.kg)} y2={y(goal.kg)}/>}
        <polyline className="trend-values" points={line}/>
        {averageLine&&<polyline className="trend-mean" points={averageLine}/>}
        {rows.length<=28&&rows.map(row=>row!==selected&&<circle key={row.id} className="trend-marker trend-marker-rest" cx={x(row.day)} cy={y(row.value)} r="2.5"/>)}
        <line className="trend-marker-line" x1={x(selected.day)} x2={x(selected.day)} y1={plotInset} y2={chartHeight-plotInset}/>
        {selected.id===markerCue&&<circle key={selected.id} className="trend-marker-cue" cx={x(selected.day)} cy={y(selected.value)} r="6" aria-hidden="true"/>}
        <circle className="trend-marker" cx={x(selected.day)} cy={y(selected.value)} r="4"/>
      </svg>
    </div>
    <div className="trend-date-range" aria-hidden="true"><span>{shortDate(first.date)}</span>{last.date!==first.date&&<span>{shortDate(last.date)}</span>}</div>
    <div className="trend-point-selector">
      <button type="button" aria-label="Registro anterior" disabled={index===0} onClick={()=>selectPoint(rows[index-1].id)}><ChevronLeft size={18} aria-hidden="true"/></button>
      <div aria-live="polite" aria-atomic="true">
        <time dateTime={selected.date}>{fullDate.format(parseDate(selected.date))}</time>
        <strong>{measure(selected.value)}{selected.reps!==undefined&&` × ${selected.reps} reps`}</strong>
        {selected.detail&&<small>{selected.detail}</small>}
        {kind==='weight'&&selected.average!==undefined&&Number.isFinite(selected.average)&&<small>Media · {kg(selected.average)}</small>}
      </div>
      <button type="button" aria-label="Registro siguiente" disabled={index===rows.length-1} onClick={()=>selectPoint(rows[index+1].id)}><ChevronRight size={18} aria-hidden="true"/></button>
    </div>
    {goal&&<p className="small-note trend-goal-difference">{selected.goalStatus??(selected.value<goal.kg?`${kg(goal.kg-selected.value)} hasta la carga objetivo.`:selected.reps===undefined?'Carga alcanzada. Faltan las repeticiones de esta serie.':selected.reps<goal.reps?`${goal.reps-selected.reps} ${(goal.reps-selected.reps)===1?'repetición':'repeticiones'} para la meta con esta carga.`:'Esta serie alcanza tu meta.')}</p>}
    {onDate&&<button type="button" className="text-button trend-open-date" onClick={()=>onDate(selected.date)}>Ver sesión del {shortDate(selected.date)}</button>}
  </figure>
}
