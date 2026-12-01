import { isoDate, validDate } from './dates'
import type { NavSection } from '../types'

const historyKey='planLaNavigation'
export type FitnessNavigation={
  day:string; section:NavSection; tool:string; trainingDate:string; nutritionDate:string; tab:'calc'|'tips'|'settings'
}
export type NavigationEntry={position:number; screen:FitnessNavigation}
const sections=new Set(['home','training','nutrition','progress','more'])
const tools=new Set(['','timer','plates','convert','library','calc','tips','food'])

export function defaultNavigation(date=isoDate()):FitnessNavigation{
  return {day:date,section:'home',tool:'',trainingDate:date,nutritionDate:date,tab:'settings'}
}

export function readNavigation(state:unknown):NavigationEntry|undefined{
  const entry=(state as Record<string,unknown>|null)?.[historyKey] as NavigationEntry|undefined
  const screen=entry?.screen
  if(!screen||!Number.isSafeInteger(entry.position)||entry.position<0||!sections.has(screen.section)||
    !validDate(screen.day)||!validDate(screen.trainingDate)||!validDate(screen.nutritionDate)||
    !tools.has(screen.tool)||!['calc','tips','settings'].includes(screen.tab))return
  return entry
}

export function saveNavigation(history:History,entry:NavigationEntry,replace:boolean){
  const state={...history.state,[historyKey]:entry}
  if(replace)history.replaceState(state,'')
  else history.pushState(state,'')
}

export function sameDestination(a:FitnessNavigation,b:FitnessNavigation){
  return a.section===b.section&&a.tool===b.tool&&a.trainingDate===b.trainingDate&&a.tab===b.tab
}
