import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { addOpeningBalance, getBalance, getCustomer, getSettings, listEntries, listSkips, removeSkip, setSkip } from '../lib/api'
import { descreverRegra, mesDe, nomeDoMes, regraDaCliente, resumoDoMes, somaMeses, vencimentoPadrao } from '../lib/mensal'
import { dateBR, money, parseMoney, todayISO } from '../lib/format'
import { addressText, hasAddress, mapsSearchLink } from '../lib/links'
import { PAYMENT_LABEL, type Entry } from '../lib/types'
import { useCarregar } from '../components/useCarregar'
import Topo from '../components/Topo'
import EditarLancamento from '../components/EditarLancamento'
import WhatsAppBotao from '../components/WhatsAppBotao'

interface Linha extends Entry {
  saldo: number
  estornado: boolean
}

/** Monta as linhas da ficha com o saldo acumulado, como na ficha de papel. */
export function linhasDaFicha(entries: Entry[]): Linha[] {
  const estornados = new Set(entries.filter((e) => e.reverses_entry_id).map((e) => e.reverses_entry_id))
  let saldo = 0
  return entries.map((e) => {
    saldo = Math.round((saldo + e.delta) * 100) / 100
    return { ...e, saldo, estornado: estornados.has(e.id) }
  })
}

function historico(e: Entry): string {
  if (e.kind === 'pagamento') return `Pagamento${e.payment_method ? ` (${PAYMENT_LABEL[e.payment_method]})` : ''}`
  return e.description
}

