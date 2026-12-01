import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useSyncExternalStore } from 'react'
import { attendanceEntryValid, type Attendance } from './attendance'
import { samePreference } from './fitness-preferences'
import { trainingEntryValid, type TrainingPlan } from './training-plan'
import { finishWorkoutRest, maxRestSeconds, startRest } from './rest-clock'
import { validDate } from './dates'
import { readSetLog, replaceSet, type SetEntry, type SetLog } from './workout-sets'

export type SessionClock = { startedAt: number; elapsedMs: number; runningSince: number | null }
type CompletedSets = Record<string, number[]>
export type GuidePosition = { date: string; index: number; exerciseId?:string; clock?: SessionClock; setLog?: SetLog; completedSets?: CompletedSets; plan?:TrainingPlan; submission?:Attendance }
type Bookmark = GuidePosition & { open: boolean }
const memory = new Map<string, string | null>()
const bookmarkKey = (owner: string) => 'la-guide:' + owner

function storedValue(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null
  try { return localStorage.getItem(key) } catch { return null }
}

export function ownsConfirmedReceipt(bookmark:GuidePosition|null, receipt:unknown) {
  return !!bookmark?.submission && attendanceEntryValid('attendance:'+bookmark.date,receipt) && samePreference(receipt,bookmark.submission)
}

// Old installations kept only a cursor. It is safe to retire one when the day already has a receipt.
export function canCloseConfirmed(bookmark:GuidePosition|null, receipt:unknown) {
  if(!bookmark || !attendanceEntryValid('attendance:'+bookmark.date,receipt))return false
  return ownsConfirmedReceipt(bookmark,receipt) || !(bookmark.clock || bookmark.setLog || bookmark.plan || bookmark.submission)
}

function cachedPlan(date:string, plan:unknown) {
  if(!trainingEntryValid('training:'+date,plan)||plan.type==='recovery')return undefined
  return {...plan,notes:''}
}

export function workoutClockKey(position:Pick<GuidePosition,'date'|'clock'>) {
  return position.date+':'+(position.clock?.startedAt??'legacy')
}

function readCompletedSets(value: unknown, log?: SetLog): CompletedSets | undefined {
  if (!value || typeof value !== 'object' || !log) return
  const saved = value as Record<string, unknown>
  const completed: CompletedSets = {}
  for (const [id, rows] of Object.entries(log)) {
    const numbers = saved[id]
    if (!Array.isArray(numbers)) continue
    const present = rows.filter(row => row.amount !== undefined && numbers.includes(row.number)).map(row => row.number)
    if (present.length) completed[id] = present
  }
  return Object.keys(completed).length ? completed : undefined
}

function bookmarkFrom(raw: string | null): Bookmark | null {
  if (!raw) return null
  try {
    const saved = JSON.parse(raw)
    if (!saved || !validDate(saved.date) || !Number.isInteger(saved.index) ||
        saved.index < 0 || saved.index >= 30 || typeof saved.open !== 'boolean') return null
    const {date, index, open, clock} = saved
    const exerciseId=typeof saved.exerciseId==='string' && saved.exerciseId.length<=160?saved.exerciseId:undefined
    const plan=cachedPlan(date,saved.plan)
    const submission=attendanceEntryValid('attendance:'+date,saved.submission)?saved.submission:undefined
    const location={date,index,open,...(exerciseId&&{exerciseId}),...(plan&&{plan}),...(submission&&{submission})}
    const validClock = clock && Number.isSafeInteger(clock.startedAt) && clock.startedAt >= 0 &&
      Number.isSafeInteger(clock.elapsedMs) && clock.elapsedMs >= 0 &&
      (clock.runningSince === null || Number.isSafeInteger(clock.runningSince) && clock.runningSince >= 0)
    if (!validClock) return location
    const setLog = readSetLog(saved.setLog)
    const completedSets = readCompletedSets(saved.completedSets, setLog)
    return {...location, clock, ...(setLog && {setLog}), ...(completedSets && {completedSets})}
  } catch { return null }
}

