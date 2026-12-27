-- Cargo+Med database. Plain Postgres.
-- Only two places know about Supabase: private.me() reads auth.users, and the storage section at the end.
-- To move to Google Cloud SQL, replace those two and keep the rest.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ---------- who can get in ----------
-- A login does nothing until its email is on this list.
create table public.members (
  email text primary key check (email = lower(email) and email like '%_@_%'),
  role text not null check (role in ('owner','dispatch','driver','customer')),
  name text not null default '',
  client_id text, driver_id text,
  created_at timestamptz not null default now(),
  check (role <> 'driver' or driver_id is not null),
  check (role <> 'customer' or client_id is not null)
);

-- ---------- records ----------
create table public.clients  (id text primary key, doc jsonb not null, updated_at timestamptz not null default now());
create table public.drivers  (id text primary key, doc jsonb not null, updated_at timestamptz not null default now());
create table public.leads    (id text primary key, doc jsonb not null, updated_at timestamptz not null default now());
create table public.appts    (id text primary key, doc jsonb not null, updated_at timestamptz not null default now());
create table public.paper    (id text primary key, doc jsonb not null, updated_at timestamptz not null default now());
create table public.past     (id text primary key, doc jsonb not null, updated_at timestamptz not null default now());
create table public.settings (id text primary key, doc jsonb not null, updated_at timestamptz not null default now());
create table public.runs     (id text primary key, doc jsonb not null, updated_at timestamptz not null default now(),
  client_id text generated always as (doc->>'clientId') stored,
  driver_id text generated always as (doc->>'driverId') stored,
  status text generated always as (doc->>'status') stored);
create index runs_client on public.runs (client_id);
create index runs_driver on public.runs (driver_id);
create index runs_updated on public.runs (updated_at);

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;

-- ---------- the custody log: rows can be added, never changed ----------
create table public.run_events (
  n bigint generated always as identity primary key,
  run_id text not null, stage text not null, at_ms bigint not null,
  by_name text not null, note text not null default '', hash text not null, actor uuid
);
create index run_events_run on public.run_events (run_id, n);
create function private.no_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'The custody log can''t be changed.'; end $$;
create trigger run_events_locked before update or delete on public.run_events for each row execute function private.no_change();
create trigger run_events_kept before truncate on public.run_events for each statement execute function private.no_change();

-- ---------- helpers ----------
create function private.me() returns public.members language sql stable security definer set search_path = '' as $$
  select m.* from public.members m join auth.users u on lower(u.email) = m.email
  where u.id = auth.uid() and u.email_confirmed_at is not null $$;
create function private.role() returns text language sql stable security definer set search_path = '' as $$ select (private.me()).role $$;
create function private.is_staff() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce((private.me()).role in ('owner','dispatch'), false) $$;
create function private.my_client() returns text language sql stable security definer set search_path = '' as $$ select case when (private.me()).role = 'customer' then (private.me()).client_id end $$;
create function private.my_driver() returns text language sql stable security definer set search_path = '' as $$ select case when (private.me()).role = 'driver' then (private.me()).driver_id end $$;
create function private.can_see_run(rid text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.runs r where r.id = rid and (private.is_staff() or r.client_id = private.my_client() or r.driver_id = private.my_driver())) $$;
create function private.now_ms() returns bigint language sql volatile set search_path = '' as $$ select floor(extract(epoch from clock_timestamp()) * 1000)::bigint $$;
create function private.is_test() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select doc->>'test' = 'true' from public.settings where id = 'main'), false) $$;
create function private.new_code() returns text language plpgsql volatile set search_path = '' as $$
declare a text := '23456789ABCDEFGHJKMNPQRSTVWXYZ'; r text; b bytea;
begin
  loop
    b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex'); r := 'CM-';
    for i in 0..5 loop r := r || substr(a, get_byte(b, i) % 30 + 1, 1); end loop;
    exit when not exists (select 1 from public.runs where id = r);
  end loop;
  return r;
end $$;

