-- Dürüst: Datenbank für Supabase (Projekt A), Schema "duerust".
-- Ohne Anmeldung: Jedes Gerät bekommt automatisch ein anonymes Gerätekonto
-- (zufälliger Schlüssel im Browser, in der Datenbank nur als SHA-256-Hash).
-- Die App spricht nur über die Funktionen public.duerust_* mit der Datenbank,
-- deshalb muss das Schema "duerust" NICHT unter Data API freigegeben werden.
-- Admin-Rechte bekommt ein Gerät mit dem Admin-Code (Profil → Admin).
-- Admin-Code neu setzen:
--   insert into duerust.einstellungen (k, v) values ('admin_code_hash', encode(sha256(convert_to('NEUERCODE', 'UTF8')), 'hex'))
--   on conflict (k) do update set v = excluded.v;
-- Reihenfolge: schema.sql, danach seed.sql.

create schema if not exists duerust;
grant usage on schema duerust to anon, authenticated, service_role;

-- Einstellungen und Geräte ---------------------------------------------
create table if not exists duerust.einstellungen (
  k text primary key,
  v text not null
);
alter table duerust.einstellungen enable row level security;

create table if not exists duerust.geraete (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,
  name text not null default 'Tourist' check (char_length(name) between 1 and 40),
  role text not null default 'tourist' check (role in ('tourist','anbieter')),
  admin boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table duerust.geraete enable row level security;

-- Orte und Geschäfte ---------------------------------------------------
create table if not exists duerust.places (
  id uuid primary key default gen_random_uuid(),
  owner uuid references duerust.geraete on delete cascade, -- leer bei recherchierten Orten
  kind text not null check (kind in ('tipp','anbieter','redaktion')),
  name text not null check (char_length(name) between 2 and 80),
  cat text not null check (char_length(cat) <= 40),
  dist text not null check (char_length(dist) <= 40),
  addr text not null default '' check (char_length(addr) <= 160),
  descr text not null default '' check (char_length(descr) <= 600),
  items jsonb not null default '[]'::jsonb
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30),
  info jsonb not null default '{}'::jsonb check (jsonb_typeof(info) = 'object'),
  level smallint check (level between 1 and 4),
  status text not null default 'neu' check (status in ('neu','ok','warn')), -- nur Admin
  star boolean not null default false, -- nur Admin
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists places_owner_idx on duerust.places (owner);
alter table duerust.places enable row level security;

-- Bewertungen (eine pro Gerät und Ort) ----------------------------------
create table if not exists duerust.ratings (
  place_id uuid not null references duerust.places on delete cascade,
  user_id uuid not null references duerust.geraete on delete cascade,
  stars int not null check (stars between 1 and 5),
  kept boolean,
  body text not null default '' check (char_length(body) <= 600),
  photo text check (photo is null or (char_length(photo) <= 400 and photo like '%/storage/v1/object/public/duerust-photos/%')),
  created_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
create index if not exists ratings_user_idx on duerust.ratings (user_id);
alter table duerust.ratings enable row level security;

-- Profilaufrufe (jedes Gerät zählt einmal) -------------------------------
create table if not exists duerust.views (
  place_id uuid not null references duerust.places on delete cascade,
  visitor text not null check (char_length(visitor) between 8 and 64),
  created_at timestamptz not null default now(),
  primary key (place_id, visitor)
);
alter table duerust.views enable row level security;

-- Öffentlicher Chat ----------------------------------------------------
create table if not exists duerust.messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references duerust.geraete on delete cascade,
  body text not null default '' check (char_length(body) <= 500),
  photo text check (photo is null or (char_length(photo) <= 400 and photo like '%/storage/v1/object/public/duerust-photos/%')),
  created_at timestamptz not null default now(),
  check (body <> '' or photo is not null)
);
create index if not exists messages_user_idx on duerust.messages (user_id, created_at);
alter table duerust.messages enable row level security;
-- Lesen nur für Realtime (Live-Chat); schreiben nur über Funktionen
drop policy if exists "messages lesen" on duerust.messages;
create policy "messages lesen" on duerust.messages for select using (true);
grant select on duerust.messages to anon, authenticated;

-- Interne Hilfen (nicht von außen aufrufbar) ----------------------------
create or replace function duerust.hash(p_key text)
returns text language sql immutable set search_path = '' as $$
  select encode(pg_catalog.sha256(pg_catalog.convert_to(p_key, 'UTF8')), 'hex');
$$;

create or replace function duerust.geraet(p_key text)
returns duerust.geraete language plpgsql stable set search_path = '' as $$
declare g duerust.geraete;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{32,64}$' then raise exception 'login' using errcode = '28000'; end if;
  select * into g from duerust.geraete where key_hash = duerust.hash(p_key);
  if g.id is null then raise exception 'login' using errcode = '28000'; end if;
  return g;
end;
$$;

create or replace function duerust.ist_admin(p_key text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select admin from duerust.geraete where p_key ~ '^[0-9a-f]{32,64}$' and key_hash = duerust.hash(p_key)), false);
$$;

