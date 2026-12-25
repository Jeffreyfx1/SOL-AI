-- Per-user desks. Market tables stay shared. No wallet secrets live here.
-- user_id is text, matching Better Auth ids and the preview dev user.

create table if not exists user_profiles (
  user_id text primary key,
  email text,
  display_name text,
  role text not null default 'user' check (role in ('user', 'administrator')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  notify_approvals boolean not null default true,
  notify_rejections boolean not null default true,
  notify_risk boolean not null default true,
  notify_market boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists user_wallets (
  user_id text primary key references user_profiles (user_id) on delete cascade,
  address text not null,
  updated_at timestamptz not null default now()
);

create table if not exists user_watchlist (
  user_id text not null references user_profiles (user_id) on delete cascade,
  mint text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, mint)
);

create table if not exists user_notifications (
  id bigserial primary key,
  user_id text not null references user_profiles (user_id) on delete cascade,
  kind text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists user_notifications_user_idx on user_notifications (user_id, created_at desc);

create table if not exists admin_audit_logs (
  id bigserial primary key,
  actor_id text not null,
  action text not null,
  target text,
  detail text,
  created_at timestamptz not null default now()
);

create table if not exists platform_settings (
  id text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