export default function Ficha() {
  const { id = '' } = useParams()
  const { dados, erro, carregando, recarregar } = useCarregar(async () => {
    const mes = mesDe(todayISO())
    const [cliente, entries, cadastro, regraPadrao, skips] = await Promise.all([getBalance(id), listEntries(id), getCustomer(id), getSettings(), listSkips(mes)])
    const dadosCob = { due_rule: cliente.due_rule ?? null, due_day: cliente.due_day ?? null, monthly_amount: cliente.monthly_amount ?? null, balance: cliente.balance }
    return {
      cliente,
      notas: cadastro.notes,
      linhas: linhasDaFicha(entries),
      mes,
      regra: regraDaCliente(dadosCob, regraPadrao),
      resumo: resumoDoMes(entries, dadosCob, regraPadrao, mes),
      adiado: skips.find((k) => k.customer_id === id) ?? null,
    }
  }, [id])
  const [editar, setEditar] = useState<Linha | null>(null)
  const [saldoInicial, setSaldoInicial] = useState('')
  const [erroSaldo, setErroSaldo] = useState<string | null>(null)

  async function lancarSaldoInicial() {
    const v = parseMoney(saldoInicial)
    if (!v || v <= 0) return setErroSaldo('Digite quanto ela já devia. Ex.: 150,00')
    setErroSaldo(null)
    try {
      await addOpeningBalance(id, v, todayISO())
      setSaldoInicial('')
      recarregar()
    } catch (e) {
      setErroSaldo(e instanceof Error ? e.message : String(e))
    }
  }

  if (carregando && !dados) return <div className="carregando">Carregando…</div>
  if (erro || !dados) return <div className="page"><Topo titulo="Ficha" /><p className="erro">{erro}</p></div>
  const { cliente: c, linhas, notas, resumo, mes, regra, adiado } = dados

  async function alternarAdiar(motivo: 'proximo_mes' | 'ja_pagou') {
    if (adiado) await removeSkip(id, mes)
    else await setSkip(id, mes, motivo)
    recarregar()
  }

  return (
    <div className="page">
      <Topo titulo={c.name}>
        <Link to={`/clientes/${c.id}/editar`} aria-label="Editar" style={{ fontSize: '1.4rem', textDecoration: 'none' }}>
          ✏️
        </Link>
      </Topo>
      <p className="detalhe">
        {c.phone && <>📞 {c.phone} · </>}
        {c.neighborhood ?? 'Sem bairro'}
        {!c.active && <> · <span className="etiqueta amarela">inativa</span></>}
      </p>
      {hasAddress(c) && <p className="detalhe">{addressText(c)}{c.reference ? ` (${c.reference})` : ''}</p>}

      {notas && (
        <details className="cartao" style={{ marginTop: 8 }}>
          <summary className="detalhe" style={{ cursor: 'pointer' }}>📝 Observações</summary>
          <p style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>{notas}</p>
        </details>
      )}

      <div className={'saldo-topo ' + (c.balance > 0 ? 'deve' : 'zerado')}>
        <div className="rotulo">{c.balance > 0 ? 'Deve' : 'Saldo'}</div>
        <div className="valor">{money(c.balance)}</div>
        {c.last_payment_on && <div className="rotulo">Último pagamento: {dateBR(c.last_payment_on)}</div>}
      </div>

      {c.balance > 0 && (
        <div className="cartao" style={{ marginBottom: 12 }}>
          <div className="item-lista">
            <div>
              <div className="detalhe">Cobrar em {nomeDoMes(mes)} ({descreverRegra(regra)})</div>
              <div className="nome" style={{ fontSize: '1.3rem' }}>{adiado ? '—' : money(resumo.aCobrar)}</div>
              {!adiado && resumo.atrasado > 0 && <div className="detalhe">inclui {money(resumo.atrasado)} de meses anteriores</div>}
              {adiado && <div className="detalhe">{adiado.reason === 'ja_pagou' ? 'Marcada: já pagou o mês' : 'Marcada: cobrar no próximo mês'}</div>}
            </div>
            <div className="direita detalhe">
              {nomeDoMes(somaMeses(mes, 1))}
              <br />
              <b>+ {money(resumo.proximoMes)}</b>
            </div>
          </div>
          <div className="linha" style={{ marginTop: 8 }}>
            {adiado ? (
              <button className="btn contorno pequeno" onClick={() => alternarAdiar('proximo_mes')}>
                Voltar para a cobrança deste mês
              </button>
            ) : (
              <>
                <button className="btn contorno pequeno" onClick={() => alternarAdiar('proximo_mes')}>⏭ Próximo mês</button>
                <button className="btn contorno pequeno" onClick={() => alternarAdiar('ja_pagou')}>✓ Já pagou o mês</button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="grade">
        <Link className="btn" to={`/venda?cliente=${c.id}`}>
          <span className="icone">🛍</span>Venda
        </Link>
        <Link className="btn verde" to={`/recebi?cliente=${c.id}`}>
          <span className="icone">💰</span>Recebi
        </Link>
      </div>
      <div className="linha" style={{ marginTop: 12 }}>
        <WhatsAppBotao nome={c.name} telefone={c.phone} saldo={c.balance} pequeno />
        {hasAddress(c) && (
          <a className="btn claro pequeno" href={mapsSearchLink(c)} target="_blank" rel="noreferrer">
            📍 Endereço
          </a>
        )}
      </div>

      <h2>Ficha</h2>
      {linhas.length === 0 ? (
        <div className="cartao">
          <p><b>Ficha nova.</b> Ela já devia alguma coisa antes do app?</p>
          <label htmlFor="saldo-inicial">Saldo anterior</label>
          <input id="saldo-inicial" inputMode="decimal" placeholder="0,00" value={saldoInicial} onChange={(e) => setSaldoInicial(e.target.value)} />
          {erroSaldo && <p className="erro">{erroSaldo}</p>}
          <button className="btn claro" style={{ marginTop: 10 }} onClick={lancarSaldoInicial}>
            Lançar saldo anterior
          </button>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
        <table className="ficha">
          <thead>
            <tr>
              <th>Data</th>
              <th>Histórico</th>
              <th className="num">Débito</th>
              <th className="num">Crédito</th>
              <th className="num">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr
                key={l.id}
                className={(l.estornado ? 'estornado ' : '') + (l.kind === 'estorno' ? 'estorno ' : '') + (!l.estornado && l.kind !== 'estorno' ? 'tocavel' : '')}
                onClick={() => !l.estornado && l.kind !== 'estorno' && setEditar(l)}
              >
                <td>{dateBR(l.occurred_on).slice(0, 5)}</td>
                <td>{l.quantity ? <b>{l.quantity} </b> : null}{historico(l)}
                  {l.installments && l.installments > 1 ? <span className="etiqueta amarela" style={{ marginLeft: 4 }}>{l.installments}x</span> : null}
                  {l.edited_at ? <span className="detalhe"> ✎</span> : null}
                  {l.first_due_on ? <div className="detalhe">vence {dateBR(l.first_due_on)}</div> : null}
                  {l.notes ? <div className="detalhe">📝 {l.notes}</div> : null}
                </td>
                <td className="num debito">{l.delta > 0 ? money(l.amount).replace('R$ ', '') : ''}</td>
                <td className="num credito">{l.delta < 0 ? money(l.amount).replace('R$ ', '') : ''}</td>
                <td className="num">{money(l.saldo).replace('R$ ', '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
      {linhas.length > 0 && <p className="detalhe" style={{ marginTop: 8 }}>Errou algum lançamento? Toque na linha para editar ou apagar.</p>}

      <EditarLancamento
        lancamento={editar}
        fechar={() => setEditar(null)}
        vencimentoPadraoDe={(d) => vencimentoPadrao(d, regra)}
        salvo={() => {
          setEditar(null)
          recarregar()
        }}
      />
    </div>
  )
}
