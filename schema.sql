-- つみあげ用スキーマ（timeboxing と同じ Supabase プロジェクトに追加する）
-- SQL Editor にこのファイルの中身を貼り付けて実行してください。何度実行しても安全です。

-- 趣味
create table if not exists public.hobbies (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null check (char_length(name) between 1 and 20),
  icon        text not null default '⭐',
  color       text not null default '#4f7cff',
  sort_order  int  not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- カレンダーの濃さの基準：auto（記録している量すべての平均）／minutes（時間）／u:単位（その量だけ）
alter table public.hobbies add column if not exists heat_basis text not null default 'auto';

-- 目標（parent_id があれば大目標の下の小目標）
--   kind: habit（習慣）/ total（積み上げ）/ reach（到達）/ check（チェック）
create table if not exists public.hobby_goals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  hobby_id    uuid not null references public.hobbies on delete cascade,
  parent_id   uuid references public.hobby_goals on delete set null,
  title       text not null check (char_length(title) between 1 and 40),
  kind        text not null,                                 -- habit 習慣／total 積み上げ／reach 到達／check チェック／quit 減らす・やめる／stage その段階
  period      text,                                            -- 習慣：毎日／毎週／毎月（制約は下で）
  metric      text,                                          -- 習慣：minutes 時間／days 日数／amount 量（歩・回など。単位は unit）
  target      numeric,                                       -- 目標値
  unit        text check (char_length(unit) <= 10),          -- 単位（個・冊・kg など）
  input_mode  text check (input_mode in ('add', 'total')),   -- 積み上げ：足す／今の合計を入れる
  direction   text check (direction in ('up', 'down')),      -- 到達：上げる／下げる
  start_value numeric,                                       -- 到達：はじめの値
  start_date  date not null default current_date,
  due_date    date,
  status      text not null default 'active' check (status in ('active', 'done', 'dropped')),
  done_at     date,
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now()
);

-- 習慣の数え方に「量」を追加（毎日5000歩など）。既存のテーブルにも効くよう、決まりを作り直す
alter table public.hobby_goals drop constraint if exists hobby_goals_metric_check;
alter table public.hobby_goals add constraint hobby_goals_metric_check check (metric in ('minutes', 'days', 'amount'));

-- 習慣の頻度に「毎月」を追加
alter table public.hobby_goals drop constraint if exists hobby_goals_period_check;
alter table public.hobby_goals add constraint hobby_goals_period_check check (period in ('day', 'week', 'month'));

-- 目標の種類に「減らす・やめる」とその「段階」を追加（禁煙など）
--   quit ：target = 以前の1日の量（基準）、unit_price = 1単位の値段、passive_from = この日以降は記録なしでも0とみなす
--   stage：start_date〜due_date の間、1日 target まで（親は quit）
alter table public.hobby_goals drop constraint if exists hobby_goals_kind_check;
alter table public.hobby_goals add constraint hobby_goals_kind_check check (kind in ('habit', 'total', 'reach', 'check', 'quit', 'stage'));
alter table public.hobby_goals add column if not exists unit_price numeric;
alter table public.hobby_goals add column if not exists passive_from date;

-- 記録（amounts は {目標ID: 量や測定値}）
create table if not exists public.hobby_records (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  hobby_id    uuid not null references public.hobbies on delete cascade,
  day         date not null,
  minutes     int check (minutes between 0 and 1440),
  amounts     jsonb not null default '{}',
  mood        smallint check (mood between 1 and 5),
  note        text check (char_length(note) <= 200),
  photo       text,                                          -- ストレージ上のパス
  created_at  timestamptz not null default now()
);
create index if not exists hobby_records_user_day on public.hobby_records (user_id, day);
-- 記録の内訳：[{name: 'プッシュアップ', value: 30, unit: '回'}, ...]
alter table public.hobby_records add column if not exists items jsonb not null default '[]';

-- 年表（目標の作成・変更・達成・自己ベストなど）
create table if not exists public.hobby_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  hobby_id    uuid not null references public.hobbies on delete cascade,
  goal_id     uuid references public.hobby_goals on delete set null,
  kind        text not null,
  title       text not null,
  detail      text,
  reason      text check (char_length(reason) <= 200),
  day         date not null default current_date,
  created_at  timestamptz not null default now()
);

-- 権限：ログイン済みユーザーのみ（未ログインの anon には付けない）
grant select, insert, update, delete on public.hobbies, public.hobby_goals, public.hobby_records, public.hobby_events to authenticated;
revoke all on public.hobbies, public.hobby_goals, public.hobby_records, public.hobby_events from anon;

-- 行レベルセキュリティ：自分のデータだけ読み書きできる
alter table public.hobbies       enable row level security;
alter table public.hobby_goals   enable row level security;
alter table public.hobby_records enable row level security;
alter table public.hobby_events  enable row level security;

drop policy if exists "own hobbies" on public.hobbies;
create policy "own hobbies" on public.hobbies for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own hobby goals" on public.hobby_goals;
create policy "own hobby goals" on public.hobby_goals for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own hobby records" on public.hobby_records;
create policy "own hobby records" on public.hobby_records for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own hobby events" on public.hobby_events;
create policy "own hobby events" on public.hobby_events for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 写真：非公開のバケット。各ユーザーは「自分のID/」フォルダの中だけ読み書きできる
insert into storage.buckets (id, name, public) values ('hobby-photos', 'hobby-photos', false)
  on conflict (id) do nothing;

drop policy if exists "own hobby photos read" on storage.objects;
create policy "own hobby photos read" on storage.objects for select to authenticated
  using (bucket_id = 'hobby-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own hobby photos write" on storage.objects;
create policy "own hobby photos write" on storage.objects for insert to authenticated
  with check (bucket_id = 'hobby-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own hobby photos delete" on storage.objects;
create policy "own hobby photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'hobby-photos' and (storage.foldername(name))[1] = auth.uid()::text);
