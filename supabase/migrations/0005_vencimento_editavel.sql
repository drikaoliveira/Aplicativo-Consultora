-- Vencimento editável por lançamento (venda ou saldo anterior).
-- Vazio = padrão (data de cobrança do mês seguinte, ex.: 5º dia útil).
-- Quando preenchido, a 1ª parcela vence nessa data e as seguintes no mesmo dia dos meses seguintes.
alter table public.entries
  add column if not exists first_due_on date;
