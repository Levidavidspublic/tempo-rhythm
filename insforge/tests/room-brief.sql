-- On a local database after migrations, including the undo/reapply round.
begin;
do $$
declare
  person uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  rid uuid;
  card uuid;
  second uuid;
  plain uuid;
  put jsonb;
  yes jsonb;
  answer jsonb;
begin
  insert into auth.users(id,email,email_verified) values
    (person,person||'@example.invalid',true),(other,other||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (person,other);
  rid := (public.room(person,'create','{"title":"Garden"}')#>>'{room,id}')::uuid;
  put := jsonb_build_object('room',rid,'reason','plan','version',1,'seen','[]'::jsonb,
    'payload','{"text":"Update","briefSuggestion":{"purpose":"Plan the garden"}}'::jsonb);

  -- A card goes up once for what the caller has seen, and only on the brief it was made from.
  assert public.room(other,'approval_add',put)->>'error'='no_room';
  card := (public.room(person,'approval_add',put)#>>'{approval,id}')::uuid;
  assert card is not null;
  assert public.room(person,'approval_add',put)->>'error'='again';
  assert public.room(person,'approval_add',put||jsonb_build_object('seen',jsonb_build_array(card),'version',2))->>'error'='again';
  second := (public.room(person,'approval_add',put||jsonb_build_object('seen',jsonb_build_array(card)))#>>'{approval,id}')::uuid;
  assert second is not null;

  -- One card with its room and brief, for its owner only.
  answer := public.room(person,'approval',jsonb_build_object('id',card));
  assert answer#>>'{approval,status}'='pending' and answer#>>'{room,id}'=rid::text and answer#>>'{brief,version}'='1';
  assert not answer->'approval' ? 'user_id' and not answer->'room' ? 'user_id' and not answer->'brief' ? 'user_id';
  assert public.room(other,'approval',jsonb_build_object('id',card))='{"approval":null,"room":null,"brief":null}';

  yes := jsonb_build_object('id',card,'decision','approved','brief','{"version":1,"purpose":"Plan the garden"}'::jsonb);
  assert public.room(other,'decide',yes)->>'ok'='false';
  -- A brief that moved on, a closed room or a failed write leave the card waiting and the brief as it was.
  answer := public.room(person,'decide',jsonb_set(yes,'{brief,version}','2'));
  assert answer->>'conflict'='true' and answer#>>'{brief,version}'='1';
  assert public.room(person,'decide',jsonb_set(yes,'{brief}','{"version":2}'))->>'conflict'='true';
  perform public.room(person,'archive',jsonb_build_object('id',rid));
  assert public.room(person,'decide',yes)->>'error'='no_room';
  perform public.room(person,'unarchive',jsonb_build_object('id',rid));
  begin
    perform public.room(person,'decide',jsonb_set(yes,'{brief,purpose}',to_jsonb(repeat('x',2001))));
    assert false,'too long was saved';
  exception when check_violation then null;
  end;
  begin
    perform public.room(person,'decide',yes||'{"decision":"declined"}');
    assert false,'a no was saved';
  exception when invalid_parameter_value then null;
  end;
  assert (select status='pending' and decided_at is null from public.room_approvals where id=card);
  assert (select purpose is null and version=1 from public.room_briefs where room_id=rid);

  -- The yes and the change are saved together, once.
  -- A part is saved: the card waits on with the rest, and untouched words keep their line breaks.
  update public.room_briefs set purpose=E'North\nSouth',decisions='["Tea  first"]' where room_id=rid;
  answer := public.room(person,'decide',jsonb_build_object('id',card,'decision','approved',
    'brief','{"version":1,"open_questions":[{"text":"Water?","by":"auto"}]}'::jsonb,
    'rest','{"text":"Rest","briefSuggestion":{"decisions_add":["TEA first"]}}'::jsonb));
  assert answer#>>'{approval,status}'='pending' and answer#>>'{approval,payload,text}'='Rest'
    and answer#>>'{approval,payload,revision}'='2';
  -- The card is another one now. A yes or a no to the first one does not count, and nothing is written.
  foreach put in array array[yes||'{"brief":{"version":2,"decisions":["No"]}}',yes||'{"brief":{"version":2,"decisions":["No"]},"revision":1}',
    yes||'{"brief":{"version":2,"decisions":["No"]},"revision":3}',jsonb_build_object('id',card,'decision','declined'),
    jsonb_build_object('id',card,'decision','declined','revision',1),jsonb_build_object('id',card,'decision','approved')] loop
    assert public.room(person,'decide',put)='{"ok":false,"error":"changed"}';
  end loop;
  assert (select status='pending' from public.room_approvals where id=card);
  yes := yes||'{"revision":2}';
  assert (select purpose=E'North\nSouth' and decisions='["Tea  first"]' and version=2 from public.room_briefs where room_id=rid);
  update public.room_briefs set purpose=null,version=1 where room_id=rid;
  -- Every waiting brief card counts, also past the first hundred cards.
  insert into public.room_approvals(user_id,room_id,reason,created_at)
    select person,rid,'send',now()-interval '1 day' from generate_series(1,100);
  assert jsonb_array_length(public.room(person,'approvals',jsonb_build_object('room',rid,'briefs',true))->'approvals')=2;
  assert public.room(other,'approvals',jsonb_build_object('room',rid,'briefs',true))='{"approvals":[]}';

  answer := public.room(person,'decide',yes);
  assert answer->>'ok'='true' and answer#>>'{approval,status}'='approved';
  assert (select purpose='Plan the garden' and version=2 from public.room_briefs where room_id=rid);
  assert public.room(person,'decide',jsonb_set(yes,'{brief,version}','2'))->>'error'='already_decided';
  -- Nothing left to write: the card is answered, the brief is not touched.
  assert public.room(person,'decide',jsonb_build_object('id',second,'decision','approved','brief','{"version":2}'::jsonb))->>'ok'='true';
  assert (select version=2 from public.room_briefs where room_id=rid);

  -- Other cards are answered as before, never with a brief.
  plain := (public.room(person,'approval_add',jsonb_build_object('room',rid,'reason','send'))#>>'{approval,id}')::uuid;
  assert public.room(person,'decide',jsonb_build_object('id',plain,'decision','approved','brief','{"version":2,"purpose":"No"}'::jsonb))->>'error'='already_decided';
  assert public.room(person,'decide',jsonb_build_object('id',plain,'decision','declined'))->>'ok'='true';
  assert (select purpose='Plan the garden' from public.room_briefs where room_id=rid);
  assert not has_function_privilege('authenticated','public.room(uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','public.room(uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.room_before_brief(uuid,text,jsonb)','execute');
end $$;
rollback;
