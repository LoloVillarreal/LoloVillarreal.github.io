import { supabase as policeClient } from '../lib/account'
import { type Item, validateItem } from './model'
export { supabase as policeClient } from '../lib/account'
const panelMessages = {
  access: 'Esta cuenta no tiene acceso al panel.',
  session: 'Tu sesión necesita renovarse.',
  connection: 'Sin conexión con el panel.',
  records: 'Hay un registro que necesita revisión.',
  service: 'No se pudo cargar el panel.',
}
export class PanelReadError extends Error {
  constructor(readonly kind:keyof typeof panelMessages){ super(panelMessages[kind]) }
}
export function panelReadError(cause:unknown,status?:number){
  if(cause instanceof PanelReadError)return cause
  if(status===401)return new PanelReadError('session')
  if(status===403)return new PanelReadError('access')
  if(status===0 || navigator.onLine===false || cause instanceof TypeError || (cause instanceof Error && cause.name==='AuthRetryableFetchError'))return new PanelReadError('connection')
  return new PanelReadError('service')
}
export async function readPanel(){
  const {data:{session},error}=await policeClient.auth.getSession()
  if(error)throw panelReadError(error,error.status)
  if(!session)throw new PanelReadError('session')
  const user=session.user
  const member=await policeClient.from('police_members').select('alias').eq('user_id',user.id).maybeSingle().retry(false)
  if(member.error)throw panelReadError(member.error,member.status)
  if(!member.data)throw new PanelReadError('access')
  const [timer,first]=await Promise.all([
    policeClient.from('police_timers').select('*').maybeSingle().retry(false),
    policeClient.from('police_records').select('id,kind,day,payload,version').order('id').range(0,499).retry(false)
  ])
  if(timer.error)throw panelReadError(timer.error,timer.status)
  const items:Item[]=[]
  let page=0,result=first
  for(;;){
    if(result.error)throw panelReadError(result.error,result.status)
    for(const item of result.data){
      if(!validateItem(item as Item))throw new PanelReadError('records')
      items.push(item as Item)
    }
    if(result.data.length<500)break
    page++
    result=await policeClient.from('police_records').select('id,kind,day,payload,version').order('id').range(page*500,page*500+499).retry(false)
  }
  return {items,timer:timer.data,userId:user.id}
}
export async function saveItem(item:Item,userId:string,existing:boolean){
  if(!validateItem(item))throw Error('Revisa los campos y las fechas: no se permite registrar actividad futura.')
  const next={...item,user_id:userId,version:existing?item.version+1:1,updated_at:new Date().toISOString()}
  const result=existing?await policeClient.from('police_records').update(next).eq('id',item.id).eq('version',item.version).select('id').maybeSingle():await policeClient.from('police_records').insert(next).select('id').single()
  if(result.error||!result.data){const check=await policeClient.from('police_records').select('*').eq('id',item.id).maybeSingle();if(check.data&&check.data.version===next.version&&check.data.day===next.day&&check.data.kind===next.kind&&JSON.stringify(sort(check.data.payload))===JSON.stringify(sort(item.payload)))return;throw Error(result.error?.message??'El registro cambió en otro dispositivo. Actualiza antes de editarlo.')}
}
function sort(value:any):any{return Array.isArray(value)?value.map(sort):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sort(value[key])])):value}
export async function removeItem(item:Item){const result=await policeClient.from('police_records').delete().eq('id',item.id).eq('version',item.version).select('id');if(result.error)throw result.error;if(!result.data.length){const check=await policeClient.from('police_records').select('id').eq('id',item.id).maybeSingle();if(check.error||check.data)throw Error('El registro cambió. Actualiza antes de borrarlo.')}}
