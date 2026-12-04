import { Link } from 'react-router-dom'
import { agruparPorBairro, chaveBairro } from '../lib/cobranca'
import { dateBR, money } from '../lib/format'
import { nomeDoMes } from '../lib/mensal'
import { useCobranca } from '../components/useCobranca'

export default function Cobrar() {
  const { dados, erro, carregando, mes } = useCobranca()
  const ativos = (dados?.clientes ?? []).filter((c) => c.active)
  const grupos = agruparPorBairro(ativos.filter((c) => !c.adiado), undefined, (c) => c.resumo.aCobrar)
  const total = grupos.reduce((s, g) => s + g.total, 0)
  const adiados = ativos.filter((c) => c.adiado)

  return (
    <div className="page">
      <h1>📍 Cobrar em {nomeDoMes(mes)}</h1>
      {erro && <p className="erro">{erro}</p>}
      {carregando && <p className="carregando">Carregando…</p>}
      {!carregando && grupos.length === 0 && <p className="vazio">Nada para cobrar este mês. 🎉</p>}
      {grupos.length > 0 && (
        <p className="detalhe" style={{ marginBottom: 12 }}>
          {money(total)} para cobrar em {grupos.length} {grupos.length === 1 ? 'bairro' : 'bairros'}. Toque no bairro para ver as clientes.
        </p>
      )}
      {grupos.map((g) => (
        <Link key={g.bairro} className="cartao" to={`/cobrar/${encodeURIComponent(chaveBairro(g.bairro))}`}>
          <div className="item-lista">
            <div>
              <div className="nome" style={{ textTransform: 'uppercase' }}>{g.bairro}</div>
              <div className="detalhe">
                {g.clientes.length} {g.clientes.length === 1 ? 'cliente' : 'clientes'}
              </div>
            </div>
            <div className="direita">
              <div className="valor-devido">{money(g.total)}</div>
              <div className="detalhe">a cobrar ›</div>
            </div>
          </div>
        </Link>
      ))}

      {adiados.length > 0 && (
        <>
          <h2>Fora da cobrança deste mês ({adiados.length})</h2>
          {adiados.map((c) => (
            <Link key={c.id} className="cartao" to={`/clientes/${c.id}`}>
              <div className="item-lista">
                <div>
                  <div className="nome">{c.name}</div>
                  <div className="detalhe">{c.adiado?.reason === 'ja_pagou' ? 'Já pagou o mês' : 'Cobrar no próximo mês'}</div>
                </div>
                <div className="direita detalhe">saldo {money(c.balance)}</div>
              </div>
            </Link>
          ))}
        </>
      )}
      {dados && ativos.length > 0 && (
        <p className="detalhe" style={{ marginTop: 16 }}>
          Data de cobrança padrão: {dateBR(ativos[0].resumo.dataCobranca)} (mude em Mais → Data de cobrança).
        </p>
      )}
    </div>
  )
}
