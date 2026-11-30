import ExercisePhoto from './ExercisePhoto'
import { ArrowDown, ArrowUp, ChevronDown, Menu, Replace, Trash2 } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { exerciseImage, exerciseUnit } from './lib/exercise-library'
import type { Exercise } from './types'
import type { PlannedExercise } from './lib/training-plan'

type RowProps={exercise:Exercise;item:PlannedExercise;current?:boolean}

export function ExerciseRowContent({exercise,item,current}:RowProps){
  return <>
    <img src={exerciseImage(exercise)} alt="" width="40" height="40" draggable={false}
      onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src='./exercise-placeholder.svg'}}/>
    <span><strong>{exercise.name}</strong>
      <small>{current&&<b className="current-exercise-label">Actual · </b>}{item.sets} × {item.reps.join('–')} {exerciseUnit(exercise)} · {item.rest} s descanso</small>
    </span>
  </>
}

type SortableProps=RowProps & {
  index:number;total:number;expanded:boolean;disabled:boolean;loggedSets?:number
  onExpand:()=>void;onChange:(patch:Partial<PlannedExercise>)=>void;onMove:(direction:number)=>void
  onRemove:()=>void;onReplace?:(trigger:HTMLButtonElement)=>void
}

export default function SortableExercise({exercise,item,current,index,total,expanded,disabled,loggedSets=0,onExpand,onChange,onMove,onRemove,onReplace}:SortableProps){
  const {attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id:item.exerciseId,disabled})
  const minimumLabel=exercise.unit==='seconds'?'Segundos desde':exercise.unit==='meters'?'Metros desde':'Repeticiones desde'
  return <li ref={setNodeRef} style={{transform:CSS.Transform.toString(transform),transition,opacity:isDragging?.3:1}}
    className={`compact-exercise${expanded?' is-expanded':''}`}>
    <div className="compact-exercise-line">
      <ExercisePhoto exercise={exercise}/>
      <button id={'edit-exercise-'+exercise.id} className="compact-exercise-open" disabled={disabled}
        aria-expanded={expanded} aria-label={`Ajustar ${exercise.name}`} aria-current={current?'step':undefined} onClick={onExpand}>
        <ExerciseRowContent exercise={exercise} item={item} current={current}/><ChevronDown size={16}/>
      </button>
      <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="exercise-drag-handle" disabled={disabled}
        aria-label={`Reordenar ${exercise.name}`} title="Mantén pulsado y arrastra" style={{touchAction:'none'}}><Menu size={20}/></button>
    </div>
    {expanded&&<div className="compact-exercise-settings">
      <div className="planned-fields">
        <label>Series<input aria-label={`Series de ${exercise.name}`} type="number" min="1" max="20" value={item.sets||''}
          onChange={e=>onChange({sets:+e.target.value})}/></label>
        <label>{minimumLabel}<input aria-label={`Rango mínimo de ${exercise.name}`} type="number" min="1" max="999" value={item.reps[0]||''}
          onChange={e=>onChange({reps:[+e.target.value,item.reps[1]]})}/></label>
        <label>Hasta<input aria-label={`Rango máximo de ${exercise.name}`} type="number" min="1" max="999" value={item.reps[1]||''}
          onChange={e=>onChange({reps:[item.reps[0],+e.target.value]})}/></label>
        <label>Descanso (s)<input aria-label={`Descanso de ${exercise.name}`} type="number" min="0" max="900" value={item.rest}
          onChange={e=>onChange({rest:+e.target.value})}/></label>
      </div>
      {loggedSets>0&&<p className="small-note">{loggedSets===1?'Tu serie anotada se conservará':'Tus '+loggedSets+' series anotadas se conservarán'} en el resumen aunque retires este ejercicio.</p>}
      <div className="exercise-actions">
        <button className="icon-button" aria-label={`Subir ${exercise.name}`} disabled={index===0||disabled} onClick={()=>onMove(-1)}><ArrowUp/></button>
        <button className="icon-button" aria-label={`Bajar ${exercise.name}`} disabled={index===total-1||disabled} onClick={()=>onMove(1)}><ArrowDown/></button>
        {onReplace&&<button className="text-button" disabled={disabled} aria-haspopup="dialog" onClick={e=>onReplace(e.currentTarget)}><Replace size={16}/>Cambiar ejercicio</button>}
        <button className="text-button" disabled={disabled} onClick={onRemove}><Trash2 size={16}/>Quitar ejercicio</button>
      </div>
    </div>}
  </li>
}
