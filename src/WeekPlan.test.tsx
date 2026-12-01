// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WeekPlan } from './WeekPlan'

const fixture=vi.hoisted(()=>({
  account:{session:{user:{id:'qa-week'}},complete:true,saving:false,confirmedValues:{} as Record<string,unknown>,editConfirmed:vi.fn()},
  localWeek:1,setLocalWeek:vi.fn(),
}))
vi.mock('./lib/account',()=>({useAccount:()=>fixture.account}))
vi.mock('./lib/storage',()=>({useStored:()=>[fixture.localWeek,fixture.setLocalWeek]}))

beforeEach(()=>{
  fixture.localWeek=1
  fixture.setLocalWeek.mockReset()
  fixture.account.confirmedValues={}
  fixture.account.editConfirmed.mockReset()
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
})
afterEach(cleanup)

it('migra una semana local solo si la cuenta sigue sin semana al escribir',async()=>{
  fixture.localWeek=4
  fixture.account.editConfirmed.mockImplementation(async (_key,edit)=>{fixture.account.confirmedValues.guideWeek=edit(7)})
  const view=render(<WeekPlan/>)
  await waitFor(()=>expect(fixture.setLocalWeek).toHaveBeenCalledWith(1))
  view.rerender(<WeekPlan/>)
  expect(screen.getByText('Ahora sigues la semana 7')).toBeTruthy()
})
it('guarda la semana elegida en la cuenta con una acción explícita',async()=>{
  fixture.account.confirmedValues={guideWeek:7}
  fixture.account.editConfirmed.mockImplementation(async (_key,edit)=>{fixture.account.confirmedValues.guideWeek=edit(7)})
  const view=render(<WeekPlan from="Ayuda"/>)
  fireEvent.click(screen.getByRole('button',{name:/Ver plan de 12 semanas/}))
  fireEvent.click(screen.getByRole('button',{name:'Semana 9'}))
  expect(fixture.account.editConfirmed).not.toHaveBeenCalled()
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Seguir la semana 9'})))
  expect(fixture.account.confirmedValues.guideWeek).toBe(9)
  view.rerender(<WeekPlan from="Ayuda"/>)
  expect(screen.getByText('Ahora sigues la semana 9')).toBeTruthy()
})
