import { useEffect, useState } from 'react'
import { getSettings, saveSettings } from '../lib/api'
import { dateBR, todayISO } from '../lib/format'
import { dataCobranca, mesDe, nomeDoMes, somaMeses, type Regra } from '../lib/mensal'
import Topo from '../components/Topo'

export default function DataCobranca() {
  const [regra, setRegra] = useState<Regra | null>(null)
  const [dia, setDia] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    getSettings().then((r) => {
      setRegra(r)
      setDia(String(r.day))
    })
  }, [])

  if (!regra) return <div className="carregando">Carregando…</div>
  const n = Number(dia)
  const valido = n >= 1 && n <= (regra.rule === 'dia' ? 31 : 22)
  const mes = mesDe(todayISO())

  async function salvar() {
    if (!regra || !valido) return setErro('Digite um dia válido.')
    setErro(null)
    try {
      await saveSettings({ rule: regra.rule, day: n })
      setMsg('Data de cobrança salva.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="page">
      <Topo titulo="📅 Data de cobrança" />
      <p className="detalhe">Vale para todas as clientes, menos as que têm um dia próprio (na ficha → ✏️).</p>
      <div className="pilha" style={{ marginTop: 12 }}>
        <button className={'btn pequeno ' + (regra.rule === 'dia_util' ? '' : 'contorno')} onClick={() => setRegra({ ...regra, rule: 'dia_util' })}>
          Dia útil do mês (ex.: 5º dia útil)
        </button>
        <button className={'btn pequeno ' + (regra.rule === 'dia' ? '' : 'contorno')} onClick={() => setRegra({ ...regra, rule: 'dia' })}>
          Dia fixo do mês (ex.: dia 10)
        </button>
      </div>
      <div className="linha" style={{ marginTop: 14, alignItems: 'center' }}>
        <input aria-label="Dia" inputMode="numeric" style={{ flex: '0 0 90px' }} value={dia} onChange={(e) => setDia(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        <span>{regra.rule === 'dia' ? 'dia do mês' : 'º dia útil'}</span>
      </div>
      {valido && (
        <p className="detalhe" style={{ marginTop: 10 }}>
          {nomeDoMes(mes)}: {dateBR(dataCobranca(mes, { rule: regra.rule, day: n }))} · {nomeDoMes(somaMeses(mes, 1))}:{' '}
          {dateBR(dataCobranca(somaMeses(mes, 1), { rule: regra.rule, day: n }))}
          {regra.rule === 'dia_util' && ' (feriados não são descontados)'}
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
      {msg && <p className="sucesso">{msg}</p>}
      <button className="btn" style={{ marginTop: 16 }} onClick={salvar}>
        Salvar
      </button>
    </div>
  )
}
