-- Cobrança mensal: data de cobrança, parcelas, observação na venda,
-- valor mensal do saldo antigo e "cobrar no próximo mês / já pagou o mês".
-- O saldo total continua sendo a soma dos lançamentos; o "valor do mês"
-- é calculado no app a partir destas informações.

-- Regra padrão de cobrança da consultora (padrão: 5º dia útil).
create table if not exists public.consultant_settings (
  user_id   uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  due_rule  text not null default 'dia_util' check (due_rule in ('dia', 'dia_util')),
  due_day   int  not null default 5 check (due_day between 1 and 31),
  updated_at timestamptz not null default now()
);
alter table public.consultant_settings enable row level security;
create policy "settings: dona" on public.consultant_settings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Por cliente: dia próprio de cobrança (opcional) e valor por mês do saldo antigo.
alter table public.customers
  add column if not exists due_rule text check (due_rule is null or due_rule in ('dia', 'dia_util')),
  add column if not exists due_day int check (due_day is null or due_day between 1 and 31),
  add column if not exists monthly_amount numeric(10,2) check (monthly_amount is null or monthly_amount > 0);

-- Por lançamento: observação e número de parcelas (vendas).
alter table public.entries
  add column if not exists notes text,
  add column if not exists installments int not null default 1 check (installments between 1 and 24);

-- Permite editar a observação e as parcelas na edição do lançamento.
create or replace function public.entries_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id <> old.user_id or new.customer_id <> old.customer_id
     or new.kind <> old.kind or new.reverses_entry_id is distinct from old.reverses_entry_id then
    raise exception 'Só é possível alterar valor, descrição, quantidade, data, parcelas, observação e forma de pagamento';
  end if;
  if old.deleted_at is not null then
    raise exception 'Lançamento já apagado';
  end if;
  if old.kind = 'estorno' then
    raise exception 'Correções antigas não podem ser editadas';
  end if;
  if exists (select 1 from public.entries r where r.reverses_entry_id = old.id) then
    raise exception 'Este lançamento já foi corrigido do jeito antigo e não pode ser editado';
  end if;

  if new.deleted_at is not null then
    insert into public.entry_history (entry_id, user_id, action, old_data)
    values (old.id, old.user_id, 'apagado', to_jsonb(old));
    return new;
  end if;

  if new.amount <= 0 then
    raise exception 'O valor precisa ser maior que zero';
  end if;
  new.delta := case when new.kind = 'pagamento' then -new.amount else new.amount end;
  new.edited_at := now();
  insert into public.entry_history (entry_id, user_id, action, old_data, new_data)
  values (old.id, old.user_id, 'editado', to_jsonb(old), to_jsonb(new));
  return new;
end $$;

-- "Cobrar no próximo mês" ou "já pagou o mês", por cliente e mês (AAAA-MM).
create table if not exists public.collection_skips (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  month       text not null check (month ~ '^\d{4}-\d{2}$'),
  reason      text not null check (reason in ('proximo_mes', 'ja_pagou')),
  created_at  timestamptz not null default now(),
  primary key (customer_id, month)
);
alter table public.collection_skips enable row level security;
create policy "skips: dona" on public.collection_skips
  for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()));

-- View de saldos com os campos de cobrança (colunas novas no final).
create or replace view public.customer_balances
with (security_invoker = true) as
select
  c.id,
  c.user_id,
  c.name,
  c.phone,
  c.street, c.number, c.complement, c.neighborhood, c.city, c.reference,
  c.active,
  coalesce(sum(e.delta), 0)::numeric(10,2)                                   as balance,
  max(e.occurred_on) filter (where e.kind = 'pagamento' and r.id is null)    as last_payment_on,
  max(e.occurred_on)                                                         as last_entry_on,
  min(e.occurred_on) filter (where e.kind in ('venda','saldo_anterior') and r.id is null) as first_debit_on,
  c.due_rule,
  c.due_day,
  c.monthly_amount
from public.customers c
left join public.entries e on e.customer_id = c.id and e.deleted_at is null
left join public.entries r on r.reverses_entry_id = e.id and r.deleted_at is null
group by c.id;