-- adds one entry to a run's log, fingerprinted to the entry before it
create function private.log(p_id text, p_doc jsonb, p_stage text, p_by text, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare prev text := coalesce(p_doc->'log'->-1->>'h', 'start'); t bigint := private.now_ms(); h text; nt text := coalesce(p_note, '');
begin
  h := left(encode(sha256(convert_to('[' || to_json(prev)::text || ',' || to_json(p_stage)::text || ',' || t || ',' || to_json(p_by)::text || ',' || to_json(nt)::text || ']', 'UTF8')), 'hex'), 16);
  insert into public.run_events (run_id, stage, at_ms, by_name, note, hash, actor) values (p_id, p_stage, t, p_by, nt, h, auth.uid());
  return jsonb_set(p_doc, '{log}', coalesce(p_doc->'log', '[]') || jsonb_build_object('s', p_stage, 't', t, 'by', p_by, 'note', nt, 'h', h));
end $$;

-- what's missing or expired in a driver's file for this kind of work
create function private.file_gaps(d jsonb, service text) returns text language plpgsql stable set search_path = '' as $$
declare k text; v text; o text[] := '{}'; today text := to_char(now() at time zone 'America/Detroit', 'YYYY-MM-DD');
  names jsonb := '{"license":"License copy","mvr":"Driving record","background":"Background check","drug":"Drug screen","hipaa":"HIPAA training","bbp":"Bloodborne-pathogens training","coi":"Insurance certificate (own vehicle)"}';
begin
  foreach k in array array['license','mvr','background','drug','hipaa','bbp','coi'] loop
    continue when k = 'coi' and coalesce(d->>'contractor', '') <> 'true';
    continue when k = 'bbp' and service <> 'lab';
    v := coalesce(d->'file'->>k, '');
    if v !~ '^\d{4}-\d\d-\d\d$' or v < today then o := o || (names->>k); end if;
  end loop;
  return array_to_string(o, ', ');
end $$;

create function private.txt(j jsonb, k text, n int) returns text language sql immutable set search_path = '' as $$ select left(btrim(coalesce(j->>k, '')), n) $$;
create function private.num(t text) returns numeric language sql immutable set search_path = '' as $$ select case when t ~ '^-?\d{1,13}(\.\d+)?$' then t::numeric end $$;
create function private.place(j jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('name', private.txt(j,'name',120), 'street', private.txt(j,'street',160), 'city', private.txt(j,'city',60), 'contact', private.txt(j,'contact',80),
    'll', case when private.num(j->'ll'->>0) between 41 and 44 and private.num(j->'ll'->>1) between -85 and -82 then jsonb_build_array(private.num(j->'ll'->>0), private.num(j->'ll'->>1)) else '[42.5695,-82.9202]'::jsonb end) $$;

-- ---------- requesting a pickup: staff, a signed-in customer, or a visitor on the website ----------
create function public.create_run(p jsonb) returns text language plpgsql volatile security definer set search_path = '' as $$
declare m public.members := private.me(); staff boolean := private.is_staff(); id text; d jsonb; rd numeric := private.num(p->>'ready'); du numeric := private.num(p->>'due'); cid text; now_ bigint := private.now_ms();
begin
  if not staff and (select s.doc->>'open' from public.settings s where s.id = 'main') = 'false' then raise exception 'We aren''t taking new pickups right now.'; end if;
  if m.role = 'driver' then raise exception 'Drivers can''t request pickups.'; end if;
  if m.email is null and (select count(*) from public.runs r where r.doc->>'web' = 'true' and r.updated_at > now() - interval '1 hour') >= 40 then raise exception 'Too many requests right now. Please call us.'; end if;
  if coalesce(p->>'service','') not in ('dental','rx','lab','vet','supply','docs') then raise exception 'Pick what we''re moving.'; end if;
  if private.txt(p->'from','name',120) = '' or private.txt(p->'from','street',160) = '' then raise exception 'Fill in where we pick up.'; end if;
  if private.txt(p->'to','name',120) = '' or private.txt(p->'to','street',160) = '' then raise exception 'Fill in where it goes.'; end if;
  if private.txt(p,'what',200) = '' then raise exception 'Say what it is.'; end if;
  if rd is null or du is null or rd < now_ - 600000 or rd > now_ + 7776000000 or du < rd + 1200000 or du > rd + 604800000 then raise exception 'Check the pickup and arrival times.'; end if;
  if length(regexp_replace(private.txt(p,'tel',40), '\D', '', 'g')) < 10 then raise exception 'Add a 10-digit phone number.'; end if;
  cid := case when staff then private.txt(p,'clientId',40) else coalesce(private.my_client(), '') end;
  id := private.new_code();
  d := jsonb_build_object('id', id, 'clientId', cid, 'service', p->>'service', 'cold', coalesce(p->>'cold','') = 'true' or p->>'service' = 'lab', 'what', private.txt(p,'what',200),
    'from', private.place(p->'from'), 'to', private.place(p->'to'), 'ready', rd, 'due', du, 'created', now_, 'speed', private.txt(p,'speed',30), 'price', null,
    'caller', private.txt(p,'caller',80), 'tel', private.txt(p,'tel',40), 'status', 'requested', 'web', m.email is null, 'log', '[]'::jsonb);
  d := private.log(id, d, 'requested', d->'from'->>'name', '');
  insert into public.runs (id, doc) values (id, d);
  return id;
end $$;

-- ---------- the only way a run moves forward. Returns '' or the reason it can't. ----------
create function public.advance_run(p_id text, p_to text, d jsonb default '{}') returns text language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.members := private.me(); staff boolean := private.is_staff(); r jsonb; flow text[] := array['requested','assigned','to_pickup','at_pickup','signed_out','secured','to_drop','at_drop','signed_in','closed'];
  labels text[] := array['Pickup requested','Driver assigned','Driver heading to pickup','Arrived at pickup','Sender signed','Sealed and locked in the van','On the way','Arrived at drop-off','Receiver signed','Delivery closed'];
  i int; drv jsonb; gaps text; price numeric; cnt int; temp numeric; seal text; nm text; note text := ''; who text; dur numeric; ph text;
begin
  if m.role is null or m.role = 'customer' then return 'Sign in as a driver or dispatch to do this.'; end if;
  select x.doc into r from public.runs x where x.id = p_id for update;
  if r is null then return 'This run is no longer here.'; end if;
  if not staff and coalesce(r->>'driverId','') is distinct from m.driver_id then return 'This run isn''t yours.'; end if;
  i := array_position(flow, r->>'status');
  if i is null then return 'This run is already finished.'; end if;
  cnt := coalesce(private.num(d->>'count'), 0)::int; temp := private.num(d->>'temp'); seal := upper(private.txt(d,'seal',30)); nm := private.txt(d,'name',80); ph := private.txt(d,'photo',200);
  who := coalesce(nullif(m.name,''), initcap(m.role));

  -- nobody could sign, so it goes back sealed, the same day
  if p_to = 'returned' then
    if r->>'status' <> 'at_drop' then return 'You can only return it from the drop-off.'; end if;
    if seal is distinct from r->>'seal' then return 'That doesn''t match the seal recorded at pickup. Check the bag and call dispatch.'; end if;
    if cnt is distinct from (r->>'count')::int then return format('We picked up %s. Count again.', r->>'count'); end if;
    if r->>'cold' = 'true' and (temp is null or temp not between 36 and 46) then return 'Cooler is outside 36 to 46°F. Call dispatch before you hand it back.'; end if;
    if nm = '' then return 'Type the name of the person taking it back.'; end if;
    if coalesce(d->>'sig','') !~ '^M[MLC0-9 .\-]{10,}$' or length(d->>'sig') > 8000 then return 'Get their signature.'; end if;
    r := r || jsonb_build_object('status','returned','leg',null,'problem','','returnedTo',nm,'returnSig',d->>'sig'); note := nm || ', seal matched';
    if r->>'cold' = 'true' then r := r || jsonb_build_object('temp2', temp); note := note || format(', cooler %s°F', temp); end if;
    r := private.log(p_id, r, 'returned', who, note);
    update public.runs set doc = r where id = p_id;
    return '';
  end if;
  if array_position(flow, p_to) is distinct from i + 1 then return format('This run is at "%s". Steps can''t be skipped.', labels[i]); end if;
  if p_to = 'assigned' then
    if not staff then return 'Only dispatch can assign runs.'; end if;
    select x.doc into drv from public.drivers x where x.id = d->>'driverId';
    if drv is null then return 'Pick a driver.'; end if;
    price := private.num(d->>'price');
    if price is null or price < 0 then return 'Set the price first. The customer has to know it before a driver rolls.'; end if;
    gaps := private.file_gaps(drv, r->>'service');
    if gaps <> '' then return format('%s can''t take this run. Missing or expired: %s.', drv->>'name', gaps); end if;
    r := r || jsonb_build_object('driverId', d->>'driverId', 'driverName', drv->>'name', 'price', price); note := drv->>'name';
  elsif p_to in ('to_pickup','to_drop') then
    if p_to = 'to_drop' and coalesce(r->>'problem','') <> '' then return 'Dispatch has to clear the reported problem first.'; end if;
    if p_to = 'to_pickup' then
      select x.doc into drv from public.drivers x where x.id = r->>'driverId'; gaps := private.file_gaps(coalesce(drv,'{}'), r->>'service');
      if gaps <> '' then return 'Something in this driver''s file has expired: ' || gaps || '. Call dispatch.'; end if;
    end if;
    dur := least(7200, greatest(120, coalesce(private.num(d->>'dur'), 1200)));
    r := r || jsonb_build_object('leg', jsonb_build_object('t0', private.now_ms(), 'dur', dur, 'k', case when private.is_test() then 12 else 1 end));
  elsif p_to = 'at_pickup' then r := r || '{"leg":null}';
  elsif p_to = 'at_drop' then r := r || '{"leg":null}'; note := case when private.now_ms() <= (r->>'due')::numeric then 'On time' else 'Late' end;
  elsif p_to = 'signed_out' then
    if nm = '' then return 'Type the name of the person handing it over.'; end if;
    if coalesce(d->>'sig','') !~ '^M[MLC0-9 .\-]{10,}$' or length(d->>'sig') > 8000 then return 'Get their signature.'; end if;
    if cnt < 1 then return 'Count the packages.'; end if;
    r := r || jsonb_build_object('sender', nm, 'senderSig', d->>'sig', 'count', cnt); note := format('%s, %s package%s', nm, cnt, case when cnt > 1 then 's' else '' end);
  elsif p_to = 'secured' then
    if seal = '' then return 'Enter the seal number.'; end if;
    if coalesce(d->>'locked','') <> 'true' then return 'Confirm it is locked in storage.'; end if;
    if r->>'cold' = 'true' and (temp is null or temp not between 36 and 46) then return 'Cooler must read 36 to 46°F before you leave. Fix it or report a problem.'; end if;
    r := r || jsonb_build_object('seal', seal); note := 'Seal ' || seal;
    if r->>'cold' = 'true' then r := r || jsonb_build_object('temp1', temp); note := note || format(', cooler %s°F', temp); end if;
  elsif p_to = 'signed_in' then
    if seal is distinct from r->>'seal' then return 'That doesn''t match the seal recorded at pickup. Check the bag or report a problem.'; end if;
    if cnt is distinct from (r->>'count')::int then return format('We picked up %s. Count again or report a problem.', r->>'count'); end if;
    if r->>'cold' = 'true' and (temp is null or temp not between 36 and 46) then return 'Cooler is outside 36 to 46°F. Report a problem.'; end if;
    if nm = '' then return 'Type the name of the person receiving it.'; end if;
    if coalesce(d->>'sig','') !~ '^M[MLC0-9 .\-]{10,}$' or length(d->>'sig') > 8000 then return 'Get their signature.'; end if;
    if not (ph like p_id || '/%' or (private.is_test() and ph = '/img/cooler.webp')) then return 'Take the proof photo.'; end if;
    r := r || jsonb_build_object('receiver', nm, 'receiverSig', d->>'sig', 'photo', ph); note := nm || ', seal matched';
    if r->>'cold' = 'true' then r := r || jsonb_build_object('temp2', temp); note := note || format(', cooler %s°F', temp); end if;
  elsif p_to = 'closed' then
    if coalesce(r->>'problem','') <> '' then return 'Dispatch has to clear the reported problem first.'; end if;
  end if;
  r := private.log(p_id, r || jsonb_build_object('status', p_to), p_to, who, note);
  update public.runs set doc = r where id = p_id;
  return '';
end $$;

create function public.run_action(p_id text, p_act text, p_text text default '') returns text language plpgsql volatile security definer set search_path = '' as $$
declare m public.members := private.me(); staff boolean := private.is_staff(); r jsonb; who text; t text := left(btrim(coalesce(p_text,'')), 200);
begin
  select x.doc into r from public.runs x where x.id = p_id for update;
  if r is null or m.role is null then return 'This run is no longer here.'; end if;
  who := coalesce(nullif(m.name,''), initcap(m.role));
  if p_act = 'problem' then
    if not staff and coalesce(r->>'driverId','') is distinct from m.driver_id then return 'This run isn''t yours.'; end if;
    if r->>'status' in ('closed','cancelled','returned') then return 'This run is already finished.'; end if;
    if t = '' then return 'Say what''s wrong.'; end if;
    r := private.log(p_id, r || jsonb_build_object('problem', t), 'problem', who, t);
  elsif not staff then return 'Only dispatch can do that.';
  elsif p_act = 'clear' then
    if coalesce(r->>'problem','') = '' then return 'There''s nothing to clear.'; end if;
    r := private.log(p_id, r || '{"problem":""}', 'cleared', who, 'Problem cleared: ' || (r->>'problem'));
  elsif p_act = 'cancel' then
    if r->>'status' not in ('requested','assigned','to_pickup','at_pickup') then return 'It''s already been signed for, so it can''t be cancelled.'; end if;
    r := private.log(p_id, r || '{"status":"cancelled","leg":null}', 'cancelled', who, t);
  else return 'Unknown action.'; end if;
  update public.runs set doc = r where id = p_id;
  return '';
end $$;

-- ---------- what anybody can see ----------
-- a tracking code shows progress only: no names of people, no addresses, no signatures, no price
create function public.track_run(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'status', r.status, 'service', r.doc->'service', 'what', '', 'cold', r.doc->'cold', 'ready', r.doc->'ready', 'due', r.doc->'due', 'leg', r.doc->'leg',
    'temp1', r.doc->'temp1', 'temp2', r.doc->'temp2', 'seal', r.doc->'seal', 'driverName', split_part(coalesce(r.doc->>'driverName',''), ' ', 1),
    'from', jsonb_build_object('city', r.doc->'from'->'city'), 'to', jsonb_build_object('city', r.doc->'to'->'city'),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('s', e->'s', 't', e->'t') order by o), '[]') from jsonb_array_elements(r.doc->'log') with ordinality x(e,o) where e->>'s' not in ('problem','cleared')))
  from public.runs r where r.id = upper(btrim(p_code)) $$;
