-- Dürüst: Datenbank-Schema für Supabase (Projekt A)
-- Alles liegt im eigenen Schema "duerust", getrennt von den anderen Apps.
-- Reihenfolge: schema.sql, danach seed.sql.
-- Wichtig: Das Schema "duerust" muss unter Settings → Data API → Exposed schemas freigegeben sein.
-- Admin eintragen: insert into duerust.admins (user_id) values ('<UUID aus Authentication → Users>');

create schema if not exists duerust;
grant usage on schema duerust to anon, authenticated, service_role;

-- Admins (nur per SQL pflegbar) ------------------------------------
create table if not exists duerust.admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table duerust.admins enable row level security;
-- keine Policies und keine Rechte: niemand kann die Tabelle über die App lesen oder ändern

create or replace function duerust.am_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from duerust.admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function duerust.am_admin() from public;
grant execute on function duerust.am_admin() to anon, authenticated;

-- Profile -----------------------------------------------------------
create table if not exists duerust.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'Tourist' check (char_length(name) between 1 and 40),
  role text not null default 'tourist' check (role in ('tourist','anbieter')),
  created_at timestamptz not null default now()
);
alter table duerust.profiles enable row level security;
create policy "profiles lesen" on duerust.profiles for select using (true);
create policy "profiles anlegen" on duerust.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "profiles ändern" on duerust.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select on duerust.profiles to anon, authenticated;
grant insert, update on duerust.profiles to authenticated;

-- Orte und Geschäfte -------------------------------------------------
create table if not exists duerust.places (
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
create index if not exists places_owner_idx on duerust.places (owner);
alter table duerust.places enable row level security;
create policy "places lesen" on duerust.places for select using (true);
create policy "places anlegen" on duerust.places for insert to authenticated
  with check (
    owner = (select auth.uid())
    and kind in ('tipp','anbieter')
    and (kind = 'tipp' or exists (
      select 1 from duerust.profiles pr where pr.id = (select auth.uid()) and pr.role = 'anbieter'))
  );
create policy "places ändern" on duerust.places for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()) and kind in ('tipp','anbieter'));
create policy "places löschen" on duerust.places for delete to authenticated
  using (owner = (select auth.uid()) or (select duerust.am_admin()));

-- Nutzer dürfen status, star und info nie selbst setzen: nur diese Spalten sind beschreibbar
grant select on duerust.places to anon, authenticated;
grant insert (kind, name, cat, dist, addr, descr, items, level) on duerust.places to authenticated;
grant update (name, cat, dist, addr, descr, items, level, updated_at) on duerust.places to authenticated;
grant delete on duerust.places to authenticated;

-- Einstufung und Stars: ausschließlich Admins
create or replace function duerust.admin_set(p_place uuid, p_status text, p_star boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not duerust.am_admin() then raise exception 'not allowed'; end if;
  if p_status not in ('neu','ok','warn') then raise exception 'bad status'; end if;
  update duerust.places set status = p_status, star = p_star where id = p_place;
end;
$$;
revoke all on function duerust.admin_set(uuid, text, boolean) from public;
grant execute on function duerust.admin_set(uuid, text, boolean) to authenticated;

-- Bewertungen (eine pro Person und Ort, nicht für eigene Einträge) ---
create table if not exists duerust.ratings (
  place_id uuid not null references duerust.places on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  stars int not null check (stars between 1 and 5),
  kept boolean,
  body text not null default '' check (char_length(body) <= 600),
  photo text check (photo is null or (char_length(photo) <= 400 and photo like '%/storage/v1/object/public/duerust-photos/%')),
  created_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
create index if not exists ratings_user_idx on duerust.ratings (user_id);
alter table duerust.ratings enable row level security;
create policy "ratings lesen" on duerust.ratings for select using (true);
create policy "ratings anlegen" on duerust.ratings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not exists (select 1 from duerust.places p where p.id = place_id and p.owner = (select auth.uid()))
  );
create policy "ratings ändern" on duerust.ratings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "ratings löschen" on duerust.ratings for delete to authenticated
  using (user_id = (select auth.uid()) or (select duerust.am_admin()));
grant select on duerust.ratings to anon, authenticated;
grant insert, update, delete on duerust.ratings to authenticated;

-- Profilaufrufe (jede Person/jedes Gerät zählt einmal) ---------------
create table if not exists duerust.views (
  place_id uuid not null references duerust.places on delete cascade,
  visitor text not null check (char_length(visitor) between 8 and 64),
  created_at timestamptz not null default now(),
  primary key (place_id, visitor)
);
alter table duerust.views enable row level security;
-- keine Policies und keine Rechte: Zugriff nur über die Funktionen unten

create or replace function duerust.track_view(p_place uuid, p_visitor text)
returns void language sql security definer set search_path = '' as $$
  insert into duerust.views (place_id, visitor) values (p_place, p_visitor)
  on conflict do nothing;
$$;

-- Meldungen "Mehr verlangt" (broke) sieht nur der Admin
create or replace function duerust.place_stats()
returns table (place_id uuid, n bigint, avg numeric, kept bigint, broke bigint, views bigint)
language sql stable security definer set search_path = '' as $$
  select p.id,
         coalesce(r.n, 0), coalesce(r.avg, 0), coalesce(r.kept, 0),
         case when duerust.am_admin() then coalesce(r.broke, 0) else 0 end,
         coalesce(v.views, 0)
  from duerust.places p
  left join (
    select place_id, count(*) n, round(avg(stars), 2) avg,
           count(*) filter (where kept) kept, count(*) filter (where kept = false) broke
    from duerust.ratings group by place_id
  ) r on r.place_id = p.id
  left join (select place_id, count(*) views from duerust.views group by place_id) v
    on v.place_id = p.id;
$$;

revoke all on function duerust.track_view(uuid, text) from public;
revoke all on function duerust.place_stats() from public;
grant execute on function duerust.track_view(uuid, text) to anon, authenticated;
grant execute on function duerust.place_stats() to anon, authenticated;

-- Öffentlicher Chat -------------------------------------------------
create table if not exists duerust.messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  body text not null default '' check (char_length(body) <= 500),
  photo text check (photo is null or (char_length(photo) <= 400 and photo like '%/storage/v1/object/public/duerust-photos/%')),
  created_at timestamptz not null default now(),
  check (body <> '' or photo is not null)
);
create index if not exists messages_user_idx on duerust.messages (user_id);
alter table duerust.messages enable row level security;
create policy "messages lesen" on duerust.messages for select using (true);
create policy "messages schreiben" on duerust.messages for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "messages löschen" on duerust.messages for delete to authenticated
  using (user_id = (select auth.uid()) or (select duerust.am_admin()));
grant select on duerust.messages to anon, authenticated;
grant insert, delete on duerust.messages to authenticated;
grant usage on all sequences in schema duerust to authenticated;
alter publication supabase_realtime add table duerust.messages;

-- Fotos -------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('duerust-photos', 'duerust-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "duerust: fotos hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'duerust-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "duerust: fotos löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'duerust-photos' and owner_id = (select auth.uid())::text);

-- Verwaltung (service_role, z. B. Dashboard und Skripte) ------------
grant all on all tables in schema duerust to service_role;
grant all on all sequences in schema duerust to service_role;
grant execute on all functions in schema duerust to service_role;
