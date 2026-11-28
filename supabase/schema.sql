-- Dürüst Istanbul: Datenbank-Schema für Supabase
-- Einmal im SQL-Editor des Supabase-Projekts ausführen, danach seed.sql.
-- Alle Tabellen tragen das Präfix ist_, damit sie auch in einem
-- bestehenden Projekt neben anderen Tabellen liegen können.

-- Admins (nur per SQL pflegbar) ------------------------------------
-- Admin eintragen: insert into public.ist_admins (user_id) values ('<UUID aus Authentication → Users>');
create table if not exists public.ist_admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.ist_admins enable row level security;
-- keine Policies: niemand kann die Tabelle über die App lesen oder ändern

create or replace function public.ist_am_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ist_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.ist_am_admin() from public;
grant execute on function public.ist_am_admin() to anon, authenticated;

-- Profile -----------------------------------------------------------
create table if not exists public.ist_profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'Tourist' check (char_length(name) between 1 and 40),
  role text not null default 'tourist' check (role in ('tourist','anbieter')),
  created_at timestamptz not null default now()
);
alter table public.ist_profiles enable row level security;
create policy "ist_profiles lesen" on public.ist_profiles for select using (true);
create policy "ist_profiles anlegen" on public.ist_profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "ist_profiles ändern" on public.ist_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Orte und Geschäfte -------------------------------------------------
create table if not exists public.ist_places (
  id uuid primary key default gen_random_uuid(),
  owner uuid default auth.uid() references auth.users on delete cascade, -- leer bei recherchierten Orten
  kind text not null check (kind in ('tipp','anbieter','redaktion')),
  name text not null check (char_length(name) between 2 and 80),
  cat text not null check (char_length(cat) <= 40),
  dist text not null check (char_length(dist) <= 40),
  addr text not null default '' check (char_length(addr) <= 160),
  descr text not null default '' check (char_length(descr) <= 600),
  items jsonb not null default '[]'::jsonb
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30),
  info jsonb not null default '{}'::jsonb check (jsonb_typeof(info) = 'object'), -- level, descr/tip je Sprache, src
  level smallint check (level between 1 and 4), -- Preisniveau 1 günstig … 4 sehr teuer
  status text not null default 'neu' check (status in ('neu','ok','warn')), -- nur Admin
  star boolean not null default false, -- nur Admin
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ist_places_owner_idx on public.ist_places (owner);
alter table public.ist_places enable row level security;
create policy "ist_places lesen" on public.ist_places for select using (true);
create policy "ist_places anlegen" on public.ist_places for insert to authenticated
  with check (
    owner = (select auth.uid())
    and kind in ('tipp','anbieter')
    and (kind = 'tipp' or exists (
      select 1 from public.ist_profiles pr where pr.id = (select auth.uid()) and pr.role = 'anbieter'))
  );
create policy "ist_places ändern" on public.ist_places for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()) and kind in ('tipp','anbieter'));
create policy "ist_places löschen" on public.ist_places for delete to authenticated
  using (owner = (select auth.uid()) or (select public.ist_am_admin()));

-- Nutzer dürfen status, star und info nie selbst setzen: nur diese Spalten sind beschreibbar
revoke insert, update on public.ist_places from anon, authenticated;
grant insert (kind, name, cat, dist, addr, descr, items, level) on public.ist_places to authenticated;
grant update (name, cat, dist, addr, descr, items, level, updated_at) on public.ist_places to authenticated;

-- Einstufung und Stars: ausschließlich Admins
create or replace function public.ist_admin_set(p_place uuid, p_status text, p_star boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.ist_am_admin() then raise exception 'not allowed'; end if;
  if p_status not in ('neu','ok','warn') then raise exception 'bad status'; end if;
  update public.ist_places set status = p_status, star = p_star where id = p_place;
end;
$$;
revoke all on function public.ist_admin_set(uuid, text, boolean) from public;
grant execute on function public.ist_admin_set(uuid, text, boolean) to authenticated;

-- Bewertungen (eine pro Person und Ort, nicht für eigene Einträge) ---
create table if not exists public.ist_ratings (
  place_id uuid not null references public.ist_places on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  stars int not null check (stars between 1 and 5),
  kept boolean,
  body text not null default '' check (char_length(body) <= 600),
  photo text check (photo is null or (char_length(photo) <= 400 and photo like '%/storage/v1/object/public/ist-photos/%')),
  created_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
create index if not exists ist_ratings_user_idx on public.ist_ratings (user_id);
alter table public.ist_ratings enable row level security;
create policy "ist_ratings lesen" on public.ist_ratings for select using (true);
create policy "ist_ratings anlegen" on public.ist_ratings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not exists (select 1 from public.ist_places p where p.id = place_id and p.owner = (select auth.uid()))
  );
create policy "ist_ratings ändern" on public.ist_ratings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "ist_ratings löschen" on public.ist_ratings for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.ist_am_admin()));

-- Profilaufrufe (jede Person/jedes Gerät zählt einmal) ---------------
create table if not exists public.ist_views (
  place_id uuid not null references public.ist_places on delete cascade,
  visitor text not null check (char_length(visitor) between 8 and 64),
  created_at timestamptz not null default now(),
  primary key (place_id, visitor)
);
alter table public.ist_views enable row level security;
-- keine Policies: Zugriff nur über die Funktionen unten

create or replace function public.ist_track_view(p_place uuid, p_visitor text)
returns void language sql security definer set search_path = '' as $$
  insert into public.ist_views (place_id, visitor) values (p_place, p_visitor)
  on conflict do nothing;
$$;

create or replace function public.ist_place_stats()
returns table (place_id uuid, n bigint, avg numeric, kept bigint, broke bigint, views bigint)
language sql stable security definer set search_path = '' as $$
  select p.id,
         coalesce(r.n, 0), coalesce(r.avg, 0), coalesce(r.kept, 0), coalesce(r.broke, 0),
         coalesce(v.views, 0)
  from public.ist_places p
  left join (
    select place_id, count(*) n, round(avg(stars), 2) avg,
           count(*) filter (where kept) kept, count(*) filter (where kept = false) broke
    from public.ist_ratings group by place_id
  ) r on r.place_id = p.id
  left join (select place_id, count(*) views from public.ist_views group by place_id) v
    on v.place_id = p.id;
$$;

revoke all on function public.ist_track_view(uuid, text) from public;
revoke all on function public.ist_place_stats() from public;
grant execute on function public.ist_track_view(uuid, text) to anon, authenticated;
grant execute on function public.ist_place_stats() to anon, authenticated;

-- Öffentlicher Chat -------------------------------------------------
create table if not exists public.ist_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  body text not null default '' check (char_length(body) <= 500),
  photo text check (photo is null or (char_length(photo) <= 400 and photo like '%/storage/v1/object/public/ist-photos/%')),
  created_at timestamptz not null default now(),
  check (body <> '' or photo is not null)
);
create index if not exists ist_messages_user_idx on public.ist_messages (user_id);
alter table public.ist_messages enable row level security;
create policy "ist_messages lesen" on public.ist_messages for select using (true);
create policy "ist_messages schreiben" on public.ist_messages for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "ist_messages löschen" on public.ist_messages for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.ist_am_admin()));
alter publication supabase_realtime add table public.ist_messages;

-- Fotos -------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ist-photos', 'ist-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "ist-photos hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'ist-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ist-photos löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'ist-photos' and owner_id = (select auth.uid())::text);
