-- SOL-AI persistent schema. Applied to Neon on deploy and PGLite in preview.

create table if not exists tokens (
  mint text primary key,
  symbol text not null default '',
  name text not null default '',
  dev_wallet text,
  source text not null,
  pair_address text,
  dex text,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  classification text,
  last_decision text,
  last_confidence double precision
);

create table if not exists token_snapshots (
  id bigserial primary key,
  mint text not null references tokens (mint),
  captured_at timestamptz not null default now(),
  price_usd double precision,
  liquidity_usd double precision,
  volume_24h double precision,
  holders integer,
  buys integer,
  sells integer,
  market_cap double precision,
  top_holder_pct double precision,
  payload jsonb not null
);
create index if not exists token_snapshots_mint_time_idx on token_snapshots (mint, captured_at desc);

create table if not exists agent_reports (
  id bigserial primary key,
  mint text not null,
  agent text not null,
  source text not null,
  stance text not null,
  confidence double precision not null,
  findings jsonb not null,
  evidence jsonb not null,
  missing jsonb not null,
  explanation text not null,
  created_at timestamptz not null default now()
);
create index if not exists agent_reports_mint_time_idx on agent_reports (mint, created_at desc);

create table if not exists decisions (
  id bigserial primary key,
  mint text not null,
  decision text not null,
  confidence double precision not null,
  reasons jsonb not null,
  disagreements jsonb not null,
  source text not null,
  created_at timestamptz not null default now()
);
create index if not exists decisions_mint_time_idx on decisions (mint, created_at desc);
create index if not exists decisions_time_idx on decisions (created_at desc);

create table if not exists dev_investigations (
  id bigserial primary key,
  wallet text not null,
  mint text,
  summary jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists dev_investigations_wallet_idx on dev_investigations (wallet, created_at desc);

create table if not exists paper_account (
  id text primary key,
  cash_usd double precision not null,
  peak_equity double precision not null,
  max_drawdown double precision not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists paper_positions (
  mint text primary key,
  symbol text not null,
  tokens double precision not null,
  cost_usd double precision not null,
  entry_price double precision not null,
  entry_effective_price double precision not null,
  entry_liquidity double precision,
  fee_usd double precision not null,
  slippage_bps integer not null,
  opened_at timestamptz not null default now(),
  decision_id bigint
);

create table if not exists paper_trades (
  id bigserial primary key,
  mint text not null,
  symbol text not null,
  side text not null,
  amount_usd double precision not null,
  price double precision not null,
  effective_price double precision not null,
  fee_usd double precision not null,
  slippage_bps integer not null,
  tokens double precision not null,
  pnl_usd double precision,
  reason text,
  signal text not null,
  simulated boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists paper_trades_time_idx on paper_trades (created_at desc);

create table if not exists equity_points (
  id bigserial primary key,
  equity double precision not null,
  cash double precision not null,
  captured_at timestamptz not null default now()
);
create index if not exists equity_points_time_idx on equity_points (captured_at desc);

create table if not exists activities (
  id bigserial primary key,
  level text not null,
  kind text not null,
  message text not null,
  mint text,
  created_at timestamptz not null default now()
);
create index if not exists activities_time_idx on activities (created_at desc);

create table if not exists notifications (
  id bigserial primary key,
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_time_idx on notifications (created_at desc);

create table if not exists settings (
  id text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists jobs (
  id bigserial primary key,
  kind text not null,
  payload jsonb not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  run_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_status_run_idx on jobs (status, run_at);

create table if not exists wallet_lookups (
  id bigserial primary key,
  address text not null,
  sol_balance double precision,
  token_count integer,
  queried_at timestamptz not null default now()
);
create index if not exists wallet_lookups_address_idx on wallet_lookups (address, queried_at desc);

create table if not exists performance_stats (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
