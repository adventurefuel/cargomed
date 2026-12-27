-- TEST ENVIRONMENT ONLY. Never run this on the launch database.
-- Turns on practice drives and sample photos, and lets an owner load made-up records.
update public.settings set doc = doc || '{"test":true}' where id = 'main';
create function public.load_samples(p jsonb) returns text language plpgsql volatile security definer set search_path = '' as $$
declare t text; r jsonb;
begin
  if private.role() is distinct from 'owner' then return 'Only an owner can load samples.'; end if;
  if not private.is_test() then return 'Samples only load in the test environment.'; end if;
  foreach t in array array['clients','drivers','leads','appts','paper','past','runs'] loop
    for r in select value from jsonb_array_elements(coalesce(p->t, '[]')) loop
      execute format('insert into public.%I (id, doc) values ($1, $2) on conflict (id) do update set doc = excluded.doc', t) using r->>'id', r || '{"sample":true}';
    end loop;
  end loop;
  update public.settings set doc = doc || jsonb_build_object('paid', coalesce(p->'paid', '{}')) where id = 'main';
  return '';
end $$;
revoke execute on function public.load_samples(jsonb) from public, anon;
grant execute on function public.load_samples(jsonb) to authenticated;
insert into public.members (email, role, name) values ('talktoadventurefuel@gmail.com', 'owner', 'Owner');