create function public.site_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('open', coalesce((select s.doc->>'open' from public.settings s where s.id = 'main'), 'true') <> 'false', 'test', private.is_test(),
    'paper', (select coalesce(jsonb_object_agg(p.id, p.doc->>'state'), '{}') from public.paper p)) $$;
create function public.whoami() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('role', m.role, 'name', m.name, 'email', m.email, 'client', m.client_id, 'driver', m.driver_id) from (select (private.me()).*) m where m.role is not null $$;

-- pilot bookings and apparel orders from the website
create function public.web_lead(p jsonb) returns text language plpgsql volatile security definer set search_path = '' as $$
declare lid text := 'l-' || left(replace(gen_random_uuid()::text,'-',''), 10); t numeric := private.num(p->>'at'); now_ bigint := private.now_ms();
begin
  if (select count(*) from public.leads l where l.doc->>'web' = 'true' and l.updated_at > now() - interval '1 hour') >= 40 then raise exception 'Too many requests right now. Please call us.'; end if;
  if private.txt(p,'name',120) = '' or private.txt(p,'contact',80) = '' then raise exception 'Add your name.'; end if;
  if length(regexp_replace(private.txt(p,'phone',40), '\D', '', 'g')) < 10 then raise exception 'Add a 10-digit phone number.'; end if;
  if t is not null and (t < now_ or t > now_ + 7776000000) then raise exception 'Pick a time that''s still ahead.'; end if;
  insert into public.leads (id, doc) values (lid, jsonb_build_object('id', lid, 'name', private.txt(p,'name',120), 'type', private.txt(p,'type',60), 'contact', private.txt(p,'contact',80), 'phone', private.txt(p,'phone',40), 'city', private.txt(p,'city',60),
    'stage','Lead','value',0,'web',true,'next', coalesce(t, now_), 'notes', jsonb_build_array(jsonb_build_object('t', now_, 'x', private.txt(p,'note',2000)))));
  if t is not null then insert into public.appts (id, doc) values ('a-' || lid, jsonb_build_object('id','a-' || lid,'who',private.txt(p,'name',120),'leadId',lid,'kind','Walkthrough','at',t,'where',private.txt(p,'city',60),'note','14-day pilot')); end if;
  return lid;
