import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { setSkip } from '../lib/api'
import { agruparPorBairro, chaveBairro, etiquetaDias } from '../lib/cobranca'
import { money } from '../lib/format'
import { addressText, hasAddress, MAX_ROUTE_STOPS, mapsRouteLink } from '../lib/links'
import { useCobranca } from '../components/useCobranca'
import Topo from '../components/Topo'
import WhatsAppBotao from '../components/WhatsAppBotao'

export default function CobrarBairro() {
  const { bairro = '' } = useParams()
  const { dados, erro, carregando, recarregar, mes } = useCobranca()
  const grupo = agruparPorBairro((dados?.clientes ?? []).filter((c) => c.active && !c.adiado), undefined, (c) => c.resumo.aCobrar).find(
    (g) => chaveBairro(g.bairro) === bairro,
  )
  const [erroAdiar, setErroAdiar] = useState<string | null>(null)

  async function adiar(id: string, motivo: 'proximo_mes' | 'ja_pagou') {
    setErroAdiar(null)
    try {
      await setSkip(id, mes, motivo)
      recarregar()
    } catch (e) {
      setErroAdiar(e instanceof Error ? e.message : String(e))
    }
  }
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())

  const clientes = grupo?.clientes ?? []
  const escolhidas = clientes.filter((c) => marcadas.has(c.id))
  const rota = mapsRouteLink(escolhidas)
  const semEndereco = escolhidas.filter((c) => !hasAddress(c)).length

  function alternar(id: string) {
    setMarcadas((m) => {
      const n = new Set(m)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  return (
    <div className="page">
      <Topo titulo={grupo?.bairro ?? 'Bairro'} />
      {erro && <p className="erro">{erro}</p>}
      {erroAdiar && <p className="erro">{erroAdiar}</p>}
      {carregando && <p className="carregando">Carregando…</p>}
      {grupo && (
        <p className="detalhe">
          {clientes.length} {clientes.length === 1 ? 'cliente' : 'clientes'} · <b>{money(grupo.total)}</b> a cobrar este mês. Marque quem você vai visitar e
          monte a rota.
        </p>
      )}
      {!carregando && !grupo && <p className="vazio">Ninguém devendo neste bairro.</p>}

      {clientes.map((c) => {
        const et = etiquetaDias(c.dias)
        return (
          <div key={c.id} className="cartao">
            <label className="check" style={{ margin: 0, fontWeight: 400 }}>
              <input type="checkbox" checked={marcadas.has(c.id)} onChange={() => alternar(c.id)} />
              <div style={{ flex: 1 }}>
                <div className="item-lista">
                  <div>
                    <div className="nome">{c.name}</div>
                    <div className="detalhe">{hasAddress(c) ? addressText(c) : 'Sem endereço'}</div>
                  </div>
                  <div className="direita">
                    <div className="valor-devido">{money(c.valor)}</div>
                    {c.valor !== c.balance && <div className="detalhe">saldo {money(c.balance)}</div>}
                  </div>
                </div>
                <span className={`etiqueta ${et.cor}`}>{et.texto}</span>
                {c.resumo.atrasado > 0 && c.resumo.atrasado < c.valor && (
                  <span className="etiqueta vermelha" style={{ marginLeft: 6 }}>{money(c.resumo.atrasado)} atrasado</span>
                )}
              </div>
            </label>
            <div className="linha" style={{ marginTop: 10 }}>
              <WhatsAppBotao nome={c.name} telefone={c.phone} saldo={c.balance} pequeno />
              <Link className="btn verde pequeno" to={`/recebi?cliente=${c.id}`}>
                💰 Recebi
              </Link>
            </div>
            <div className="linha" style={{ marginTop: 8 }}>
              <button className="btn contorno pequeno" onClick={() => adiar(c.id, 'proximo_mes')}>
                ⏭ Próximo mês
              </button>
              <button className="btn contorno pequeno" onClick={() => adiar(c.id, 'ja_pagou')}>
                ✓ Já pagou o mês
              </button>
            </div>
            <Link to={`/clientes/${c.id}`} className="detalhe" style={{ display: 'block', marginTop: 8 }}>
              Ver ficha ›
            </Link>
          </div>
        )
      })}

      {clientes.length > 0 && (
        <div style={{ position: 'sticky', bottom: 'calc(84px + env(safe-area-inset-bottom))', marginTop: 16 }}>
          {semEndereco > 0 && <p className="aviso">{semEndereco} escolhida(s) sem endereço ficam fora da rota.</p>}
          {escolhidas.length > MAX_ROUTE_STOPS && (
            <p className="aviso">O Google Maps aceita até {MAX_ROUTE_STOPS} paradas por rota. As primeiras {MAX_ROUTE_STOPS} entram.</p>
          )}
          <a
            className="btn"
            href={rota ?? undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!rota}
            style={!rota ? { opacity: 0.5, pointerEvents: 'none' } : undefined}
          >
            🗺 Abrir rota ({escolhidas.length})
          </a>
        </div>
      )}
    </div>
  )
}
