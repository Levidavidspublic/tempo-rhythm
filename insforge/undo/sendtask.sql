do $$
declare src text;
begin
  src := pg_get_functiondef('public.proposal_before_stop_all(uuid,text,jsonb)'::regprocedure);
  src := replace(src,
    'or a #> ''{payload,before}'' is distinct from p.payload->''before'' or a #> ''{payload,goalId}'' is distinct from p.payload->''goalId'' or a #> ''{payload,beforeTitle}'' is distinct from p.payload->''beforeTitle'' or a #> ''{payload,beforeDescription}'' is distinct from p.payload->''beforeDescription'' or a #> ''{payload,taskId}'' is distinct from p.payload->''taskId'' or a #> ''{payload,seen}'' is distinct from p.payload->''seen''',
    'or a #> ''{payload,before}'' is distinct from p.payload->''before''');
  execute src;

  src := pg_get_functiondef('public.flow_proposal_task(uuid,text,uuid,jsonb)'::regprocedure);
  src := replace(src, '''doOn'',''dueOn'',''taskId'',''seen''] <> ''{}''', '''doOn'',''dueOn'',''taskId''] <> ''{}''');
  src := replace(src, 'array[''taskId'',''title'',''checklist'',''seen''] <> ''{}''', 'array[''taskId'',''title'',''checklist''] <> ''{}''');
  src := replace(src,
    'if btrim(t.title) <> btrim(p->>''title'') or (p ? ''seen'' and t.updated_at::text is distinct from p->>''seen'') then raise serialization_failure; end if;',
    'if btrim(t.title) <> btrim(p->>''title'') then raise serialization_failure; end if;');
  execute src;

  src := pg_get_functiondef('public.flow_proposal_kind(text,uuid,text,uuid,jsonb)'::regprocedure);
  src := replace(src,
    'when ''memory'' then return public.flow_proposal_memory(u,op,k,p); when ''goal'' then return public.flow_proposal_goal(u,op,k,p);',
    'when ''memory'' then return public.flow_proposal_memory(u,op,k,p);');
  execute src;
end $$;

drop function public.flow_proposal_goal(uuid, text, uuid, jsonb);
alter table public.flow_proposals drop constraint flow_proposals_kind_check;
alter table public.flow_proposals add constraint flow_proposals_kind_check
  check (kind in ('task', 'event', 'block', 'page', 'memory')) not valid;
drop function public.part_sendtask(uuid, text, jsonb);
drop table public.part_sendtask;