end $$;

-- a customer can fix their own contact details and nothing else
create function public.update_my_account(p jsonb) returns text language plpgsql volatile security definer set search_path = '' as $$
declare c text := private.my_client();
begin
  if c is null then return 'Sign in as a customer to do this.'; end if;
  update public.clients set doc = doc || jsonb_build_object('contact', private.txt(p,'contact',80), 'phone', private.txt(p,'phone',40), 'email', private.txt(p,'email',120), 'street', private.txt(p,'street',160), 'rules', private.txt(p,'rules',400)) where id = c;
  return '';
end $$;
create function public.ask_for_owner(p jsonb) returns text language plpgsql volatile security definer set search_path = '' as $$
declare c text := private.my_client(); nm text; aid text := 'a-' || left(replace(gen_random_uuid()::text,'-',''), 10); t numeric := private.num(p->>'at');
begin
  if c is null then return 'Sign in as a customer to do this.'; end if;
  if t is null or t < private.now_ms() or t > private.now_ms() + 7776000000 then return 'Pick a time that''s still ahead.'; end if;
  select x.doc->>'name' into nm from public.clients x where x.id = c;
  insert into public.appts (id, doc) values (aid, jsonb_build_object('id',aid,'who',nm,'leadId','','kind',private.txt(p,'kind',40),'at',t,'where',private.txt(p,'where',160),'note',private.txt(p,'note',300)));
  return '';