revoke all on all functions in schema duerust from public, anon, authenticated;

-- Öffentliche Funktionen der App (public.duerust_*) ----------------------

-- Gerät anmelden oder anlegen; liefert Profil
create or replace function public.duerust_start(p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{32,64}$' then raise exception 'bad key'; end if;
  insert into duerust.geraete (key_hash) values (duerust.hash(p_key))
  on conflict (key_hash) do update set last_seen = now()
  returning * into g;
  return jsonb_build_object('id', g.id, 'name', g.name, 'role', g.role, 'admin', g.admin,
    'ratings', (select count(*) from duerust.ratings r where r.user_id = g.id));
end;
$$;

create or replace function public.duerust_profil(p_key text, p_name text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key);
begin
  update duerust.geraete set
    name = coalesce(nullif(left(btrim(p_name), 40), ''), name),
    role = case when p_role in ('tourist','anbieter') then p_role else role end
  where id = g.id;
end;
$$;

create or replace function public.duerust_admin_code(p_key text, p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key); h text;
begin
  select v into h from duerust.einstellungen where k = 'admin_code_hash';
  if h is null or h <> duerust.hash(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))) then return false; end if;
  update duerust.geraete set admin = true where id = g.id;
  return true;
end;
$$;

-- Alle Orte mit Zahlen; "Mehr verlangt" (broke) sieht nur der Admin
create or replace function public.duerust_orte(p_key text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('st', jsonb_build_object(
      'n', coalesce(r.n, 0), 'avg', coalesce(r.avg, 0), 'kept', coalesce(r.kept, 0),
      'broke', case when duerust.ist_admin(p_key) then coalesce(r.broke, 0) else 0 end,
      'views', coalesce(v.views, 0))) order by p.created_at desc), '[]'::jsonb)
  from duerust.places p
  left join (
    select place_id, count(*) n, round(avg(stars), 2) avg,
           count(*) filter (where kept) kept, count(*) filter (where kept = false) broke
    from duerust.ratings group by place_id
  ) r on r.place_id = p.id
  left join (select place_id, count(*) views from duerust.views group by place_id) v on v.place_id = p.id;
$$;

