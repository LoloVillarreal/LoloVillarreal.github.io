import { useEffect, useRef, useState } from 'react'
import { useAccount } from './lib/account'
import { attendanceEntryValid, createAttendance, type Attendance } from './lib/attendance'
import { download } from './lib/files'
import { elapsedSeconds, formatSessionDuration, type GuidePosition } from './lib/guide-position'
import { parseDate } from './lib/dates'
import { workoutForDate } from './lib/training-plan'

function SessionDetails({receipt}:{receipt:Attendance}) {
  return <div>
    <p>{receipt.title}{receipt.durationSeconds!==undefined&&' · '+formatSessionDuration(receipt.durationSeconds)}</p>
    <ul>{receipt.exerciseNames?.map((name,index)=>{
      const group=receipt.performedSets?.find(item=>item.exerciseIndex===index)
      return <li key={index}><strong>{name}</strong>{group&&<ul>{group.sets.map(row=><li key={row.number}>
        Serie {row.number} · {[row.kg!==undefined?`${row.kg.toLocaleString('es')} kg`:null,
          row.amount!==undefined?`${row.amount} ${group.unit==='reps'?'reps':group.unit==='seconds'?'s':'m'}${group.perSide?' por lado':''}`:null].filter(Boolean).join(' · ')}
      </li>)}</ul>}</li>
    })}</ul>
  </div>
}

export function SessionRecovery({bookmark,receipt,discard}:{bookmark:GuidePosition;receipt:Attendance;discard:()=>void}){
  const [confirming,setConfirming]=useState(false)
  const [exported,setExported]=useState(false)
  const [error,setError]=useState('')
  const day=workoutForDate(bookmark.date,bookmark.plan)
  const fallback={...day,title:'Borrador de este dispositivo',type:'strength' as const,exercises:[]}
  const local=bookmark.submission??createAttendance(bookmark.date,bookmark.plan?day:fallback,
    {durationSeconds:elapsedSeconds(bookmark.clock)??undefined,setLog:bookmark.setLog,cardioActivity:bookmark.plan?.cardio.activity})
  const date=new Intl.DateTimeFormat('es-ES',{dateStyle:'long'}).format(parseDate(bookmark.date))
  function exportCopy(){
    try{
      download(JSON.stringify({fecha:bookmark.date,borrador:local,registroEnLaCuenta:receipt},null,2),'entrenamientos-'+bookmark.date+'.json')
      setExported(true);setError('')
    }catch{setError('No se pudo descargar la copia. Tus series siguen en este dispositivo.')}
  }
  return <section className="card session-recovery" aria-label="Revisar el borrador">
    <h2>Hay dos entrenamientos del {date}</h2>
    <p>Tu cuenta ya tiene un registro para esta fecha. Conservamos aquí las series de este dispositivo para que puedas compararlas.</p>
    <details open><summary>Borrador de este dispositivo</summary><SessionDetails receipt={local}/></details>
    <details><summary>Registro guardado en tu cuenta</summary><SessionDetails receipt={receipt}/></details>
    <button className="secondary full" onClick={exportCopy}>Descargar una copia de ambos</button>
    {exported&&<p role="status">Copia preparada para descargar.</p>}
    {error&&<p role="alert">{error}</p>}
    {!confirming?<button className="text-button" onClick={()=>setConfirming(true)}>Descartar borrador de este dispositivo</button>:<div role="group" aria-label="Confirmar descarte">
      <p>Se eliminarán el tiempo y las series del borrador local. El registro de tu cuenta se conservará.</p>
      <button className="secondary" onClick={()=>setConfirming(false)}>Conservar borrador</button>
      <button className="text-button" onClick={discard}>Confirmar descarte local</button>
    </div>}
  </section>
}


export function PendingSessionSummary({receipt,onContinue}:{receipt:Attendance;onContinue:()=>void}){
  const account=useAccount(),key='attendance:'+receipt.date
  const [online,setOnline]=useState(navigator.onLine),[sending,setSending]=useState(false),[error,setError]=useState('')
  const alive=useRef(false),busy=useRef(false)
  const queued=account.values[key]!==undefined && !account.confirmedValues[key]
  useEffect(()=>{
    alive.current=true
    const connection=()=>setOnline(navigator.onLine)
    window.addEventListener('online',connection);window.addEventListener('offline',connection)
    return ()=>{alive.current=false;window.removeEventListener('online',connection);window.removeEventListener('offline',connection)}
  },[])
  async function send(){
    if(!online||busy.current||account.saving)return
    busy.current=true;setSending(true);setError('')
    try{
      // Reading the current revision also handles a lost acknowledgement and a different workout from another device.
      // Return the existing row unchanged so the caller can compare the two receipts.
      await account.editConfirmed(key,latest=>{
        if(latest===undefined)return receipt
        if(!attendanceEntryValid(key,latest))throw Error('Registro ilegible')
        return latest
      })
    }catch{if(alive.current)setError('El resumen sigue en este dispositivo. Revisa la conexión y vuelve a intentar el envío.')}
    finally{busy.current=false;if(alive.current)setSending(false)}
  }
  return <section className="card session-recovery" aria-label="Resumen pendiente">
    <p className="day-date">{new Intl.DateTimeFormat('es-ES',{dateStyle:'long'}).format(parseDate(receipt.date))}</p>
    <h2>Resumen pendiente</h2>
    <p role="status">{sending||account.saving?'Confirmando el resumen en tu cuenta…':online?'El entrenamiento terminó. Envía el resumen para verlo en tu calendario y en Progreso.':'Tu resumen está en este dispositivo. Envíalo cuando recuperes la conexión.'}</p>
    <SessionDetails receipt={receipt}/>
    <button className="primary full" disabled={!online||sending||account.saving} onClick={send}>Enviar resumen a mi cuenta</button>
    {!queued&&<button className="text-button" disabled={sending||account.saving} onClick={onContinue}>Seguir entrenando</button>}
    {account.error?.includes('otro dispositivo')&&<button className="secondary full" disabled={!online||sending||account.saving} onClick={()=>account.discardAndReload().catch(()=>setError('No se pudo cargar el registro de tu cuenta.'))}>Comparar con el registro de mi cuenta</button>}
    {error&&<p role="alert">{error}</p>}
  </section>
}
