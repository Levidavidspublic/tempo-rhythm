-- Shared with the Chromium fixture. Offsets from the local day, 9 means absent.
begin;
create temp table cases (planned integer, deadline integer, bucket text);
insert into cases values
(-1,-1,'left'),(-1,0,'left'),(-1,1,'left'),(-1,9,'left'),
(0,-1,'left'),(0,0,'today'),(0,1,'today'),(0,9,'today'),
(1,-1,'left'),(1,0,'today'),(1,1,'future'),(1,9,'future'),
(9,-1,'left'),(9,0,'today'),(9,1,'future'),(9,9,'loose');

do $$
declare
  z text;
  d date := '2026-12-27';
  a uuid;
  b uuid := gen_random_uuid();
  result jsonb;
  r record;
  morning text;
begin
  foreach z in array array['Asia/Jerusalem','Asia/Kathmandu','America/New_York'] loop
    a := gen_random_uuid();
    insert into auth.users(id,email) values(a,a::text||'@example.invalid');
    insert into public.tasks(user_id,title,status,priority,do_on,due_at,created_at,updated_at)
      select a,planned||'/'||deadline,'todo','medium',d+nullif(planned,9),
        extract(epoch from ((d+nullif(deadline,9)+time '00:15') at time zone z))*1000,1,1 from cases;
    result := public.flow_today(a,'open_day',jsonb_build_object('date',d,'browserZone',z));
    for r in select planned||'/'||deadline as title,bucket from cases loop
      assert (result->'tasks' @> jsonb_build_array(jsonb_build_object('title',r.title))) = (r.bucket in ('today','loose')), z||' current '||r.title;
      assert (result->'later' @> jsonb_build_array(jsonb_build_object('title',r.title))) = (r.bucket='left'), z||' left '||r.title;
    end loop;
    assert result#>>'{tasks,-1,title}'='9/9';
    assert public.flow_today(b,'open_day',jsonb_build_object('date',d,'browserZone',z)) @> '{"tasks":[],"later":[]}';
    update public.tasks set status='cancelled' where user_id=a and title not in ('0/1','1/9','1/0','9/9');
    morning := public.reach_morning(a,d,z,0);
    assert morning like '%0/1%' and morning like '%1/0%' and morning like '%9/9%' and morning not like '%1/9%', morning;
    assert public.reach_morning(b,d,z,0) not like '%0/1%';
  end loop;
end $$;
rollback;
