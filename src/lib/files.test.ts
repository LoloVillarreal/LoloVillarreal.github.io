import { expect, it } from 'vitest'
import { attendanceCsv } from './files'

it('exporta tanto las series retiradas como los entrenamientos sin detalle',()=>{
  const text=attendanceCsv({
    'attendance:2026-11-30':{date:'2026-11-30',title:'=Rutina',completedAt:'2026-11-30T12:00:00Z',type:'strength',
      exerciseNames:['Peso muerto','Plancha'],durationSeconds:180,
      performedSets:[{exerciseIndex:0,unit:'reps',sets:[{number:1,kg:52.5,amount:8}]},
        {exerciseIndex:1,replaced:true,unit:'seconds',sets:[{number:1,amount:20}]}]},
    'attendance:2026-12-01':{date:'2026-12-01',title:'Cardio',type:'cardio',completedAt:'2026-12-01T10:00:00Z'},
    'training:2026-12-03':{title:'Solo un plan'},
  })
  expect(text).toContain('"\'=Rutina";"Fuerza";"180";"Peso muerto";"1";"52.5";"8";"repeticiones";"No";"No"')
  expect(text).toContain('"Plancha";"1";"";"20";"segundos";"No";"Sí"')
  expect(text).toContain('"2026-12-01";"Cardio";"Cardio"')
  expect(text).not.toContain('Solo un plan')
  expect(text.split('\r\n').map(line=>line.split(';').length)).toEqual([11,11,11,11])
})
