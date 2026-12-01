// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AccountProvider, useAccount } from './account'
import { planFromRoutine, type TrainingPlan } from './training-plan'
import type { ProgressLog } from '../types'
import { mergeProgressEdit, progressDraft, progressEntry, ProgressEditConflict } from './progress-entry'
import { workoutDays } from '../data/training'

type Row = {user_id:string; key:string; value:{data:TrainingPlan|ProgressLog}; version:number; updated_at:string}
const db = vi.hoisted(() => ({
  row: null as Row | null,
  loseReply: true,
  commits: 0,
  beforeWrite: undefined as (() => void) | undefined,
}))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {onAuthStateChange: (listener: (event:string, session:unknown) => void) => {
      listener('INITIAL_SESSION', {user:{id:'test-owner'}})
      return {data:{subscription:{unsubscribe(){}}}}
    }},
    from: () => {
      const filters: Record<string, unknown> = {}
      let after=''
      const matches = () => db.row && Object.entries(filters).every(([key,value]) => db.row![key as keyof Row] === value)
      function write(row:Row, insert:boolean) {
        const interleave=db.beforeWrite
        db.beforeWrite=undefined
        interleave?.()
        if (insert && db.row) return {error:{code:'23505'},data:null}
        if (!insert && !matches()) return {error:null,data:[]}
        db.row = structuredClone(row)
        db.commits++
        if (db.loseReply) {
          db.loseReply = false
          return {error:{code:'',message:'response lost'},data:null}
        }
        return {error:null,data:[db.row]}
      }
      const query = {
        eq(column:string,value:unknown) { filters[column] = value; return query },
        retry:()=>query, select: () => query, order: () => query, gt(_column:string,value:string) {after=value;return query},
        limit: () => ({data:matches() && db.row!.key>after ? [db.row] : []}),
        maybeSingle: () => ({data:matches() ? db.row : null}),
        insert: (row:Row) => ({select: () => write(row,true)}),
        update: (row:Row) => {
          const mutation = {eq(column:string,value:unknown) { filters[column] = value; return mutation },select: () => write(row,false)}
          return mutation
        }
      }
      return query
    },
  })
}))

const plan = planFromRoutine(workoutDays[0])
const key = 'training:2026-11-12'
beforeEach(() => { db.row=null; db.loseReply=true; db.commits=0; db.beforeWrite=undefined })
afterEach(cleanup)

async function loseSaveResponse() {
  const {result} = renderHook(() => useAccount(), {wrapper:AccountProvider})
  await waitFor(() => expect(result.current.complete).toBe(true))
  act(() => result.current.set(key,plan))
  await waitFor(() => expect(result.current.error).toMatch(/sincronizar/))
  expect(db.commits).toBe(1)
  return result
}

it.each(['nueva','existente'])('recupera el guardado de una rutina %s tras perder su respuesta', async mode => {
  if (mode==='existente') db.row={user_id:'test-owner',key,value:{data:{...plan,title:'Anterior'}},version:4,updated_at:'2026-11-10T12:00:00Z'}
  const result=await loseSaveResponse()
  await act(() => result.current.flush())
  expect(result.current.error).toBe('')
  expect(db.commits).toBe(1)
  expect(db.row?.version).toBe(mode==='existente' ? 5 : 1)
})

it('respeta un cambio de otro dispositivo entre la respuesta perdida y el reintento',async () => {
  const result=await loseSaveResponse()
  db.row={...db.row!,version:2,value:{data:{...plan,notes:'Desde otro dispositivo'}}}
  await act(async () => { await expect(result.current.flush()).rejects.toThrow('otro dispositivo') })
  expect(db.row.value.data.notes).toBe('Desde otro dispositivo')
  expect(db.commits).toBe(1)
})

it('un ajuste pendiente solo pasa a confirmado tras corroborar la respuesta perdida',async()=>{
  const {result}=renderHook(()=>useAccount(),{wrapper:AccountProvider})
  await waitFor(()=>expect(result.current.complete).toBe(true))
  const note='machineNote:D57C2EC7'
  act(()=>result.current.set(note,'Banco 2'))
  await waitFor(()=>expect(result.current.error).toMatch(/sincronizar/))
  expect(result.current.values[note]).toBe('Banco 2')
  expect(result.current.confirmedValues[note]).toBeUndefined()
  await act(()=>result.current.flush())
  expect(result.current.confirmedValues[note]).toBe('Banco 2')
  expect(db.commits).toBe(1)
})

