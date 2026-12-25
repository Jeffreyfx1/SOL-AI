-- Attach verified wallet fills to the account that recorded them.
-- Older rows stay unowned (user_id null) and are not shown on a personal desk.

alter table paper_trades add column if not exists user_id text;

create index if not exists paper_trades_user_idx on paper_trades (user_id, created_at desc);
