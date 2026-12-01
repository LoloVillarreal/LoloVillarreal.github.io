import type { CalculatorProfile } from '../types'

export const emptyCalculator: CalculatorProfile = {
  age:'', height:'', weight:'', activity:1.55, sex:'female', calories:'', protein:'', fat:'',
}
type Field = keyof CalculatorProfile
type FieldValue = CalculatorProfile[Field]
export type CalculatorChanges = Partial<Record<Field,{base:FieldValue; value:FieldValue}>>
export const calculatorFields = Object.keys(emptyCalculator) as Field[]

export function applyCalculatorChanges(profile:CalculatorProfile, changes:CalculatorChanges):CalculatorProfile {
  return {...profile,...Object.fromEntries(calculatorFields.flatMap(key=>changes[key] ? [[key,changes[key].value]] : []))}
}

export function mergeCalculatorChanges(latest:unknown, changes:CalculatorChanges):CalculatorProfile {
  const profile={...emptyCalculator,...(latest && typeof latest==='object' ? latest : {})}
  for(const field of calculatorFields){
    const changed=changes[field]
    if(changed && profile[field]!==changed.base && profile[field]!==changed.value){
      throw new Error('Un valor de la calculadora cambió en otro dispositivo. Revisa los cambios pendientes antes de sustituirlo.')
    }
  }
  return applyCalculatorChanges(profile,changes)
}

const storageKey=(owner:string)=>'la-calculator-pending:'+owner
export function readCalculatorChanges(owner:string):CalculatorChanges {
  if(!owner)return {}
  try{
    const draft=JSON.parse(sessionStorage.getItem(storageKey(owner))??'{}') as CalculatorChanges
    return Object.fromEntries(calculatorFields.flatMap(field=>{
      const change=draft?.[field]
      const valid=(value:unknown)=>field==='sex' ? value==='female'||value==='male'
        : field==='activity' ? typeof value==='number'&&Number.isFinite(value)
        : typeof value==='string'&&value.length<=64
      return change && valid(change.base) && valid(change.value) ? [[field,change]] : []
    }))
  }catch{return {}}
}
export function keepCalculatorChanges(owner:string,changes:CalculatorChanges) {
  if(!owner)return
  try{
    if(Object.keys(changes).length)sessionStorage.setItem(storageKey(owner),JSON.stringify(changes))
    else sessionStorage.removeItem(storageKey(owner))
  }catch{ /* The current page still holds the draft. */ }
}
