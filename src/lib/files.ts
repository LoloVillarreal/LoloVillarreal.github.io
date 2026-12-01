import type { Backup, ProgressLog, WorkoutLog } from '../types'
import { attendanceFromValues } from './attendance'

export function download(content:string,name:string,type='application/json'){
  const url=URL.createObjectURL(new Blob([content],{type}))
  const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

const csvCell=(value:unknown)=>{
  const raw=String(value??'')
  const safe=typeof value==='string'&&/^[\s]*[=+@-]|^[\t\r\n]/.test(value)?"'"+raw:raw
  return `"${safe.replace(/"/g,'""')}"`
}
const csv=(rows:unknown[][])=>'\ufeff'+rows.map(row=>Array.from({length:rows[0].length},(_,index)=>csvCell(row[index])).join(';')).join('\r\n')

export function progressCsv(logs:ProgressLog[]){
  const rows=[['Fecha','Peso kg','Cintura cm','Cadera cm','Hip thrust kg','Hip thrust repeticiones','Energía percibida del día 1-5','Horas dormidas la noche anterior','Notas'],...logs.map(x=>[x.date,x.weight,x.waist,x.hip,x.hipThrustKg,x.hipThrustReps,x.energy,x.sleep,x.notes])]
  return csv(rows)
}
export function workoutsCsv(logs:WorkoutLog[]){
  const rows=[['Fecha','Sesión','Ejercicio','Serie','Tipo','Peso kg','Reps','Segundos','RIR','Completada'],...logs.flatMap(x=>x.sets.map(s=>[x.date,x.workoutTitle,x.exerciseName,s.set,s.kind,s.weight,s.reps,s.seconds,s.rir,s.done]))]
  return csv(rows)
}
export function attendanceCsv(values:Record<string,unknown>){
  const rows:unknown[][]=[['Fecha','Sesión','Tipo','Duración s','Ejercicio','Serie','Peso kg','Cantidad','Unidad','Por lado','Retirado de la rutina']]
  for(const entry of attendanceFromValues(values)){
    const session=[entry.date,entry.title,entry.type==='strength'?'Fuerza':'Cardio',entry.durationSeconds]
    if(!entry.exerciseNames?.length){rows.push(session);continue}
    const groups=new Map(entry.performedSets?.map(group=>[group.exerciseIndex,group]))
    entry.exerciseNames.forEach((name,index)=>{
      const group=groups.get(index)
      if(!group){rows.push([...session,name]);return}
      for(const set of group.sets){
        rows.push([...session,name,set.number,set.kg,set.amount,
          {reps:'repeticiones',seconds:'segundos',meters:'metros'}[group.unit],
          group.perSide?'Sí':'No',group.replaced?'Sí':'No'])
      }
    })
  }
  return csv(rows)
}
export const backupJson=(data:Backup)=>JSON.stringify(data,null,2)