it('recupera una marca confirmada en el servidor sin repetirla tras perder la respuesta',async()=>{
  const {result}=renderHook(()=>useAccount(),{wrapper:AccountProvider})
  await waitFor(()=>expect(result.current.complete).toBe(true))
  const key='progress:qa', mark={id:'qa',date:'2026-11-12',hipThrustKg:50,hipThrustReps:8,weight:undefined,notes:''}
  act(()=>result.current.set(key,mark))
  await waitFor(()=>expect(result.current.error).toMatch(/sincronizar/))
  expect(result.current.confirmedValues[key]).toBeUndefined()
  db.row=JSON.parse(JSON.stringify(db.row))
  await act(()=>result.current.flush())
  expect(result.current.confirmedValues[key]).toMatchObject({hipThrustKg:50,hipThrustReps:8})
  expect(db.commits).toBe(1)
})

it('confirma primero la escritura interrumpida y luego aplica la siguiente edición local',async () => {
  const result=await loseSaveResponse()
  const newer={...plan,notes:'Segunda elección'}
  act(() => result.current.set(key,newer))
  await act(() => result.current.flush())
  expect(db.row).toMatchObject({version:2,value:{data:newer}})
  expect(db.commits).toBe(2)
})

const progressKey='progress:edited'
const originalMark:ProgressLog={id:'edited',date:'2026-11-30',weight:55,hipThrustKg:45,hipThrustReps:8,notes:''}

async function editAtRevisionOne() {
  db.loseReply=false
  db.row={user_id:'test-owner',key:progressKey,value:{data:originalMark},version:1,updated_at:'2026-11-30T12:00:00Z'}
  const {result}=renderHook(()=>useAccount(),{wrapper:AccountProvider})
  await waitFor(()=>expect(result.current.complete).toBe(true))
  const form={...progressDraft(originalMark),hipThrustKg:'52.5'}
  const submitted=progressEntry(form,originalMark.date)
  const merge=vi.fn((latest:unknown)=>mergeProgressEdit(form,submitted,latest,originalMark.date))
  return {result,merge}
}

function concurrentMark(next:ProgressLog) {
  db.row={...db.row!,version:2,updated_at:'2026-11-30T12:01:00Z',value:{data:next}}
}

it('relee y combina una edición de otro dispositivo entre lectura y escritura',async()=>{
  const {result,merge}=await editAtRevisionOne()
  db.beforeWrite=()=>concurrentMark({...originalMark,weight:57})
  await act(()=>result.current.editConfirmed(progressKey,merge))
  expect(merge).toHaveBeenCalledTimes(2)
  expect(db.commits).toBe(1)
  expect(db.row).toMatchObject({version:3,value:{data:{weight:57,hipThrustKg:52.5,hipThrustReps:8}}})
  expect(result.current.confirmedValues[progressKey]).toEqual(db.row?.value.data)
  expect(result.current.saving).toBe(false)
})

it.each(['rival','eliminación'])('conserva una edición intercalada del mismo campo o su borrado (%s)',async mode=>{
  const {result,merge}=await editAtRevisionOne()
  db.beforeWrite=()=>{if(mode==='rival')concurrentMark({...originalMark,hipThrustKg:50});else db.row=null}
  await act(async()=>{await expect(result.current.editConfirmed(progressKey,merge)).rejects.toBeInstanceOf(ProgressEditConflict)})
  expect(merge).toHaveBeenCalledTimes(2)
  expect(db.commits).toBe(0)
  if(mode==='rival')expect(db.row).toMatchObject({version:2,value:{data:{hipThrustKg:50}}})
  else expect(db.row).toBeNull()
  expect(result.current.saving).toBe(false)
})

it('confirma una edición ya aplicada tras la pérdida de respuesta sin repetirla',async()=>{
  const {result,merge}=await editAtRevisionOne()
  db.loseReply=true
  await act(async()=>{await expect(result.current.editConfirmed(progressKey,merge)).rejects.toThrow('confirmar')})
  await act(()=>result.current.editConfirmed(progressKey,merge))
  expect(db.commits).toBe(1)
  expect(db.row?.version).toBe(2)
  expect(result.current.confirmedValues[progressKey]).toMatchObject({hipThrustKg:52.5})
})
