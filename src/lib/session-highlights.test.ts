import { describe, expect, it } from 'vitest'
import type { Attendance } from './attendance'
import { sessionLoadHighlights } from './session-highlights'

function session(date: string, kg: number, id = 'D57C2EC7', perSide = false): Attendance {
  return { date, title:'Sesión de prueba', type:'strength', completedAt:date+'T12:00:00Z',
    exerciseNames:['Ejercicio de prueba'], performedSets:[{ exerciseIndex:0, hevyId:id, unit:'reps',
      ...(perSide && { perSide:true }), sets:[{ number:1, kg, amount:8 }] }] }
}
const history = (...days: Attendance[]) => Object.fromEntries(days.map(day=>['attendance:'+day.date,day]))

describe('marcas al terminar el entrenamiento', () => {
  it('compara la carga con todo el historial anterior confirmado del mismo ejercicio y lado', () => {
    const current = session('2026-11-30', 55)
    const result = sessionLoadHighlights(current, history(session('2026-11-02',50),session('2026-11-09',42.5),
      session('2026-11-16',70,'D57C2EC7',true),current,session('2026-12-01',90)))
    expect(result.get(0)?.previous).toMatchObject({ date:'2026-11-02', kg:50 })
    expect(result.get(0)?.current.kg).toBe(55)
  })
  it('destaca solo la mejor serie del día si hay dos grupos de la misma variante', () => {
    const day=session('2026-11-30',55)
    day.exerciseNames!.push('Mismo ejercicio retirado')
    day.performedSets!.push({...day.performedSets![0],exerciseIndex:1,replaced:true,sets:[{number:1,kg:60,amount:6}]})
    const marks=sessionLoadHighlights(day,history(session('2026-11-23',50)))
    expect([...marks.keys()]).toEqual([1])
    expect(marks.get(1)?.current.kg).toBe(60)
  })
  it('no celebra el primer dato, una igualdad ni una cuenta con historial incompleto', () => {
    const day=session('2026-11-30',55)
    expect(sessionLoadHighlights(day,{}).size).toBe(0)
    expect(sessionLoadHighlights(day,history(session('2026-11-23',55))).size).toBe(0)
    expect(sessionLoadHighlights(day).size).toBe(0)
  })
  it('en una máquina asistida el progreso es usar menos ayuda', () => {
    const earlier=history(session('2026-11-23',25,'E9E4089F'))
    expect(sessionLoadHighlights(session('2026-11-30',20,'E9E4089F'),earlier).get(0)?.current.assisted).toBe(true)
    expect(sessionLoadHighlights(session('2026-11-30',30,'E9E4089F'),earlier).size).toBe(0)
  })
})


it('requiere kilos y repeticiones en la misma serie al comparar ambos entrenamientos',()=>{
  const before=session('2026-11-23',50),now=session('2026-11-30',55)
  delete now.performedSets![0].sets[0].amount
  expect(sessionLoadHighlights(now,history(before)).size).toBe(0)
  now.performedSets![0].sets.push({number:2,kg:52.5,amount:6})
  expect(sessionLoadHighlights(now,history(before)).get(0)?.current.kg).toBe(52.5)
  delete before.performedSets![0].sets[0].amount
  expect(sessionLoadHighlights(now,history(before)).size).toBe(0)
})

it('conserva las repeticiones reales de la serie en un récord a igual carga',()=>{
  const before=session('2026-11-23',50),now=session('2026-11-30',50)
  before.performedSets![0].sets[0].amount=3
  now.performedSets![0].sets.push({number:2,kg:50,amount:10},{number:3,kg:45,amount:15})
  expect(sessionLoadHighlights(now,history(before)).get(0)).toMatchObject({previous:{kg:50,reps:3},current:{kg:50,reps:10}})
})
