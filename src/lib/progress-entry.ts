import type { ProgressDraft, ProgressLog } from '../types'
import { isoDate, validDate } from './dates'

export const emptyProgress=(date=isoDate()):ProgressDraft=>({newDay:true,id:crypto.randomUUID(),date,weight:'',waist:'',hip:'',hipThrustKg:'',hipThrustReps:'',energy:'',sleep:'',notes:'',photo:''})
export function progressDraft(log: ProgressLog): ProgressDraft {
  const {id,date,notes,weight,waist,hip,hipThrustKg,hipThrustReps,energy,sleep}=log
  return {
    id,date,notes,photo:'',weight:String(weight??''),waist:String(waist??''),hip:String(hip??''),
    hipThrustKg:String(hipThrustKg??''),hipThrustReps:String(hipThrustReps??''),energy:energy??'',sleep:String(sleep??''),
    base:{id,date,notes,weight,waist,hip,hipThrustKg,hipThrustReps,energy,sleep},
  }
}
const numeric=(value:string|undefined)=>value?.trim()?Number(value.trim().replace(',','.')):undefined
export function progressEntry(form:ProgressDraft,today=isoDate()):ProgressLog{
  if(!validDate(form.date)||form.date>today)throw Error('Elige una fecha válida, hoy o un día anterior.')
  const weight=numeric(form.weight),waist=numeric(form.waist),hip=numeric(form.hip),hipThrustKg=numeric(form.hipThrustKg),hipThrustReps=numeric(form.hipThrustReps),sleep=numeric(form.sleep)
  if([weight,waist,hip,hipThrustKg,hipThrustReps,sleep].some(v=>v!==undefined&&(!Number.isFinite(v)||v<0)))throw Error('Revisa las cantidades: usa números positivos, con coma o punto decimal.')
  if([weight,waist,hip].some(v=>v===0))throw Error('El peso y las medidas deben ser mayores que cero. Deja el campo vacío si no lo has medido.')
  if(hipThrustReps!==undefined&&(hipThrustKg===undefined||!Number.isInteger(hipThrustReps)||hipThrustReps<1))throw Error('Añade la carga de hip thrust y un número entero de repeticiones mayor que cero.')
  if(sleep!==undefined&&sleep>24)throw Error('Las horas dormidas deben estar entre 0 y 24.')
  const energy=form.energy===''?undefined:form.energy
  if(energy!==undefined&&(!Number.isInteger(energy)||energy<1||energy>5))throw Error('Elige cómo te has sentido de energía, del 1 al 5.')
  if([weight,waist,hip,hipThrustKg,sleep,energy].every(v=>v===undefined)&&!form.notes.trim())throw Error('Añade al menos un dato o una nota antes de guardar.')
  return {id:form.id,date:form.date,weight,waist,hip,hipThrustKg,hipThrustReps,energy,sleep,notes:form.notes.trim()}
}

const progressFields = ['weight','waist','hip','hipThrustKg','hipThrustReps','energy','sleep','notes'] as const
type ProgressField = typeof progressFields[number]
const labels: Record<ProgressField, string> = {
  weight:'peso corporal',waist:'cintura',hip:'cadera',hipThrustKg:'carga de hip thrust',
  hipThrustReps:'repeticiones de hip thrust',energy:'energía',sleep:'sueño',notes:'nota',
}

export class ProgressEditConflict extends Error {
  constructor(message:string, readonly latest?:ProgressLog, readonly fields:ProgressField[] = []) { super(message) }
}

export function mergeProgressEdit(form:ProgressDraft, submitted:ProgressLog, latest:unknown, today=isoDate()): ProgressLog {
  if (latest === undefined && !form.base) return submitted
  // Two devices may create the same day offline, each with a different measurement.
  const base:ProgressLog|undefined=form.base ?? (form.newDay ? {id:submitted.id,date:submitted.date,notes:''} : undefined)
  if (!latest || typeof latest !== 'object' || !('id' in latest) || latest.id !== submitted.id ||
      !('date' in latest) || (latest.date !== submitted.date && (!base || latest.date !== base.date)) || !('notes' in latest) || typeof latest.notes !== 'string') {
    throw new ProgressEditConflict('El registro de este día cambió o se eliminó. Tu borrador sigue disponible.')
  }
  const current = latest as ProgressLog
  if (!base) {
    if (progressFields.every(field => current[field] === submitted[field])) return current
    const fields = progressFields.filter(field => current[field] !== submitted[field])
    throw new ProgressEditConflict('Ya existe una versión de este día. Revisa las diferencias antes de guardar tu borrador.', current, fields)
  }
  const changes = progressFields.filter(field => submitted[field] !== base[field])
  const conflicts = changes.filter(field => current[field] !== base[field] && current[field] !== submitted[field])
  const seriesFields = ['hipThrustKg', 'hipThrustReps'] as const
  if (seriesFields.some(field => changes.includes(field)) && seriesFields.some(field => current[field] !== base[field] && current[field] !== submitted[field])) {
    for (const field of seriesFields) if (!conflicts.includes(field)) conflicts.push(field)
  }
  if (conflicts.length) throw new ProgressEditConflict('Hay cambios en otro dispositivo (' + conflicts.map(field => labels[field]).join(', ') + ').',current,conflicts)
  if (current.date===submitted.date && changes.every(field => current[field] === submitted[field])) return current
  const merged = {...current, date:submitted.date, ...Object.fromEntries(changes.map(field => [field,submitted[field]]))}
  progressEntry(progressDraft(merged), today)
  return merged
}

// Keep edits to unrelated fields while the person chooses which conflicting values to keep.
export function resolveProgressEdit(form:ProgressDraft, conflict:ProgressEditConflict, keepMine:boolean):ProgressDraft {
  if (!conflict.latest) return form
  const remote = progressDraft(conflict.latest)
  const base = form.base ? progressDraft(form.base) : form.newDay ? emptyProgress(form.date) : undefined
  const changes = progressFields.filter(field => (conflict.fields.includes(field) ? keepMine : !base || form[field] !== base[field]))
  return {...remote, ...Object.fromEntries(changes.map(field => [field,form[field]]))}
}
