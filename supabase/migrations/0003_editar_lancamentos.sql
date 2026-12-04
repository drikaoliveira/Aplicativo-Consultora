-- Permite EDITAR e APAGAR lançamentos pela ficha (decisão da Adriana, 04/12/2026).
-- O saldo continua sendo calculado (soma dos lançamentos), então se ajusta sozinho.
-- Nada some sem rastro: cada edição/remoção guarda o valor antigo em entry_history.
-- "Apagar" esconde o lançamento (deleted_at), não remove a linha do banco.

alter table public.entries
  add column if not exists deleted_at timestamptz,
  add column if not exists edited_at  timestamptz;

create table if not exists public.entry_history (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null references public.entries(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  action      text not null check (action in ('editado', 'apagado')),
  old_data    jsonb not null,
  new_data    jsonb,
  changed_at  timestamptz not null default now()
);
create index if not exists entry_history_entry_idx on public.entry_history (entry_id);

alter table public.entry_history enable row level security;
create policy "entry_history: ler" on public.entry_history
  for select to authenticated using (user_id = auth.uid());

-- Regras da edição + registro no histórico.
create or replace function public.entries_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id <> old.user_id or new.customer_id <> old.customer_id
     or new.kind <> old.kind or new.reverses_entry_id is distinct from old.reverses_entry_id then
    raise exception 'Só é possível alterar valor, descrição, quantidade, data e forma de pagamento';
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

drop trigger if exists entries_before_update on public.entries;
create trigger entries_before_update
  before update on public.entries
  for each row execute function public.entries_before_update();

create policy "entries: editar" on public.entries
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Saldos sem os lançamentos apagados.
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
  min(e.occurred_on) filter (where e.kind in ('venda','saldo_anterior') and r.id is null) as first_debit_on
from public.customers c
left join public.entries e on e.customer_id = c.id and e.deleted_at is null
left join public.entries r on r.reverses_entry_id = e.id and r.deleted_at is null
group by c.id;