create or replace function public.duerust_bewertungen(p_place uuid, p_key text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with me as (select id, admin from duerust.geraete where p_key ~ '^[0-9a-f]{32,64}$' and key_hash = duerust.hash(p_key))
  select coalesce(jsonb_agg(jsonb_build_object(
      'place_id', r.place_id, 'user_id', r.user_id, 'stars', r.stars,
      'kept', case when r.kept or coalesce((select admin from me), false) or r.user_id = (select id from me) then r.kept end,
      'body', r.body, 'photo', r.photo, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
  from duerust.ratings r where r.place_id = p_place;
$$;

create or replace function public.duerust_namen(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(g.id, g.name), '{}'::jsonb)
  from duerust.geraete g where g.id = any (p_ids[1:200]);
$$;

create or replace function public.duerust_bewerten(p_key text, p_place uuid, p_stars int, p_kept boolean, p_body text, p_photo text)
returns int language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key); pl duerust.places;
begin
  select * into pl from duerust.places where id = p_place;
  if pl.id is null then raise exception 'not found'; end if;
  if pl.owner = g.id then raise exception 'own place'; end if;
  insert into duerust.ratings (place_id, user_id, stars, kept, body, photo)
  values (p_place, g.id, p_stars, case when pl.kind = 'anbieter' then p_kept end, left(coalesce(p_body, ''), 600), nullif(p_photo, ''))
  on conflict (place_id, user_id) do update set
    stars = excluded.stars, kept = excluded.kept, body = excluded.body, photo = excluded.photo, created_at = now();
  return (select count(*) from duerust.ratings where user_id = g.id);
end;
$$;

create or replace function public.duerust_ort_speichern(p_key text, p_id uuid, p_kind text, p_name text, p_cat text, p_dist text,
  p_addr text, p_descr text, p_items jsonb, p_level int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key); new_id uuid;
begin
  if p_id is not null then
    update duerust.places set name = btrim(p_name), cat = p_cat, dist = p_dist, addr = coalesce(btrim(p_addr), ''),
      descr = coalesce(btrim(p_descr), ''), items = coalesce(p_items, '[]'::jsonb), level = p_level, updated_at = now()
    where id = p_id and owner = g.id returning id into new_id;
    if new_id is null then raise exception 'not allowed'; end if;
    return new_id;
  end if;
  if p_kind not in ('tipp','anbieter') then raise exception 'bad kind'; end if;
  if p_kind = 'anbieter' and g.role <> 'anbieter' then raise exception 'not allowed'; end if;
  if (select count(*) from duerust.places where owner = g.id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many';
  end if;
  insert into duerust.places (owner, kind, name, cat, dist, addr, descr, items, level)
  values (g.id, p_kind, btrim(p_name), p_cat, p_dist, coalesce(btrim(p_addr), ''), coalesce(btrim(p_descr), ''), coalesce(p_items, '[]'::jsonb), p_level)
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.duerust_ort_loeschen(p_key text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key);
begin
  delete from duerust.places where id = p_id and (owner = g.id or g.admin);
end;
$$;

create or replace function public.duerust_admin_setzen(p_key text, p_place uuid, p_status text, p_star boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key);
begin
  if not g.admin then raise exception 'not allowed'; end if;
  if p_status not in ('neu','ok','warn') then raise exception 'bad status'; end if;
  update duerust.places set status = p_status, star = coalesce(p_star, false) where id = p_place;
end;
$$;

create or replace function public.duerust_aufruf(p_place uuid, p_visitor text)
returns void language sql security definer set search_path = '' as $$
  insert into duerust.views (place_id, visitor) values (p_place, left(p_visitor, 64)) on conflict do nothing;
$$;

create or replace function public.duerust_nachrichten()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]'::jsonb)
  from (select id, user_id, body, photo, created_at from duerust.messages order by id desc limit 100) m;
$$;

create or replace function public.duerust_senden(p_key text, p_body text, p_photo text)
returns void language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key);
begin
  if (select count(*) from duerust.messages where user_id = g.id and created_at > now() - interval '1 minute') >= 8 then
    raise exception 'too many';
  end if;
  insert into duerust.messages (user_id, body, photo) values (g.id, left(coalesce(btrim(p_body), ''), 500), nullif(p_photo, ''));
end;
$$;

create or replace function public.duerust_nachricht_loeschen(p_key text, p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare g duerust.geraete := duerust.geraet(p_key);
begin
  delete from duerust.messages where id = p_id and (user_id = g.id or g.admin);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'duerust_start(text)', 'duerust_profil(text,text,text)', 'duerust_admin_code(text,text)',
    'duerust_orte(text)', 'duerust_bewertungen(uuid,text)', 'duerust_namen(uuid[])',
    'duerust_bewerten(text,uuid,integer,boolean,text,text)',
    'duerust_ort_speichern(text,uuid,text,text,text,text,text,text,jsonb,integer)',
    'duerust_ort_loeschen(text,uuid)', 'duerust_admin_setzen(text,uuid,text,boolean)',
    'duerust_aufruf(uuid,text)', 'duerust_nachrichten()', 'duerust_senden(text,text,text)',
    'duerust_nachricht_loeschen(text,bigint)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated, service_role', f);
  end loop;
end;
$$;

-- Verwaltung (service_role) --------------------------------------------
grant all on all tables in schema duerust to service_role;
grant all on all sequences in schema duerust to service_role;

-- Nur in Supabase: Realtime und Foto-Speicher ----------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'duerust' and tablename = 'messages') then
    execute 'alter publication supabase_realtime add table duerust.messages';
  end if;
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('duerust-photos', 'duerust-photos', true, 2097152, array['image/jpeg'])
    on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];
    drop policy if exists "duerust: fotos hochladen" on storage.objects;
    drop policy if exists "duerust: fotos löschen" on storage.objects;
    -- Fotos laden Geräte ohne Anmeldung in den Ordner g/ hoch (max. 2 MB, nur JPEG)
    create policy "duerust: fotos hochladen" on storage.objects for insert to anon, authenticated
      with check (bucket_id = 'duerust-photos' and (storage.foldername(name))[1] = 'g');
  end if;
end;
$$;
