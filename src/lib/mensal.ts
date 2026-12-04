/**
 * "Valor do mês": quanto cada cliente deve pagar em cada mês.
 * - O saldo total continua sendo a soma dos lançamentos.
 * - Cada venda vira parcelas (1 ou mais), a 1ª na data de cobrança do mês seguinte à venda.
 * - Saldo anterior: se a cliente tem "valor por mês", vence em partes desse valor;
 *   senão, vence todo de uma vez na data de cobrança do mês seguinte.
 * - Pagamentos abatem primeiro o que venceu antes (o que faltar soma no mês seguinte,
 *   o que sobrar adianta as próximas parcelas).
 */
import type { Entry } from './types'

export type RegraDia = 'dia' | 'dia_util'
export interface Regra {
  rule: RegraDia
  day: number
}
export const REGRA_PADRAO: Regra = { rule: 'dia_util', day: 5 }

export interface ClienteCobranca {
  due_rule: RegraDia | null
  due_day: number | null
  monthly_amount: number | null
  balance: number
}

const cent = (n: number) => Math.round(n * 100) / 100
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const ultimoDia = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

export function mesDe(dataISO: string): string {
  return dataISO.slice(0, 7)
}

/** Soma meses a um "AAAA-MM". */
export function somaMeses(mes: string, n: number): string {
  const [y, m] = mes.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`
}

export function fimDoMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number)
  return iso(y, m, ultimoDia(y, m))
}

/** Data de cobrança de um mês: "dia X" ou "Xº dia útil" (segunda a sexta; feriados não contam). */
export function dataCobranca(mes: string, regra: Regra): string {
  const [y, m] = mes.split('-').map(Number)
  const ult = ultimoDia(y, m)
  if (regra.rule === 'dia') return iso(y, m, Math.min(regra.day, ult))
  let uteis = 0
  for (let d = 1; d <= ult; d++) {
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
    if (dow !== 0 && dow !== 6 && ++uteis === regra.day) return iso(y, m, d)
  }
  return iso(y, m, ult)
}

export function regraDaCliente(c: Pick<ClienteCobranca, 'due_rule' | 'due_day'>, padrao: Regra): Regra {
  return c.due_rule && c.due_day ? { rule: c.due_rule, day: c.due_day } : padrao
}

export function descreverRegra(r: Regra): string {
  return r.rule === 'dia' ? `todo dia ${r.day}` : `${r.day}º dia útil`
}

/** Divide um valor em n parcelas; a última recebe o ajuste de centavos. */
export function dividir(valor: number, n: number): number[] {
  const base = Math.floor((valor / n) * 100) / 100
  const partes = Array.from({ length: n }, () => base)
  partes[n - 1] = cent(valor - base * (n - 1))
  return partes
}

export interface Vencimento {
  data: string
  valor: number
  descricao: string
}

type EntryCalc = Pick<Entry, 'id' | 'kind' | 'amount' | 'delta' | 'occurred_on' | 'description' | 'reverses_entry_id'> & {
  installments?: number | null
  first_due_on?: string | null
}

/** Mesmo dia do mês, n meses depois (ajusta para o último dia quando o mês é mais curto). */
export function mesmoDiaDepois(dataISO: string, n: number): string {
  const mes = somaMeses(mesDe(dataISO), n)
  return dataCobranca(mes, { rule: 'dia', day: Number(dataISO.slice(8, 10)) })
}

/** Data de vencimento padrão de um lançamento (1ª parcela): data de cobrança do mês seguinte. */
export function vencimentoPadrao(occurredOn: string, regra: Regra): string {
  return dataCobranca(somaMeses(mesDe(occurredOn), 1), regra)
}

/** Primeira data de cobrança >= a data informada. */
function proximaCobranca(dataISO: string, regra: Regra): string {
  const mes = mesDe(dataISO)
  const d = dataCobranca(mes, regra)
  return d >= dataISO ? d : dataCobranca(somaMeses(mes, 1), regra)
}

/** Lista de vencimentos (o que a cliente deve pagar e quando). */
export function cronograma(entries: EntryCalc[], cliente: ClienteCobranca, regra: Regra): Vencimento[] {
  const out: Vencimento[] = []
  for (const e of entries) {
    if (e.kind === 'venda') {
      const n = Math.max(1, e.installments ?? 1)
      const partes = dividir(e.amount, n)
      const primeiro = somaMeses(mesDe(e.occurred_on), 1)
      partes.forEach((v, i) =>
        out.push({
          data: e.first_due_on ? mesmoDiaDepois(e.first_due_on, i) : dataCobranca(somaMeses(primeiro, i), regra),
          valor: v,
          descricao: n > 1 ? `${e.description} (${i + 1}/${n})` : e.description,
        }),
      )
    } else if (e.kind === 'saldo_anterior') {
      const mensal = cliente.monthly_amount
      if (mensal && mensal > 0 && mensal < e.amount) {
        let resta = e.amount
        let data = e.first_due_on ?? proximaCobranca(e.occurred_on, regra)
        let i = 1
        while (resta > 0.004 && i <= 240) {
          const v = cent(Math.min(mensal, resta))
          out.push({ data, valor: v, descricao: `Saldo anterior (parte ${i})` })
          resta = cent(resta - v)
          data = e.first_due_on ? mesmoDiaDepois(e.first_due_on, i) : dataCobranca(somaMeses(mesDe(data), 1), regra)
          i++
        }
      } else {
        // padrão: uma parcela só, na data de cobrança do mês seguinte
        out.push({ data: e.first_due_on ?? vencimentoPadrao(e.occurred_on, regra), valor: e.amount, descricao: 'Saldo anterior' })
      }
    } else if (e.kind === 'estorno' && e.delta > 0) {
      // correção antiga de um pagamento: volta a dever na hora
      out.push({ data: e.occurred_on, valor: e.delta, descricao: e.description })
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data))
}

/** Tudo o que já foi pago (pagamentos e correções antigas de venda). */
export function totalCreditos(entries: EntryCalc[]): number {
  return cent(entries.reduce((s, e) => (e.delta < 0 ? s - e.delta : s), 0))
}

/** Quanto deveria ter sido pago até a data, menos o que já foi pago (nunca abaixo de 0 nem acima do saldo). */
export function devidoAte(venc: Vencimento[], creditos: number, saldo: number, dataISO: string): number {
  const vencido = venc.filter((v) => v.data <= dataISO).reduce((s, v) => s + v.valor, 0)
  return cent(Math.max(0, Math.min(saldo, vencido - creditos)))
}

export interface ResumoMes {
  mes: string
  dataCobranca: string
  aCobrar: number // a cobrar neste mês (inclui o que ficou de meses anteriores)
  atrasado: number // parte que é de meses anteriores
  proximoMes: number // quanto vai somar no mês seguinte
}

export function resumoDoMes(entries: EntryCalc[], cliente: ClienteCobranca, padrao: Regra, mes: string): ResumoMes {
  const regra = regraDaCliente(cliente, padrao)
  const venc = cronograma(entries, cliente, regra)
  const cred = totalCreditos(entries)
  const aCobrar = devidoAte(venc, cred, cliente.balance, fimDoMes(mes))
  const atrasado = devidoAte(venc, cred, cliente.balance, fimDoMes(somaMeses(mes, -1)))
  const proximo = devidoAte(venc, cred, cliente.balance, fimDoMes(somaMeses(mes, 1)))
  return { mes, dataCobranca: dataCobranca(mes, regra), aCobrar, atrasado, proximoMes: cent(proximo - aCobrar) }
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export function nomeDoMes(mes: string): string {
  return MESES[Number(mes.slice(5, 7)) - 1]
}
