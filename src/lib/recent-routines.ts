import { exerciseById } from './exercise-library'
import { parseDate } from './dates'
import { trainingEntryValid, type TrainingPlan } from './training-plan'

export function recentStrengthRoutines(confirmed:Record<string,unknown>, date:string, today:string) {
  const routines:{date:string;plan:TrainingPlan}[]=[]
  if(parseDate(date).getDay()===3)return routines
  const signatures=new Set<string>()
  const keys=Object.keys(confirmed).filter(key=>key.startsWith('training:')&&key<'training:'+date&&key<='training:'+today).sort().reverse()
  for(const key of keys){
    const plan=confirmed[key]
    if(!trainingEntryValid(key,plan)||plan.type!=='strength'||!plan.exercises.length)continue
    const signature=JSON.stringify(plan.exercises.map(item=>[
      exerciseById.get(item.exerciseId)?.hevyId,item.sets,...item.reps,item.rest
    ]))
    if(signatures.has(signature))continue
    signatures.add(signature)
    routines.push({date:key.slice('training:'.length),plan})
    if(routines.length===3)break
  }
  return routines
}

export function copyStrengthRoutine(source:TrainingPlan):TrainingPlan {
  return {
    type:'strength',title:source.title,notes:'',cardio:{activity:'Caminata',minutes:35},
    exercises:source.exercises.map(item=>({...item,reps:[...item.reps]}))
  }
}
