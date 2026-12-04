export interface FormCobranca {
  regra: 'padrao' | 'dia' | 'dia_util'
  dia: string
  mensal: string
}

export const cobrancaVazia: FormCobranca = { regra: 'padrao', dia: '', mensal: '' }

/** Dia de cobrança da cliente (ou o padrão) e quanto ela paga por mês do saldo antigo. */
export default function CamposCobranca({ form, mudar, comMensal = true }: { form: FormCobranca; mudar: (f: FormCobranca) => void; comMensal?: boolean }) {
  return (
    <>
      <label htmlFor="regra">Dia de cobrança</label>
      <select id="regra" value={form.regra} onChange={(e) => mudar({ ...form, regra: e.target.value as FormCobranca['regra'] })}>
        <option value="padrao">O mesmo de todas (padrão)</option>
        <option value="dia">Um dia fixo do mês</option>
        <option value="dia_util">Um dia útil do mês (ex.: 5º dia útil)</option>
      </select>
      {form.regra !== 'padrao' && (
        <div className="linha" style={{ marginTop: 8, alignItems: 'center' }}>
          <input
            aria-label="Dia"
            inputMode="numeric"
            style={{ flex: '0 0 90px' }}
            placeholder={form.regra === 'dia' ? '10' : '5'}
            value={form.dia}
            onChange={(e) => mudar({ ...form, dia: e.target.value.replace(/\D/g, '').slice(0, 2) })}
          />
          <span className="detalhe">{form.regra === 'dia' ? 'dia do mês' : 'º dia útil'}</span>
        </div>
      )}
      {comMensal && (
        <>
          <label htmlFor="mensal">
            Paga por mês do saldo antigo <span className="opcional">(opcional)</span>
          </label>
          <input id="mensal" inputMode="decimal" placeholder="Ex.: 50,00" value={form.mensal} onChange={(e) => mudar({ ...form, mensal: e.target.value })} />
          <p className="detalhe">Se ficar em branco, o saldo antigo todo aparece para cobrar.</p>
        </>
      )}
    </>
  )
}
