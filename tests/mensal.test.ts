import { describe, expect, it } from 'vitest'
import { cronograma, dataCobranca, dividir, mesmoDiaDepois, resumoDoMes, somaMeses } from '../src/lib/mensal'
import type { Entry } from '../src/lib/types'

const E = (id: string, kind: Entry['kind'], amount: number, occurred_on: string, installments = 1, description = 'x') => ({
  id, kind, amount, delta: kind === 'pagamento' ? -amount : amount, occurred_on, installments, description, reverses_entry_id: null,
})
const cli = (balance: number, monthly_amount: number | null = null) => ({ due_rule: null, due_day: null, monthly_amount, balance })
const P = { rule: 'dia_util' as const, day: 5 }

describe('datas de cobrança', () => {
  it('5º dia útil e dia fixo', () => {
    expect(dataCobranca('2026-12', P)).toBe('2026-12-07') // 1/12 é terça
    expect(dataCobranca('2027-01', P)).toBe('2027-01-07')
    expect(dataCobranca('2027-02', { rule: 'dia', day: 31 })).toBe('2027-02-28')
    expect(somaMeses('2026-12', 1)).toBe('2027-01')
    expect(somaMeses('2027-01', -1)).toBe('2026-12')
  })
  it('divide em parcelas com ajuste de centavos', () => {
    expect(dividir(100, 3)).toEqual([33.33, 33.33, 33.34])
  })
})

describe('valor do mês', () => {
  it('venda em 3x: 1ª no mês seguinte', () => {
    const es = [E('1', 'venda', 240, '2026-12-03', 3)]
    const v = cronograma(es, cli(240), P)
    expect(v.map((x) => [x.data, x.valor])).toEqual([['2027-01-07', 80], ['2027-02-05', 80], ['2027-03-05', 80]])
    expect(resumoDoMes(es, cli(240), P, '2026-12').aCobrar).toBe(0)
    expect(resumoDoMes(es, cli(240), P, '2027-01')).toMatchObject({ aCobrar: 80, atrasado: 0, proximoMes: 80 })
  })
  it('pagou a menos: a diferença soma no mês seguinte; a mais: adianta', () => {
    const menos = [E('1', 'venda', 240, '2026-12-03', 3), E('2', 'pagamento', 50, '2027-01-07')]
    expect(resumoDoMes(menos, cli(190), P, '2027-02')).toMatchObject({ aCobrar: 110, atrasado: 30 })
    const mais = [E('1', 'venda', 240, '2026-12-03', 3), E('2', 'pagamento', 120, '2027-01-07')]
    expect(resumoDoMes(mais, cli(120), P, '2027-02').aCobrar).toBe(40)
  })
  it('compra nova no meio soma as próprias parcelas', () => {
    const es = [E('1', 'venda', 240, '2026-12-03', 3), E('2', 'venda', 100, '2027-01-10', 2)]
    expect(resumoDoMes(es, cli(340), P, '2027-02').aCobrar).toBe(80 + 80 + 50)
  })
  it('saldo anterior sem valor mensal vence todo no mês seguinte; com valor mensal, em partes', () => {
    const es = [E('1', 'saldo_anterior', 300, '2026-11-23')]
    expect(resumoDoMes(es, cli(300), P, '2026-11').aCobrar).toBe(0)
    expect(resumoDoMes(es, cli(300), P, '2026-12').aCobrar).toBe(300)
    expect(cronograma(es, cli(300), P)[0].data).toBe('2026-12-07')
    const r1 = resumoDoMes(es, cli(300, 100), P, '2026-12')
    expect(r1).toMatchObject({ aCobrar: 100, proximoMes: 100 }) // cobrança de novembro (6/11) já tinha passado → 1ª parte em 07/12
  })
  it('nunca cobra mais que o saldo', () => {
    const es = [E('1', 'venda', 100, '2026-11-01'), E('2', 'pagamento', 150, '2026-11-02')]
    expect(resumoDoMes(es, cli(-50), P, '2026-12').aCobrar).toBe(0)
  })
})

describe('vencimento editado', () => {
  it('1ª parcela na data escolhida e as seguintes no mesmo dia', () => {
    const es = [{ ...E('1', 'venda', 240, '2026-12-03', 3), first_due_on: '2026-12-20' }]
    expect(cronograma(es, cli(240), P).map((x) => x.data)).toEqual(['2026-12-20', '2027-01-20', '2027-02-20'])
    expect(resumoDoMes(es, cli(240), P, '2026-12').aCobrar).toBe(80)
    expect(mesmoDiaDepois('2027-01-31', 1)).toBe('2027-02-28')
  })
  it('saldo anterior com vencimento escolhido', () => {
    const es = [{ ...E('1', 'saldo_anterior', 300, '2026-11-23'), first_due_on: '2027-02-10' }]
    expect(resumoDoMes(es, cli(300), P, '2027-01').aCobrar).toBe(0)
    expect(resumoDoMes(es, cli(300), P, '2027-02').aCobrar).toBe(300)
  })
})
