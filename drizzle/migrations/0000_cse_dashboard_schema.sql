create type public.app_role as enum ('admin');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create or replace function public.admin_exists()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where role = 'admin')
$$;
revoke execute on function public.admin_exists() from public;
grant execute on function public.admin_exists() to anon, authenticated, service_role;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.user_roles where role = 'admin') then
    raise exception 'Sign-up is closed: this dashboard has a single owner account';
  end if;
  insert into public.user_roles (user_id, role) values (new.id, 'admin');
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.securities (
  symbol text primary key,
  stock_id integer,
  name text not null default '',
  type text not null default 'N',
  sector text,
  active boolean not null default true,
  backfill_attempted_at timestamptz,
  backfill_error text,
  updated_at timestamptz not null default now()
);

create table public.daily_prices (
  symbol text not null,
  date date not null,
  close double precision not null,
  high double precision,
  low double precision,
  volume double precision,
  turnover double precision,
  primary key (symbol, date)
);
create index daily_prices_date_idx on public.daily_prices (date);

create table public.index_daily (
  code text not null,
  date date not null,
  value double precision not null,
  change_pct double precision,
  primary key (code, date)
);

create table public.predictions (
  symbol text not null,
  for_date date not null,
  predicted_return_pct double precision not null,
  lo_pct double precision not null,
  hi_pct double precision not null,
  backtest_hit_rate double precision,
  resid_std_pct double precision,
  n_validation integer,
  model_version text not null,
  created_at timestamptz not null default now(),
  primary key (symbol, for_date)
);
create index predictions_for_date_idx on public.predictions (for_date);

create table public.model_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  model_version text not null,
  for_date date not null,
  n_predicted integer not null default 0,
  n_skipped integer not null default 0,
  report jsonb not null default '{}'::jsonb
);

create table public.market_snapshot (
  id integer primary key default 1 check (id = 1),
  fetched_at timestamptz not null default now(),
  session_date date,
  data jsonb not null
);

create table public.holidays (
  date date primary key,
  name text not null default ''
);

create table public.message_log (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  sent_at timestamptz not null default now(),
  ok boolean not null,
  payload text not null default '',
  error text
);
create index message_log_sent_at_idx on public.message_log (sent_at desc);

create table public.data_health (
  endpoint text primary key,
  ok boolean not null,
  last_ok_at timestamptz,
  last_error_at timestamptz,
  error text,
  raw_sample text,
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  user_id uuid,
  action text not null,
  detail text
);
create index audit_log_at_idx on public.audit_log (at desc);

create table public.app_settings (
  key text primary key,
  value text not null default ''
);

grant select on public.securities, public.daily_prices, public.index_daily, public.predictions, public.model_runs,
  public.market_snapshot, public.holidays, public.message_log, public.data_health, public.audit_log, public.app_settings to authenticated;
grant all on public.securities, public.daily_prices, public.index_daily, public.predictions, public.model_runs,
  public.market_snapshot, public.holidays, public.message_log, public.data_health, public.audit_log, public.app_settings to service_role;

alter table public.securities enable row level security;
alter table public.daily_prices enable row level security;
alter table public.index_daily enable row level security;
alter table public.predictions enable row level security;
alter table public.model_runs enable row level security;
alter table public.market_snapshot enable row level security;
alter table public.holidays enable row level security;
alter table public.message_log enable row level security;
alter table public.data_health enable row level security;
alter table public.audit_log enable row level security;
alter table public.app_settings enable row level security;

create policy "Admin reads securities" on public.securities for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads daily_prices" on public.daily_prices for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads index_daily" on public.index_daily for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads predictions" on public.predictions for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads model_runs" on public.model_runs for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads market_snapshot" on public.market_snapshot for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads holidays" on public.holidays for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads message_log" on public.message_log for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads data_health" on public.data_health for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads audit_log" on public.audit_log for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin reads app_settings" on public.app_settings for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.security_stats()
returns table (symbol text, sessions integer, last_date date, last_close double precision, close_1m double precision, hi_52w double precision, lo_52w double precision, changes_60 integer)
language sql stable security invoker set search_path = public as $$
  with r as (
    select d.symbol, d.date, d.close,
           row_number() over (partition by d.symbol order by d.date desc) as rn,
           lag(d.close) over (partition by d.symbol order by d.date) as prev
    from public.daily_prices d
    where d.date > current_date - 400
  )
  select r.symbol,
         count(*)::int,
         max(r.date),
         max(r.close) filter (where r.rn = 1),
         max(r.close) filter (where r.rn = 22),
         max(r.close) filter (where r.rn <= 250),
         min(r.close) filter (where r.rn <= 250),
         (count(*) filter (where r.rn <= 60 and r.prev is not null and r.close <> r.prev))::int
  from r group by r.symbol
$$;

create or replace function public.avg_stock_returns()
returns table (date date, avg_ret double precision, n integer)
language sql stable security invoker set search_path = public as $$
  with r as (
    select d.date, d.close / nullif(lag(d.close) over (partition by d.symbol order by d.date), 0) - 1 as ret
    from public.daily_prices d
  )
  select r.date, avg(r.ret), count(*)::int
  from r where r.ret is not null
  group by r.date having count(*) >= 20
  order by r.date
$$;

create or replace function public.price_series(_symbols text[])
returns table (symbol text, dates date[], closes double precision[], volumes double precision[])
language sql stable security invoker set search_path = public as $$
  select d.symbol,
         array_agg(d.date order by d.date),
         array_agg(d.close order by d.date),
         array_agg(coalesce(d.volume, 0) order by d.date)
  from public.daily_prices d
  where d.symbol = any(_symbols)
  group by d.symbol
$$;

revoke execute on function public.security_stats() from public, anon;
revoke execute on function public.avg_stock_returns() from public, anon;
revoke execute on function public.price_series(text[]) from public, anon;
grant execute on function public.security_stats() to authenticated, service_role;
grant execute on function public.avg_stock_returns() to authenticated, service_role;
grant execute on function public.price_series(text[]) to authenticated, service_role;