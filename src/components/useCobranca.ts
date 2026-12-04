import { getSettings, listAllEntries, listBalances, listSkips } from '../lib/api'
import { todayISO } from '../lib/format'
import { mesDe, resumoDoMes, type Regra, type ResumoMes } from '../lib/mensal'
import type { CustomerBalance, Entry, Skip } from '../lib/types'
import { useCarregar } from './useCarregar'

export interface ClienteDoMes extends CustomerBalance {
  resumo: ResumoMes
  adiado: Skip | null
}

export function montarClientesDoMes(clientes: CustomerBalance[], entries: Entry[], regra: Regra, skips: Skip[], mes: string): ClienteDoMes[] {
  const porCliente = new Map<string, Entry[]>()
  for (const e of entries) {
    const l = porCliente.get(e.customer_id) ?? []
    l.push(e)
    porCliente.set(e.customer_id, l)
  }
  const adiados = new Map(skips.map((s) => [s.customer_id, s]))
  return clientes.map((c) => ({
    ...c,
    resumo: resumoDoMes(porCliente.get(c.id) ?? [], { due_rule: c.due_rule ?? null, due_day: c.due_day ?? null, monthly_amount: c.monthly_amount ?? null, balance: c.balance }, regra, mes),
    adiado: adiados.get(c.id) ?? null,
  }))
}

/** Clientes com o "valor do mês" já calculado para o mês atual. */
export function useCobranca() {
  const mes = mesDe(todayISO())
  const r = useCarregar(async () => {
    const [clientes, entries, regra, skips] = await Promise.all([listBalances(), listAllEntries(), getSettings(), listSkips(mes)])
    return { regra, clientes: montarClientesDoMes(clientes, entries, regra, skips, mes) }
  })
  return { ...r, mes }
}
