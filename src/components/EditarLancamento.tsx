import { useEffect, useState } from 'react'
import { deleteEntry, editEntry } from '../lib/api'
import { money, parseMoney, todayISO } from '../lib/format'
import { PAYMENT_LABEL, type Entry, type PaymentMethod } from '../lib/types'
import Janela from './Janela'

const FORMAS = Object.keys(PAYMENT_LABEL) as PaymentMethod[]

/** Valida o formulário de edição; devolve a mensagem de erro ou null. */
export function validarEdicao(valor: string, descricao: string, qtd: string, ehVenda: boolean): string | null {
  const v = parseMoney(valor)
  if (!v || v <= 0) return 'Digite o valor certo. Ex.: 129,90'
  if (!descricao.trim()) return 'Escreva o que foi lançado.'
  if (ehVenda && qtd.trim() && !(Number(qtd) >= 1 && Number.isInteger(Number(qtd)))) return 'A quantidade precisa ser um número inteiro.'
  return null
}

/**
 * Janela para editar ou apagar um lançamento da ficha.
 * O saldo se ajusta sozinho (é calculado); o valor antigo fica guardado no histórico do banco.
 */
export default function EditarLancamento({
  lancamento,
  fechar,
  salvo,
  vencimentoPadraoDe,
}: {
  lancamento: Entry | null
  fechar: () => void
  salvo: () => void
  vencimentoPadraoDe?: (occurredOn: string) => string
}) {
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const [qtd, setQtd] = useState('')
  const [data, setData] = useState('')
  const [forma, setForma] = useState<PaymentMethod | null>(null)
  const [parcelas, setParcelas] = useState(1)
  const [obs, setObs] = useState('')
  const [venc, setVenc] = useState('')
  const [confirmarApagar, setConfirmarApagar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!lancamento) return
    setValor(lancamento.amount.toFixed(2).replace('.', ','))
    setDescricao(lancamento.description)
    setQtd(lancamento.quantity ? String(lancamento.quantity) : '')
    setData(lancamento.occurred_on)
    setForma(lancamento.payment_method)
    setParcelas(lancamento.installments ?? 1)
    setObs(lancamento.notes ?? '')
    setVenc(lancamento.first_due_on ?? '')
    setConfirmarApagar(false)
    setErro(null)
  }, [lancamento])

  if (!lancamento) return null
  const ehVenda = lancamento.kind === 'venda'
  const ehPagamento = lancamento.kind === 'pagamento'
  const temVencimento = !ehPagamento
  const vencPadrao = vencimentoPadraoDe ? vencimentoPadraoDe(data || lancamento.occurred_on) : ''

  async function salvar() {
    if (!lancamento) return
    const problema = validarEdicao(valor, descricao, qtd, ehVenda)
    if (problema) return setErro(problema)
    setSalvando(true)
    setErro(null)
    try {
      await editEntry(lancamento.id, {
        amount: parseMoney(valor)!,
        description: descricao.trim(),
        quantity: ehVenda && qtd.trim() ? Number(qtd) : lancamento.quantity,
        occurred_on: data || lancamento.occurred_on,
        payment_method: ehPagamento ? forma : null,
        ...(ehVenda ? { installments: parcelas } : {}),
        notes: obs.trim() || null,
        ...(temVencimento && (venc || lancamento.first_due_on) ? { first_due_on: venc && venc !== vencPadrao ? venc : null } : {}),
      })
      salvo()
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    } finally {
      setSalvando(false)
    }
  }

  async function apagar() {
    if (!lancamento) return
    setSalvando(true)
    setErro(null)
    try {
      await deleteEntry(lancamento.id)
      salvo()
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    } finally {
      setSalvando(false)
    }
  }

  const titulo = ehPagamento ? 'Editar pagamento' : ehVenda ? 'Editar venda' : 'Editar saldo anterior'
  return (
    <Janela aberta fechar={fechar}>
      <h2>{titulo}</h2>
      {!confirmarApagar ? (
        <>
          {!ehPagamento && (
            <>
              <label htmlFor="ed-desc">{ehVenda ? 'Produto' : 'Descrição'}</label>
              <input id="ed-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
            </>
          )}
          <div className="linha">
            {ehVenda && (
              <div style={{ flex: '0 0 30%' }}>
                <label htmlFor="ed-qtd">Qtd</label>
                <input id="ed-qtd" inputMode="numeric" value={qtd} onChange={(e) => setQtd(e.target.value)} />
              </div>
            )}
            <div>
              <label htmlFor="ed-valor">{ehVenda ? 'Valor total' : 'Valor'}</label>
              <input id="ed-valor" className="valor-grande" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
            </div>
          </div>
          {ehVenda && <p className="detalhe">Valor total da linha (quantidade × preço).</p>}
          {ehPagamento && (
            <>
              <label>Como pagou?</label>
              <div className="grade" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                {FORMAS.map((f) => (
                  <button key={f} className={'btn pequeno ' + (forma === f ? '' : 'contorno')} style={{ minHeight: 48 }} onClick={() => setForma(f)}>
                    {PAYMENT_LABEL[f]}
                  </button>
                ))}
              </div>
            </>
          )}
          {ehVenda && (
            <>
              <label htmlFor="ed-parc">Pagamento</label>
              <select id="ed-parc" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                <option value={1}>De uma vez</option>
                {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>{n}x</option>
                ))}
              </select>
            </>
          )}
          {temVencimento && (
            <>
              <label htmlFor="ed-venc">Vencimento{ehVenda && parcelas > 1 ? ' da 1ª parcela' : ''}</label>
              <input id="ed-venc" type="date" value={venc || vencPadrao} onChange={(e) => setVenc(e.target.value)} />
              {(!venc || venc === vencPadrao) && vencPadrao && <p className="detalhe">Padrão: data de cobrança do mês seguinte.</p>}
            </>
          )}
          <label htmlFor="ed-obs">Observação <span className="opcional">(opcional)</span></label>
          <input id="ed-obs" value={obs} onChange={(e) => setObs(e.target.value)} />
          <label htmlFor="ed-data">Data</label>
          <input id="ed-data" type="date" value={data} max={todayISO()} onChange={(e) => setData(e.target.value)} />
          {erro && <p className="erro">{erro}</p>}
          <div className="pilha" style={{ marginTop: 14 }}>
            <button className="btn" onClick={salvar} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
            <button className="btn perigo" onClick={() => setConfirmarApagar(true)} disabled={salvando}>
              Apagar este lançamento
            </button>
            <button className="btn contorno" onClick={fechar}>
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Apagar <b>{ehPagamento ? 'o pagamento' : lancamento.description}</b> de <b>{money(lancamento.amount)}</b>?
          </p>
          <p className="detalhe">Ele sai da ficha e o saldo é recalculado.</p>
          {erro && <p className="erro">{erro}</p>}
          <div className="pilha" style={{ marginTop: 14 }}>
            <button className="btn perigo" onClick={apagar} disabled={salvando}>
              {salvando ? 'Apagando…' : 'Sim, apagar'}
            </button>
            <button className="btn contorno" onClick={() => setConfirmarApagar(false)}>
              Voltar
            </button>
          </div>
        </>
      )}
    </Janela>
  )
}