export function currentExerciseIndex(position:Pick<GuidePosition,'index'|'exerciseId'>, exercises:ReadonlyArray<{exerciseId:string}>) {
  const match=position.exerciseId?exercises.findIndex(item=>item.exerciseId===position.exerciseId):-1
  return match>=0?match:Math.max(0,Math.min(position.index,exercises.length-1))
}

function startedClock(now: number): SessionClock {
  return {startedAt: now, elapsedMs: 0, runningSince: now}
}

function elapsedMs(clock: SessionClock, now: number) {
  return clock.elapsedMs + (clock.runningSince === null ? 0 : Math.max(0, now - clock.runningSince))
}

export function elapsedSeconds(clock?: SessionClock, now = Date.now()): number | null {
  return clock ? Math.floor(elapsedMs(clock, now) / 1000) : null
}

export function formatSessionDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const digits = (n: number) => String(n).padStart(2, '0')
  return (hours ? hours + ':' : '') + digits(minutes) + ':' + digits(seconds % 60)
}

export function useElapsedSeconds(clock?: SessionClock): number | null {
  const [, refresh] = useReducer(value => value + 1, 0)
  const running = clock?.runningSince != null
  useEffect(() => {
    if (!running) return
    const tick = window.setInterval(() => { if (!document.hidden) refresh() }, 1000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [running])
  return elapsedSeconds(clock)
}

export function useGuidePosition(owner?: string) {
  const key = owner ? bookmarkKey(owner) : ''
  const scope = useMemo(() => ({key}), [key])
  const currentScope = useRef<typeof scope | null>(scope)
  useLayoutEffect(() => {
    currentScope.current = scope
    return () => { currentScope.current = null }
  }, [scope])
  const subscribe = useCallback((changed: () => void) => {
    if (!key) return () => {}
    const onStorage = (event: StorageEvent) => {
      if (event.key && event.key !== key) return
      memory.delete(key)
      changed()
    }
    window.addEventListener(key, changed)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', changed)
    return () => {
      window.removeEventListener(key, changed)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', changed)
    }
  }, [key])
  const raw = useSyncExternalStore(subscribe, () => key ? storedValue(key) : null, () => null)
  const bookmark = useMemo(() => bookmarkFrom(raw), [raw])
  const previousWorkout = useRef<{owner:string;id:string}|null>(null)
  const workout = bookmark ? workoutClockKey(bookmark) : null
  useEffect(()=>{
    const previous=previousWorkout.current
    if(previous && previous.owner===owner && previous.id!==workout)finishWorkoutRest(previous.id)
    previousWorkout.current=workout&&owner?{owner,id:workout}:null
  },[owner,workout])
  // A single click can issue two commands before React renders, e.g. resume and reopen.
  const lastCommand = useRef<{raw: string | null; value: Bookmark | null}>()
  useLayoutEffect(() => { lastCommand.current = undefined }, [raw, scope])

  // Refresh from disk before each command: a second tab may just have paused or ended it.
  function change(update: (current: Bookmark | null) => Bookmark | null) {
    if (!key || currentScope.current !== scope) return false
    const current = bookmarkFrom(storedValue(key))
    const expected = lastCommand.current?.raw === raw ? lastCommand.current.value : bookmark
    if (expected?.date !== current?.date || expected?.clock?.startedAt !== current?.clock?.startedAt) return false
    const value = update(current)
    if (value === current) return false
    const next = value ? JSON.stringify(value) : null
    try {
      if (next) localStorage.setItem(key, next)
      else localStorage.removeItem(key)
      memory.delete(key)
    } catch { memory.set(key, next) }
    lastCommand.current = {raw, value}
    window.dispatchEvent(new Event(key))
    return true
  }
  return {
    bookmark,
    reader: bookmark?.open ? bookmark : null,
    setReader(position: GuidePosition | null, expectedStartedAt?:number|null) {
      return change(current => {
        if (!position) return current?.open ? {...current, open: false} : current
        if (!validDate(position.date) || !Number.isInteger(position.index) || position.index < 0 || position.index >= 30) return current
        if (current && current.date !== position.date) return current
        if (expectedStartedAt !== undefined && (!current || (current.clock?.startedAt ?? null) !== expectedStartedAt)) return current
        // Moving the cursor after saving an edit must preserve even a legacy session without a clock.
        const clock=expectedStartedAt!==undefined?current?.clock:current?.clock??startedClock(Date.now())
        return {...current, ...(position.plan && {plan:cachedPlan(position.date,position.plan)}), date: position.date, index: position.index, exerciseId:position.exerciseId, open: true, clock}
      })
    },
    rememberPlan(date:string,startedAt:number|null,plan:TrainingPlan){
      const snapshot=cachedPlan(date,plan)
      if(!snapshot)return false
      return change(current=>current?.date===date && (current.clock?.startedAt??null)===startedAt && !samePreference(current.plan,snapshot)
        ? {...current,plan:snapshot,submission:undefined}:current)
    },
    rememberSubmission(date:string,startedAt:number|null,receipt:Attendance, expectedSets?:SetLog){
      if(!attendanceEntryValid('attendance:'+date,receipt))return false
      let accepted=false
      change(current=>{
        if(current?.date!==date || (current.clock?.startedAt??null)!==startedAt || !samePreference(current.setLog,expectedSets))return current
        accepted=true
        return samePreference(receipt,current.submission)?current:{...current,submission:receipt}
      })
      return accepted
    },
    updateSet(date: string, startedAt: number, exerciseId: string, entry: SetEntry) {
      let accepted = false
      change(current => {
        if (current?.date !== date || !current.clock || current.clock.startedAt !== startedAt) return current
        const setLog = replaceSet(current.setLog, exerciseId, entry)
        if (setLog === false) return current
        accepted = true
        return setLog === current.setLog ? current : {...current, setLog,
          completedSets: readCompletedSets(current.completedSets, setLog), submission:undefined}
      })
      return accepted
    },
    completeSet(date: string, startedAt: number, exerciseId: string, number: number, complete: boolean, restSeconds: number) {
      let restingWorkout: string | undefined
      const saved = change(current => {
        if (current?.date !== date || current.clock?.startedAt !== startedAt || current.submission) return current
        const row = current.setLog?.[exerciseId]?.find(set => set.number === number)
        if (row?.amount === undefined) return current
        const completedSets = {...current.completedSets}
        const numbers = completedSets[exerciseId] ?? []
        if (numbers.includes(number) === complete) return current
        if (complete) {
          completedSets[exerciseId] = [...numbers, number]
          if (current.clock.runningSince !== null) restingWorkout = workoutClockKey(current)
        } else {
          const remaining = numbers.filter(value => value !== number)
          if (remaining.length) completedSets[exerciseId] = remaining
          else delete completedSets[exerciseId]
        }
        return {...current, completedSets}
      })
      if (saved && restingWorkout && Number.isInteger(restSeconds) && restSeconds > 0 && restSeconds <= maxRestSeconds) {
        startRest(restSeconds, restingWorkout)
      }
      return saved
    },
    pause(date: string) {
      return change(current => {
        if (current?.date !== date || current.clock?.runningSince == null) return current
        const clock = current.clock
        return {...current, clock: {...clock, elapsedMs: elapsedMs(clock, Date.now()), runningSince: null}}
      })
    },
    resume(date: string) {
      return change(current => {
        if (current?.date !== date || current.clock?.runningSince != null) return current
        const now = Date.now()
        const clock = current.clock ? {...current.clock, runningSince: now} : startedClock(now)
        return {...current, clock, submission:undefined}
      })
    },
    finish(date: string, expectedStartedAt?: number | null, confirmedReceipt?:unknown) {
      return change(current => {
        if (current?.date !== date ||
            expectedStartedAt !== undefined && expectedStartedAt !== (current.clock?.startedAt ?? null) ||
            confirmedReceipt!==undefined && !canCloseConfirmed(current,confirmedReceipt)) return current
        finishWorkoutRest(workoutClockKey(current))
        return null
      })
    }
  }
}
