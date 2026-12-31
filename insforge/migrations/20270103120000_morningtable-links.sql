-- One seed per task, including archived instances. One walk per series.
-- A shared series carries its full history on the first requested member.
-- Each path must end at a parentless task within sixteen edges.
create function public.morning_table_links(u uuid, ids uuid[]) returns jsonb
language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  with recursive owned as (
    select t.id,t.parent_task_id,t.repeat_cfg_id
    from public.tasks t
    where t.user_id=u and t.id=any(ids) and t.deleted_at is null
      and t.status in ('todo','in_progress','done')
      and (auth.uid() is null or auth.uid()=u)
      and exists (
        select from public.account_gate g join auth.users h on h.id=g.user_id
        where g.user_id=u and g.approval_status='approved' and g.is_active is not false
          and g.deleted_at is null and h.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%'
      )
      and (t.repeat_cfg_id is null or exists (
        select from public.task_repeat_cfgs cfg where cfg.user_id=u and cfg.id=t.repeat_cfg_id and cfg.deleted_at is null
      ))
  ), series as (
    select repeat_cfg_id,array_agg(id order by id) as members
    from owned where repeat_cfg_id is not null group by repeat_cfg_id
  ), seeds as (
    select id leader,false shared,id,parent_task_id,true requested
    from owned where repeat_cfg_id is null
    union all
    select s.members[1],cardinality(s.members)>1,t.id,t.parent_task_id,t.id=any(s.members)
    from series s join public.tasks t on t.user_id=u and t.repeat_cfg_id=s.repeat_cfg_id
  ), walk(leader,shared,id,parent_task_id,requested,path) as (
    select leader,shared,id,parent_task_id,requested,array[id] from seeds
    union all
    select w.leader,w.shared,p.id,p.parent_task_id,false,w.path||p.id
    from walk w join lateral (
      select id,parent_task_id,user_id from public.tasks where id=w.parent_task_id offset 0
    ) p on p.user_id=u
    where cardinality(w.path)<=16 and not p.id=any(w.path)
  ), reached as (
    select leader,id,bool_or(shared) shared,bool_or(requested) requested,
      bool_or(cardinality(path)=1) as instance,
      count(*) filter(where cardinality(path)=1)-count(*) filter(where parent_task_id is null) as unfinished
    from walk group by leader,id
  ), pages as (
    select k.key,count(*) as matches,min(n.title) as title,bool_or(n.deleted_at is not null) as deleted
    from public.notes n cross join lateral (values (n.id::text),(regexp_replace(lower(btrim(n.title)),'\s+','-','g'))) k(key)
    where n.user_id=u and n.page_type='project'
    group by k.key
  ), details as (
    select w.*,t.title,t.description,t.checklist,t.parent_task_id,t.repeat_cfg_id,t.project_id,t.project_name,
      case when exists (select from pg_attribute where attrelid='public.tasks'::regclass and attname='list_name' and not attisdropped) then to_jsonb(t)->>'list_name' end as list_name,
      case when p.matches=1 and not p.deleted then p.title
        when p.matches is null and t.project_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          then coalesce(t.project_name,replace(t.project_id,'-',' '))
      end as project_title
    from reached w join lateral (select * from public.tasks where id=w.id offset 0) t on t.user_id=u
    left join pages p on p.key=lower(t.project_id)
  ), family as (
    select leader,
      json_agg(json_build_object('id',id,'parentTaskId',parent_task_id,
        'parentTitle',(select p.title from (
          select title,user_id from public.tasks where id=d.parent_task_id offset 0
        ) p where p.user_id=u),
        'repeatCfgId',repeat_cfg_id,'projectId',project_id,'projectName',project_name,
        'projectTitle',project_title,'listName',list_name)) filter(where requested) as members,
      json_agg(title order by id) filter(where not shared and id<>leader and instance) as repeats,
      json_agg(case
        when shared then json_build_object('taskId',id,'instance',instance,'title',title,'description',description,
          'checklist',checklist,'projectName',project_name,'projectTitle',project_title,'listName',list_name)
        when description is null and checklist is null and project_name is null and project_title is null and list_name is null
          then json_build_object('title',title,'titleOnly',true)
        else json_build_object('title',title,'description',description,'checklist',checklist,
          'projectName',project_name,'projectTitle',project_title,'listName',list_name) end
        order by id) filter(where shared or id<>leader) as related
    from details d group by leader
    having sum(unfinished)=0 and bool_and(btrim(title)<>'' and (project_id is null or coalesce(btrim(project_title),'')<>''))
  )
  select jsonb_build_object('tasks',coalesce(jsonb_agg(m::jsonb || jsonb_build_object(
    'repeatTitles',case when m->>'repeatCfgId' is not null then coalesce(f.repeats,'[]') end,
    'sharedWithId',case when m->>'id'<>f.leader::text then f.leader end,
    'related',case when m->>'id'=f.leader::text then coalesce(f.related,'[]') else '[]' end
  )),'[]'::jsonb))
  from family f cross join lateral json_array_elements(f.members) m
$$;
revoke execute on function public.morning_table_links(uuid,uuid[]) from public,anon,authenticated;
