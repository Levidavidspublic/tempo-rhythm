-- Server-only companion to open_tasks. Check each requested task and every
-- other instance of its series, including archived instances and parents.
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
  ), seeds as (
    select id as root,id,parent_task_id from owned
    union all
    select o.id,t.id,t.parent_task_id from owned o
      join public.tasks t on t.user_id=u and t.repeat_cfg_id=o.repeat_cfg_id and t.id<>o.id
  ), walk(root,id,parent_task_id,path) as (
    select root,id,parent_task_id,array[id] from seeds
    union all
    select w.root,p.id,p.parent_task_id,w.path||p.id
    from walk w join public.tasks p on p.user_id=u and p.id=w.parent_task_id
    where cardinality(w.path)<=16 and not p.id=any(w.path)
  ), complete as (
    -- Each seed must reach a parentless row within 16 edges. A missing
    -- parent, a cycle or a longer path produces no such end for that seed.
    select root from walk group by root
    having count(*) filter(where cardinality(path)=1)=count(*) filter(where parent_task_id is null)
  ), pages as (
    select k.key,count(*) as matches,min(n.title) as title,bool_or(n.deleted_at is not null) as deleted
    from public.notes n cross join lateral (values (n.id::text),(regexp_replace(lower(btrim(n.title)),'\s+','-','g'))) k(key)
    where n.user_id=u and n.page_type='project'
    group by k.key
  ), details as (
    select t.id,t.title,t.description,t.checklist,t.project_id,t.project_name,to_jsonb(t)->>'list_name' as list_name,
      case when p.matches=1 and not p.deleted then p.title
        -- A name-based project can exist without a page. A UUID is a page reference.
        when p.matches is null and t.project_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          then coalesce(t.project_name,replace(t.project_id,'-',' '))
      end as project_title
    from public.tasks t left join pages p on p.key=lower(t.project_id)
    where t.user_id=u and t.id in (select id from walk)
  ), family as (
    select w.root,
      json_agg(d.title order by d.id) filter(where w.id<>w.root and w.instance) as repeats,
      json_agg(json_build_object('title',d.title,'description',d.description,'checklist',d.checklist,
        'projectName',d.project_name,'projectTitle',d.project_title,'listName',d.list_name)
        order by d.id) filter(where w.id<>w.root) as related
    from (select root,id,bool_or(cardinality(path)=1) as instance from walk group by root,id) w
    join complete c on c.root=w.root join details d on d.id=w.id
    group by w.root
    having bool_and(btrim(d.title)<>'' and (d.project_id is null or coalesce(btrim(d.project_title),'')<>''))
  )
  select json_build_object('tasks',coalesce(json_agg(json_build_object(
    'id',o.id,'parentTaskId',o.parent_task_id,'parentTitle',p.title,
    'repeatCfgId',o.repeat_cfg_id,'repeatTitles',case when o.repeat_cfg_id is not null then coalesce(f.repeats,'[]') end,
    'projectId',t.project_id,'projectName',t.project_name,'projectTitle',t.project_title,
    'listName',t.list_name,'related',coalesce(f.related,'[]')
  )),'[]'::json))::jsonb
  from owned o join family f on f.root=o.id join details t on t.id=o.id
  left join details p on p.id=o.parent_task_id
$$;
revoke execute on function public.morning_table_links(uuid,uuid[]) from public,anon,authenticated;
