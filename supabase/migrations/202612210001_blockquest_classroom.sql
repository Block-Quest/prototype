begin;

create table public.quests (
  join_code text primary key check (join_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  publish_id uuid not null unique,
  title text not null check (char_length(title) between 1 and 100),
  subject text not null,
  topic text not null,
  game_config jsonb not null check (
    jsonb_typeof(game_config) = 'object'
    and not (game_config ?| array['source', 'evidence', 'selectionReason'])
    and coalesce(jsonb_array_length(game_config #> '{puzzle,targets}') between 1 and 4, false)
  ),
  expires_at timestamptz not null default (now() + interval '14 days')
);

create table public.quest_sessions (
  join_code text not null references public.quests(join_code) on delete cascade,
  callsign text not null check (callsign ~ '^[A-Z][a-z]+ [A-Z][a-z]+ [1-9][0-9]{0,2}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  current_stage smallint not null default 0 check (current_stage between 0 and 2),
  retries_by_step integer[] not null,
  completed boolean not null default false,
  primary key (join_code, callsign),
  check (cardinality(retries_by_step) between 1 and 4),
  check (array_position(retries_by_step, null) is null),
  check (0 <= all(retries_by_step) and 999 >= all(retries_by_step))
);

alter table public.quests enable row level security;
alter table public.quest_sessions enable row level security;
revoke all on public.quests, public.quest_sessions from anon, authenticated;
grant select, insert on public.quests to service_role;
grant select on public.quest_sessions to service_role;

-- The publishable key grants only exact-code lookup of active teaching material.
create function public.bq_find_quest(code text)
returns table (join_code text, title text, subject text, topic text, game_config jsonb)
language sql stable security definer set search_path = ''
as $$
  select q.join_code, q.title, q.subject, q.topic, q.game_config
    from public.quests q where q.join_code = code and q.expires_at > now();
$$;
revoke all on function public.bq_find_quest(text) from public, anon, authenticated;
grant execute on function public.bq_find_quest(text) to anon;

create function public.bq_create_session(code text, alias text, digest text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  steps integer;
begin
  select jsonb_array_length(q.game_config #> '{puzzle,targets}') into steps
    from public.quests q where q.join_code = code and q.expires_at > now() for update;
  if steps is null then
    raise exception using errcode = 'P0002', message = 'Quest closed';
  end if;
  if (select count(*) from public.quest_sessions s where s.join_code = code) >= 150 then
    raise exception using errcode = '54000', message = 'Session limit reached';
  end if;
  insert into public.quest_sessions (join_code, callsign, token_hash, retries_by_step)
    values (code, alias, digest, array_fill(0, array[steps]))
    on conflict (join_code, callsign) do nothing;
  return found;
end;
$$;
revoke all on function public.bq_create_session(text, text, text) from public, anon, authenticated;
grant execute on function public.bq_create_session(text, text, text) to service_role;

-- Cumulative updates are idempotent and cannot rewind progress if delivered out of order.
create function public.bq_upsert_progress(code text, digest text, stage integer, retries integer[], done boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.quest_sessions s
     set current_stage = greatest(s.current_stage, stage),
         retries_by_step = array(
           select greatest(s.retries_by_step[i], retries[i])
             from generate_subscripts(s.retries_by_step, 1) as indices(i) order by i
         ),
         completed = s.completed or done
   where s.join_code = code and s.token_hash = digest
     and cardinality(s.retries_by_step) = cardinality(retries)
     and exists (select 1 from public.quests q where q.join_code = code and q.expires_at > now());
  return found;
end;
$$;
revoke all on function public.bq_upsert_progress(text, text, integer, integer[], boolean) from public, anon, authenticated;
grant execute on function public.bq_upsert_progress(text, text, integer, integer[], boolean) to service_role;

commit;
