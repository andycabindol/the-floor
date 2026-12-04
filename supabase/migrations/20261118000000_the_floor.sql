-- The Floor: schema for sessions, events, host access, the question library, and storage.
-- All writes go through the Next.js server using the service role.
-- The anon key can read only the public (answer-free) session snapshot and the enabled categories.

-- Sessions ---------------------------------------------------------------------------

create table if not exists public.game_sessions (
  id text primary key,
  version integer not null default 0,
  state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Sanitized snapshot for TVs: no question pool, answers, or alternates.
create table if not exists public.session_public (
  id text primary key references public.game_sessions (id) on delete cascade,
  version integer not null default 0,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.host_sessions (
  id bigserial primary key,
  session_id text not null references public.game_sessions (id) on delete cascade,
  token_hash text not null,
  label text,
  created_at timestamptz not null default now()
);
create index if not exists host_sessions_lookup on public.host_sessions (session_id, token_hash);

create table if not exists public.pair_codes (
  session_id text primary key references public.game_sessions (id) on delete cascade,
  code_hash text,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.game_events (
  id bigserial primary key,
  session_id text not null references public.game_sessions (id) on delete cascade,
  version integer not null,
  type text not null,
  actor text not null check (actor in ('host', 'display', 'system')),
  at bigint not null,
  duel_id text,
  player_id text,
  data jsonb,
  before_state jsonb,
  command_at bigint,
  undoable boolean not null default false,
  undone boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists game_events_session on public.game_events (session_id, id desc);
create index if not exists game_events_undo on public.game_events (session_id, undoable, undone, id desc);

-- Read models derived from the authoritative state (handy for stats and debugging).
create or replace view public.duel_events as
  select id, session_id, duel_id, player_id, type, at, data, undone
  from public.game_events
  where duel_id is not null;

create or replace view public.session_players as
  select s.id as session_id, p.value ->> 'id' as player_id, p.value ->> 'name' as name,
         (p.value ->> 'eliminated')::boolean as eliminated, (p.value ->> 'duelsWon')::int as duels_won,
         (p.value ->> 'bestStreak')::int as best_streak, p.value ->> 'avatarUrl' as avatar_url
  from public.game_sessions s, jsonb_array_elements(s.state -> 'players') p;

create or replace view public.session_grid_cells as
  select s.id as session_id, (c.value ->> 'index')::int as cell_index, (c.value ->> 'row')::int as row_index,
         (c.value ->> 'col')::int as col_index, (c.value ->> 'active')::boolean as active, c.value ->> 'ownerId' as owner_id
  from public.game_sessions s, jsonb_array_elements(s.state -> 'grid' -> 'cells') c
  where s.state -> 'grid' is not null and jsonb_typeof(s.state -> 'grid') = 'object';

-- Atomic, optimistic commit: state + public snapshot + events in one transaction.
create or replace function public.floor_commit(
  p_id text,
  p_expected_version integer,
  p_state jsonb,
  p_public_state jsonb,
  p_events jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  next_version integer := p_expected_version + 1;
  updated integer;
begin
  update game_sessions
     set state = p_state, version = next_version, updated_at = now()
   where id = p_id and version = p_expected_version;
  get diagnostics updated = row_count;
  if updated = 0 then
    return false;
  end if;

  update session_public
     set state = p_public_state, version = next_version, updated_at = now()
   where id = p_id;

  insert into game_events (session_id, version, type, actor, at, duel_id, player_id, data, before_state, command_at, undoable)
  select p_id, next_version, e ->> 'type', e ->> 'actor', (e ->> 'at')::bigint, e ->> 'duel_id', e ->> 'player_id',
         e -> 'data', nullif(e -> 'before_state', 'null'::jsonb), nullif(e ->> 'command_at', '')::bigint,
         coalesce((e ->> 'undoable')::boolean, false)
    from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) e;

  return true;
end;
$$;

revoke all on function public.floor_commit(text, integer, jsonb, jsonb, jsonb) from public, anon, authenticated;

-- Question library ---------------------------------------------------------------------

create table if not exists public.categories (
  id text primary key,
  name text not null,
  group_name text not null default 'custom',
  icon text not null default 'Image',
  description text not null default '',
  enabled boolean not null default true,
  allows_text boolean not null default false,
  sort_order integer not null default 1000,
  cover_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.trivia_questions (
  id text primary key,
  category_id text not null references public.categories (id) on delete cascade,
  answer text not null,
  alternates text[] not null default '{}',
  difficulty text not null default 'easy' check (difficulty in ('easy', 'medium', 'hard')),
  image_url text not null,
  remote_url text,
  thumb_url text,
  width integer,
  height integer,
  creator text not null default '',
  source_url text not null default '',
  license text not null default '',
  license_url text not null default '',
  attribution_required boolean not null default false,
  verified boolean not null default false,
  disabled boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists trivia_questions_category on public.trivia_questions (category_id, sort_order);

-- Row level security ----------------------------------------------------------------------

alter table public.game_sessions enable row level security;
alter table public.session_public enable row level security;
alter table public.host_sessions enable row level security;
alter table public.pair_codes enable row level security;
alter table public.game_events enable row level security;
alter table public.categories enable row level security;
alter table public.trivia_questions enable row level security;

-- Only the sanitized snapshot is readable without the service role (needed for Realtime).
drop policy if exists "public snapshot is readable" on public.session_public;
create policy "public snapshot is readable" on public.session_public for select to anon, authenticated using (true);

drop policy if exists "enabled categories are readable" on public.categories;
create policy "enabled categories are readable" on public.categories for select to anon, authenticated using (enabled);

-- Views run with the owner's rights by default; keep them server-only.
revoke all on public.duel_events, public.session_players, public.session_grid_cells from anon, authenticated;

-- Realtime ---------------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_public'
  ) then
    alter publication supabase_realtime add table public.session_public;
  end if;
end $$;

-- Storage ----------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/png', 'image/webp', 'image/jpeg']),
  ('questions', 'questions', true, 8388608, array['image/png', 'image/webp', 'image/jpeg'])
on conflict (id) do nothing;