end $$;

-- ---------- who can read and change what ----------
do $$ declare t text; begin
  foreach t in array array['clients','drivers','leads','appts','paper','past','settings','runs'] loop
    execute format('create trigger %1$s_touch before insert or update on public.%1$I for each row execute function private.touch()', t);
  end loop;
  foreach t in array array['members','clients','drivers','leads','appts','paper','past','settings','runs','run_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['clients','drivers','leads','appts','paper'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy staff_all on public.%I for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()))', t);
  end loop;
end $$;
grant insert, update, delete on public.members, public.past, public.settings to authenticated;
create policy owner_all on public.members  for all to authenticated using ((select private.role()) = 'owner') with check ((select private.role()) = 'owner');
create policy owner_all on public.past     for all to authenticated using ((select private.role()) = 'owner') with check ((select private.role()) = 'owner');
create policy owner_all on public.settings for all to authenticated using ((select private.role()) = 'owner') with check ((select private.role()) = 'owner');
create policy staff_read on public.settings for select to authenticated using ((select private.is_staff()));
create policy staff_read on public.run_events for select to authenticated using ((select private.is_staff()));
-- runs have no insert, update or delete for anybody: only the functions above can touch them
create policy see_runs on public.runs for select to authenticated using ((select private.is_staff()) or client_id = (select private.my_client()) or driver_id = (select private.my_driver()));
create policy own_account on public.clients for select to authenticated using (id = (select private.my_client()) or (select private.my_driver()) is not null
  and exists (select 1 from public.runs r where r.client_id = clients.id and r.driver_id = (select private.my_driver()) and r.status not in ('closed','cancelled','returned')));
