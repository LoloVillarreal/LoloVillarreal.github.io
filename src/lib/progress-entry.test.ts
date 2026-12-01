import { describe, expect, it } from 'vitest'
import { emptyProgress, progressDraft, progressEntry, mergeProgressEdit, resolveProgressEdit, ProgressEditConflict } from './progress-entry'

describe('registro de progreso sin datos inventados',()=>{
  it('guarda solo un peso y acepta coma decimal sin añadir sueño ni energía',()=>{
    const form={...emptyProgress('2026-10-20'),weight:' 54,5 '}
    expect(progressEntry(form,'2026-10-20')).toMatchObject({weight:54.5,energy:undefined,sleep:undefined})
  })
  it('permite bienestar o notas por separado y rechaza un registro vacío',()=>{
    const form=emptyProgress('2026-10-20')
    expect(()=>progressEntry(form,'2026-10-20')).toThrow('al menos un dato')
    expect(progressEntry({...form,energy:1},'2026-10-20').sleep).toBeUndefined()
    expect(progressEntry({...form,notes:' Día tranquilo '},'2026-10-20').notes).toBe('Día tranquilo')
  })
  it('edita el mismo registro sin perder medidas no modificadas ni duplicar su id',()=>{
    const original={id:'existing',date:'2026-10-19',weight:55,waist:65,energy:4,sleep:7,notes:'anterior'}
    const changed=progressEntry({...progressDraft(original),hipThrustKg:'60',hipThrustReps:'10'},'2026-10-20')
    expect(changed).toMatchObject({...original,hipThrustKg:60,hipThrustReps:10})
  })
  it('distingue valores vacíos de cero y valida fechas, sueño y repeticiones',()=>{
    const form={...emptyProgress('2026-10-20'),hipThrustKg:'0'}
    expect(progressEntry(form,'2026-10-20').hipThrustKg).toBe(0)
    for(const patch of [{weight:'0'},{weight:'abc'},{date:'2026-10-21'},{date:'2026-02-30'},{sleep:'25'},{hipThrustReps:'1.5'},{hipThrustKg:'',hipThrustReps:'10'}])expect(()=>progressEntry({...form,...patch},'2026-10-20')).toThrow()
  })
})


it('recupera un borrador entre dispositivos, detecta revisiones y trata un envío ya aplicado como idempotente',()=>{
  const base={id:'f',date:'2026-11-30',weight:55,notes:'',hipThrustKg:45,hipThrustReps:8}
  const draft=JSON.parse(JSON.stringify({...progressDraft(base),hipThrustKg:'52.5'}))
  const entry=progressEntry(draft,base.date)
  expect(mergeProgressEdit(draft,entry,{...base,weight:57},base.date)).toMatchObject({weight:57,hipThrustKg:52.5,hipThrustReps:8})
  const committed={...base,weight:57,hipThrustKg:52.5}
  expect(mergeProgressEdit(draft,entry,committed,base.date)).toBe(committed)
  // Repetitions and load reference the same physical set, even when two editors changed separate inputs.
  const otherSet={...base,weight:57,hipThrustReps:12}
  try {mergeProgressEdit(draft,entry,otherSet,base.date);throw Error('Se esperaba un conflicto')} catch(error) {
    expect(error).toBeInstanceOf(ProgressEditConflict)
    const resolved=resolveProgressEdit(draft,error as ProgressEditConflict,true)
    expect(resolved.weight).toBe('57')
    expect(resolved.hipThrustReps).toBe('8')
    expect(mergeProgressEdit(resolved,progressEntry(resolved,base.date),otherSet,base.date)).toMatchObject({hipThrustKg:52.5,hipThrustReps:8,weight:57})
  }
  expect(()=>mergeProgressEdit(draft,entry,undefined,base.date)).toThrow('eliminó')
  const {base:_,...legacy}=draft
  expect(()=>mergeProgressEdit(legacy,entry,otherSet,base.date)).toThrow('Revisa las diferencias')
})

it('corrige una fecha futura importada manteniendo el registro original y sus medidas',()=>{
  const original={id:'importado',date:'2027-01-01',weight:76,notes:'Importación'}
  const form={...progressDraft(original),date:'2026-12-01'}
  const submitted=progressEntry(form,'2026-12-01')
  expect(mergeProgressEdit(form,submitted,original,'2026-12-01')).toEqual({...original,date:'2026-12-01'})
})

it('dos registros nuevos de la misma fecha se combinan si cada uno anotó campos distintos',()=>{
  const date='2026-11-30', id='day-'+date
  const draft={...emptyProgress(date),id,notes:'Hoy',hipThrustKg:'52.5',hipThrustReps:'8'}
  const first={id,date,notes:'',weight:57}
  const submit=progressEntry(draft,date)
  expect(mergeProgressEdit(draft,submit,first,date)).toMatchObject({weight:57,hipThrustKg:52.5,notes:'Hoy'})
  const concurrent={...first,hipThrustKg:45,hipThrustReps:9}
  try{mergeProgressEdit(draft,submit,concurrent,date);throw Error('Falta el conflicto')}catch(error){
    expect(error).toBeInstanceOf(ProgressEditConflict)
    const resolved=resolveProgressEdit(draft,error as ProgressEditConflict,false)
    expect(progressEntry(resolved,date)).toMatchObject({hipThrustKg:45,hipThrustReps:9,weight:57,notes:'Hoy'})
  }
})
