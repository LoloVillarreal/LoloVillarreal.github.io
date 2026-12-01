// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Calculators } from './Calculators'
import { emptyCalculator } from './lib/calculator-profile'

const account=vi.hoisted(()=>({
  session:{user:{id:'qa-calculator'}},complete:true,loading:false,saving:false,
  confirmedValues:{} as Record<string,unknown>,editConfirmed:vi.fn(),refresh:vi.fn(),
}))
vi.mock('./lib/account',()=>({useAccount:()=>account}))

beforeEach(()=>{
  account.session={user:{id:'qa-calculator'}}
  account.complete=true
  account.confirmedValues={calculator:{...emptyCalculator,age:'26',height:'163',weight:'65.4'}}
  account.editConfirmed.mockReset()
  account.editConfirmed.mockImplementation(async (key:string,edit:(latest:unknown)=>unknown)=>{
    account.confirmedValues={...account.confirmedValues,[key]:edit(account.confirmedValues[key])}
  })
})
afterEach(()=>{cleanup();sessionStorage.clear();vi.useRealTimers()})

describe('guardado de la calculadora',()=>{
  it('oculta las medidas hasta que se solicitan y puede volver a ocultarlas',()=>{
    render(<Calculators hideSensitive/>)
    expect(screen.queryByLabelText('Peso para el cálculo (kg)')).toBeNull()
    expect(screen.queryByText('IMC',{exact:true})).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'Mostrar datos para calcular'}))
    expect((screen.getByLabelText('Peso para el cálculo (kg)') as HTMLInputElement).value).toBe('65.4')
    fireEvent.click(screen.getByRole('button',{name:'Volver a ocultar'}))
    expect(screen.queryByLabelText('Altura (cm)')).toBeNull()
  })
  it('recupera un cambio fallido al reabrir y conserva otros campos cambiados en la cuenta',async()=>{
    account.editConfirmed.mockRejectedValueOnce(Error('Sin respuesta'))
    const first=render(<Calculators/>)
    fireEvent.change(screen.getByLabelText('Peso para el cálculo (kg)'),{target:{value:'66.6'}})
    expect(screen.getByText('Pendiente de sincronizar en este dispositivo.')).toBeTruthy()
    await screen.findByText('Sin respuesta')
    first.unmount()
    account.confirmedValues.calculator={...account.confirmedValues.calculator as object,height:'164'}
    render(<Calculators/>)
    expect((screen.getByLabelText('Peso para el cálculo (kg)') as HTMLInputElement).value).toBe('66.6')
    await waitFor(()=>expect(account.confirmedValues.calculator).toMatchObject({height:'164',weight:'66.6'}))
    expect(await screen.findByText('Valores confirmados en tu cuenta.')).toBeTruthy()
  })
  it('conserva el borrador y avisa si el mismo valor cambió en otro dispositivo',async()=>{
    const view=render(<Calculators/>)
    fireEvent.change(screen.getByLabelText('Peso para el cálculo (kg)'),{target:{value:'66.6'}})
    account.confirmedValues.calculator={...account.confirmedValues.calculator as object,weight:'67'}
    await screen.findByText(/cambió en otro dispositivo/)
    expect(account.confirmedValues.calculator).toMatchObject({weight:'67'})
    expect((screen.getByLabelText('Peso para el cálculo (kg)') as HTMLInputElement).value).toBe('66.6')
    act(()=>{account.session={user:{id:'qa-another'}};view.rerender(<Calculators/>)})
    expect((screen.getByLabelText('Peso para el cálculo (kg)') as HTMLInputElement).value).toBe('67')
  })
})