create policy own_file on public.drivers for select to authenticated using (id = (select private.my_driver()));

-- keep at least one owner, so nobody locks everybody out
create function private.keep_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin if not exists (select 1 from public.members where role = 'owner') then raise exception 'There has to be at least one owner.'; end if; return null; end $$;
create constraint trigger members_owner after update or delete on public.members deferrable initially immediate for each row execute function private.keep_owner();

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.create_run(jsonb), public.track_run(text), public.site_status(), public.web_lead(jsonb) to anon, authenticated;
grant execute on function public.advance_run(text,text,jsonb), public.run_action(text,text,text), public.whoami(), public.update_my_account(jsonb), public.ask_for_owner(jsonb) to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.is_staff(), private.role(), private.my_client(), private.my_driver(), private.can_see_run(text) to authenticated;

-- ---------- proof photos (Supabase storage) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('proof', 'proof', false, 3145728, array['image/jpeg']);
create policy proof_read on storage.objects for select to authenticated using (bucket_id = 'proof' and private.can_see_run((storage.foldername(name))[1]));
create policy proof_add on storage.objects for insert to authenticated with check (bucket_id = 'proof' and (select private.role()) in ('owner','dispatch','driver') and private.can_see_run((storage.foldername(name))[1]));

insert into public.settings (id, doc) values ('main', '{"id":"main","open":true,"paid":{}}');
