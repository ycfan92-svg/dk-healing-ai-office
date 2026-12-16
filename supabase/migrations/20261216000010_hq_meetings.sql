-- =====================================================================
-- DK AI Headquarters — 0010 Phase 3 (part 1): meeting engine + shift handover
-- Meetings and handovers are prepared from real records by SQL rules
-- (Tier 0, no paid AI). Action items become tracked tasks; items that are
-- already open as tasks are linked instead of duplicated. Meetings with
-- nothing to discuss are cancelled automatically.
-- =====================================================================

alter table public.hq_automations drop constraint if exists hq_automations_frequency_check;
alter table public.hq_automations add constraint hq_automations_frequency_check
  check (frequency in ('hourly', 'daily', 'weekly', 'monthly', 'shift', 'event', 'manual'));

create table public.hq_meetings (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  kind text not null check (kind in ('executive', 'administration', 'sales', 'creative', 'finance', 'technology', 'cross_department')),
  title text not null,
  objective text,
  room_code text,
  status text not null default 'in_progress' check (status in ('scheduled', 'in_progress', 'completed', 'cancelled')),
  mode text not null default 'rule' check (mode in ('rule', 'ai')),
  chair_agent_id uuid references public.ai_agents(id),
  participant_ids uuid[] not null default '{}',
  agenda jsonb not null default '[]',
  supporting_data jsonb not null default '{}',
  decisions jsonb not null default '[]',
  risks jsonb not null default '[]',
  minutes text,
  approval_required boolean not null default false,
  cancel_reason text,
  automation_id uuid references public.hq_automations(id),
  started_at timestamptz,
  ended_at timestamptz,
  ai_cost_usd numeric(10,4) not null default 0,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hq_meetings_time_idx on public.hq_meetings (created_at desc);
create trigger hq_meetings_updated_at before update on public.hq_meetings for each row execute function public.set_updated_at();

create table public.hq_meeting_messages (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.hq_meetings(id),
  agent_id uuid references public.ai_agents(id),
  purpose text not null check (purpose in ('share_result', 'request_information', 'report_exception', 'delegate_task', 'request_approval', 'decision', 'resolve_conflict', 'escalate_issue')),
  body text not null,
  task_id uuid references public.hq_tasks(id),
  created_at timestamptz not null default clock_timestamp()
);
create index hq_meeting_messages_meeting_idx on public.hq_meeting_messages (meeting_id, created_at);

alter table public.hq_tasks add column meeting_id uuid references public.hq_meetings(id);
create index hq_tasks_meeting_idx on public.hq_tasks (meeting_id) where meeting_id is not null;

create table public.hq_shift_handovers (
  id uuid primary key default gen_random_uuid(),
  for_date date not null,
  to_shift text not null check (to_shift in ('morning', 'evening', 'night')),
  from_shift text not null,
  title text not null,
  summary jsonb not null,
  body text not null,
  agent_id uuid references public.ai_agents(id),
  created_at timestamptz not null default now(),
  unique (for_date, to_shift)
);

-- ---------------------------------------------------------------------
-- Engine updates: 'shift' frequency, handler-written run messages, meeting close-out
-- ---------------------------------------------------------------------
create or replace function public.hq_next_run(p_frequency text, p_run_at time, p_from timestamptz default now()) returns timestamptz
language plpgsql stable set search_path = public as $$
declare
  v_local timestamp := p_from at time zone 'Asia/Kuala_Lumpur';
  v_next timestamp;
begin
  case p_frequency
    when 'hourly' then return date_trunc('hour', p_from) + interval '1 hour';
    when 'shift' then  -- shift changes at 00:00, 08:00 and 16:00 Malaysia time
      v_next := v_local::date + make_interval(hours => ((extract(hour from v_local)::int / 8) + 1) * 8);
    when 'daily' then
      v_next := v_local::date + p_run_at;
      if v_next <= v_local then v_next := v_next + interval '1 day'; end if;
    when 'weekly' then
      v_next := (date_trunc('week', v_local)::date + p_run_at);  -- Monday
      if v_next <= v_local then v_next := v_next + interval '7 days'; end if;
    when 'monthly' then
      v_next := (date_trunc('month', v_local)::date + p_run_at);
      if v_next <= v_local then v_next := (date_trunc('month', v_local) + interval '1 month')::date + p_run_at; end if;
    else return null;
  end case;
  return v_next at time zone 'Asia/Kuala_Lumpur';
end $$;

create or replace function public.hq_run_automation(p_code text, p_dry_run boolean default false, p_trigger text default 'manual') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.hq_automations;
  ag public.ai_agents;
  f public.hq_finding;
  v_run uuid;
  v_start timestamptz := clock_timestamp();
  v_key text;
  v_task uuid;
  v_created int := 0; v_updated int := 0; v_closed int := 0; v_findings int := 0;
  v_details jsonb := '[]';
  v_err text;
  v_msg text;
begin
  -- Manual runs need Finance/Owner; scheduled runs come from the server (no user).
  if auth.uid() is not null and not public.is_finance() then raise exception 'You do not have permission to do this'; end if;
  select * into a from public.hq_automations where code = p_code;
  if a.id is null then raise exception 'Unknown automation %', p_code; end if;
  if a.handler is null then raise exception '「%」尚未开发，不能执行', a.name_zh; end if;
  if cardinality(a.requires) > 0 then raise exception '「%」缺少接入：%', a.name_zh, array_to_string(a.requires, ', '); end if;
  if not p_dry_run and a.status <> 'enabled' then
    raise exception '「%」未启用。可以先用「测试运行」查看结果。', a.name_zh;
  end if;
  select * into ag from public.ai_agents where id = a.agent_id;

  begin
    -- Server-side permission check (not just a prompt): the responsible agent must be allowed to create tasks.
    if not p_dry_run and (ag.id is null or not public.hq_agent_can(ag.id, 'tasks.create')) then
      raise exception '负责员工 % 未启用或没有「创建内部任务」权限', coalesce(ag.name, '—');
    end if;
    perform set_config('hq.actor_agent', coalesce(ag.id::text, ''), true);
    perform set_config('hq.run_message', '', true);

    for f in execute format('select * from public.%I($1, $2)', a.handler) using a.id, p_dry_run loop
      v_findings := v_findings + 1;
      v_key := a.code || ':' || f.dedupe_key;
      if p_dry_run then
        v_details := v_details || jsonb_build_object('title', f.title, 'objective', f.objective, 'priority', f.priority, 'link', f.link);
        continue;
      end if;
      select id into v_task from public.hq_tasks where dedupe_key = v_key and status not in ('completed', 'cancelled', 'failed');
      if v_task is null then
        insert into public.hq_tasks (title, objective, division_id, department_id, assignee_agent_id, priority, due_date, source,
                                     automation_id, dedupe_key, link, created_by, created_by_agent_id, last_seen_at)
        values (f.title, f.objective, coalesce(f.division_id, a.division_id), ag.department_id, ag.id, coalesce(f.priority, 'normal'), f.due_date,
                'automation', a.id, v_key, f.link, null, ag.id, v_start);
        v_created := v_created + 1;
      else
        update public.hq_tasks set last_seen_at = v_start, occurrences = occurrences + 1, objective = f.objective, title = f.title,
               priority = case when f.priority = 'urgent' or (f.priority = 'high' and priority in ('low', 'normal')) then f.priority else priority end
        where id = v_task;
        v_updated := v_updated + 1;
      end if;
    end loop;

    if not p_dry_run then
      -- Conditions that disappeared: close untouched automation tasks (flagged auto_closed, excluded from KPIs).
      with closed as (
        update public.hq_tasks set status = 'completed', auto_closed = true, result = '条件已解除，系统自动关闭（' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'DD Mon HH24:MI') || '）'
        where automation_id = a.id and status in ('new', 'assigned') and last_seen_at < v_start
        returning 1)
      select count(*) into v_closed from closed;
    end if;

    v_msg := case when p_dry_run then format('测试运行：会产生 %s 项发现（未写入任何资料）', v_findings)
                  else format('发现 %s 项 · 新任务 %s · 更新 %s · 自动关闭 %s', v_findings, v_created, v_updated, v_closed) end;
    -- handlers that produce their own records (meetings, handovers) describe the result themselves
    if not p_dry_run then v_msg := coalesce(nullif(current_setting('hq.run_message', true), ''), v_msg); end if;
    insert into public.hq_automation_runs (automation_id, started_at, finished_at, status, trigger, findings, tasks_created, tasks_updated, tasks_closed, message, details, triggered_by)
    values (a.id, v_start, clock_timestamp(), case when p_dry_run then 'dry_run' else 'success' end, p_trigger, v_findings, v_created, v_updated, v_closed,
            v_msg, case when p_dry_run then v_details end, auth.uid())
    returning id into v_run;
    if not p_dry_run then
      update public.hq_automations set last_run_at = v_start, last_status = 'success', last_message = v_msg, last_error = null, consecutive_failures = 0,
             next_run_at = public.hq_next_run(frequency, run_at, v_start)
      where id = a.id;
    end if;
    return jsonb_build_object('ok', true, 'run_id', v_run, 'message', v_msg, 'findings', v_findings, 'details', v_details);
  exception when others then
    v_err := sqlerrm;
  end;

  -- Failure path (the block above was rolled back; nothing half-done is kept).
  insert into public.hq_automation_runs (automation_id, started_at, finished_at, status, trigger, message, error, triggered_by)
  values (a.id, v_start, clock_timestamp(), 'failed', p_trigger, '执行失败', v_err, auth.uid()) returning id into v_run;
  if not p_dry_run then
    update public.hq_automations set last_run_at = v_start, last_status = 'failed', last_error = v_err, consecutive_failures = consecutive_failures + 1,
           -- retry with exponential backoff (10, 20, 40 min…), then fall back to the normal schedule
           next_run_at = case when consecutive_failures + 1 <= retry_max then now() + (interval '10 minutes' * power(2, consecutive_failures))
                              else public.hq_next_run(frequency, run_at, now()) end
    where id = a.id returning * into a;
    if a.consecutive_failures >= greatest(a.retry_max, 1) then
      -- escalate once (de-duplicated) to BYTE and the Founder
      insert into public.hq_tasks (title, objective, department_id, assignee_agent_id, priority, source, dedupe_key, link, created_by, created_by_agent_id)
      select '自动化连续失败：' || a.name_zh, '已连续失败 ' || a.consecutive_failures || ' 次。最近错误：' || v_err, b.department_id, b.id, 'urgent', 'automation',
             'escalation:' || a.code, '/hq/automations/' || a.id, null, b.id
      from public.ai_agents b where b.employee_code = 'AI-025'
        and not exists (select 1 from public.hq_tasks t where t.dedupe_key = 'escalation:' || a.code and t.status not in ('completed', 'cancelled', 'failed'));
      if found then
        perform public.notify_users(array(select id from public.profiles where role = 'owner' and is_active), 'hq.automation_failed',
          '自动化连续失败：' || a.name_zh, v_err, '/hq/automations/' || a.id, 'hq_automation', a.id);
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', false, 'run_id', v_run, 'error', v_err);
end $$;

create or replace function public.hq_run_due_automations() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  if not coalesce((select enabled from public.feature_flags where key = 'hq.scheduler'), false) then return 0; end if;
  for r in select code from public.hq_automations
           where status = 'enabled' and handler is not null and cardinality(requires) = 0 and (next_run_at is null or next_run_at <= now())
           order by next_run_at nulls first limit 20
  loop
    perform public.hq_run_automation(r.code, false, 'schedule');
    n := n + 1;
  end loop;
  -- meetings end when their time slot is over
  update public.hq_meetings set status = 'completed' where status = 'in_progress' and ended_at <= now();
  -- housekeeping: expire short-term agent memory
  delete from public.ai_agent_memory where kind = 'short_term' and expires_at < now();
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Meeting engine (rule mode). One automation per meeting type: meeting_<kind>.
-- Agenda = findings of the department's own rule checks (dry run) + key figures.
-- ---------------------------------------------------------------------
create or replace function public.hq_rule_meeting(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  a public.hq_automations;
  v_kind text;
  v_codes text[]; v_chair_code text; v_room text; v_title text; v_objective text; v_srcs text[];
  v_part uuid[]; v_chair uuid; v_nova uuid := (select id from public.ai_agents where employee_code = 'AI-001');
  v_src text; sa public.hq_automations; f public.hq_finding;
  v_items jsonb := '[]'; it jsonb; v_extra int := 0;
  v_meeting uuid; v_ref text; v_task uuid; v_owner uuid; v_speaker uuid; v_due date;
  v_created int := 0; v_linked int := 0; v_n int := 0;
  v_today date := public.my_today();
  v_data jsonb := '{}';
  v_decisions jsonb := '[]'; v_risks jsonb := '[]';
  v_minutes text;
  v_name text;
begin
  select * into a from public.hq_automations where id = p_automation;
  v_kind := replace(a.code, 'meeting_', '');
  case v_kind
    when 'executive' then
      v_codes := array['AI-001', 'AI-002', 'AI-003', 'AI-004', 'AI-005', 'AI-006', 'AI-007']; v_chair_code := 'AI-001'; v_room := 'f3_board';
      v_title := '管理层会议'; v_objective := '检视四大品牌表现、任务积压及需要 Founder 决定的事项。';
      v_srcs := array['kai_division_health', 'luna_division_health', 'sage_division_health', 'amber_division_health', 'atlas_task_backlog'];
    when 'sales' then
      v_codes := array['AI-010', 'AI-011', 'AI-012', 'AI-004', 'AI-005', 'AI-006', 'AI-007']; v_chair_code := 'AI-010'; v_room := 'f1_meeting';
      v_title := '销售会议'; v_objective := '根据实际销售数据检查目标进度、未付款客户及客户跟进。';
      v_srcs := array['alex_sales_targets', 'felix_receivables', 'bella_customer_contact'];
    when 'finance' then
      v_codes := array['AI-021', 'AI-022', 'AI-023']; v_chair_code := 'AI-021'; v_room := 'f3_board';
      v_title := '财务会议'; v_objective := '讨论应收款、缺漏凭证、重复记录及会计师进度。';
      v_srcs := array['felix_receivables', 'ivy_missing_receipts', 'vera_duplicates'];
    when 'administration' then
      v_codes := array['AI-008', 'AI-009']; v_chair_code := 'AI-008'; v_room := 'f3_board';
      v_title := '行政会议'; v_objective := '讨论公司资料、文件及行政待办。';
      v_srcs := array['olivia_company_profile'];
    when 'technology' then
      v_codes := array['AI-024', 'AI-025', 'AI-026']; v_chair_code := 'AI-024'; v_room := 'f2_meeting';
      v_title := '技术会议'; v_objective := '讨论自动化失败、系统问题及定时器状态。';
      v_srcs := array['byte_automation_health'];
    when 'creative' then
      v_codes := array['AI-013', 'AI-014', 'AI-015', 'AI-016', 'AI-017']; v_chair_code := 'AI-013'; v_room := 'f2_meeting';
      v_title := '创意会议'; v_objective := '讨论待处理的内容任务及品牌规范。';
      v_srcs := array[]::text[];
    else raise exception 'Unknown meeting type %', v_kind;
  end case;

  -- Only enabled employees attend; NOVA joins to coordinate when a team is too small.
  select coalesce(array_agg(id order by sort_order), '{}') into v_part from public.ai_agents where employee_code = any(v_codes) and activation = 'active';
  if cardinality(v_part) < 2 and not (v_nova = any(v_part)) then v_part := v_part || v_nova; end if;
  select id into v_chair from public.ai_agents where employee_code = v_chair_code and activation = 'active';
  v_chair := coalesce(v_chair, v_part[1]);

  -- Agenda from the department's own checks (read-only dry runs; nothing is written by them).
  foreach v_src in array v_srcs loop
    select * into sa from public.hq_automations where code = v_src and handler is not null;
    continue when sa.id is null;
    for f in execute format('select * from public.%I($1, true)', sa.handler) using sa.id loop
      v_n := v_n + 1;
      v_items := v_items || jsonb_build_object('key', v_src || ':' || f.dedupe_key, 'title', f.title, 'detail', f.objective, 'priority', coalesce(f.priority, 'normal'),
        'owner', coalesce(sa.agent_id, v_chair), 'automation_id', sa.id, 'division_id', f.division_id, 'link', f.link, 'due', f.due_date);
      if p_dry then return next f; end if;
    end loop;
    sa := null;
  end loop;

  -- Creative: open content work is the agenda.
  if v_kind = 'creative' then
    for f in select 'creative_task:' || t.id, '跟进内容任务：' || t.title, '任务 ' || t.ref_no || ' 仍未完成（' || t.status || '）。', t.division_id, t.priority, '/hq/tasks/' || t.id, t.due_date
             from public.hq_tasks t join public.hq_departments d on d.id = t.department_id
             where d.code = 'creative_studio' and t.status not in ('completed', 'cancelled', 'failed') order by t.created_at limit 10 loop
      v_n := v_n + 1;
      v_items := v_items || jsonb_build_object('key', f.dedupe_key, 'title', f.title, 'detail', f.objective, 'priority', f.priority, 'owner', v_chair, 'existing', true, 'link', f.link);
      if p_dry then return next f; end if;
    end loop;
  end if;
  if p_dry then return; end if;

  -- Keep meetings short: the 12 most important items; the rest stay with their own automations.
  if v_n > 12 then
    v_extra := v_n - 12;
    select jsonb_agg(x order by case x->>'priority' when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end, ord)
      into v_items from (select x, ord from jsonb_array_elements(v_items) with ordinality as e(x, ord)
                         order by case x->>'priority' when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end, ord limit 12) q;
    v_n := 12;
  end if;
  -- Whoever owns an agenda item attends (if enabled).
  v_part := v_part || coalesce((select array_agg(distinct ag.id) from jsonb_array_elements(v_items) x join public.ai_agents ag on ag.id = (x->>'owner')::uuid
                                where ag.activation = 'active' and not (ag.id = any(v_part))), '{}');

  if v_kind in ('executive', 'sales', 'finance') then v_data := public.hq_build_briefing(v_today); end if;
  if v_kind = 'technology' then
    v_data := jsonb_build_object(
      'runs_24h', (select count(*) from public.hq_automation_runs where started_at > now() - interval '24 hours' and status = 'success'),
      'failures_24h', (select count(*) from public.hq_automation_runs where started_at > now() - interval '24 hours' and status = 'failed'),
      'failing_now', (select count(*) from public.hq_automations where status = 'enabled' and consecutive_failures > 0));
  end if;
  if v_kind = 'administration' then
    v_data := jsonb_build_object('knowledge_drafts', (select count(*) from public.hq_knowledge_docs where status = 'draft'),
      'open_admin_tasks', (select count(*) from public.hq_tasks t join public.hq_departments d on d.id = t.department_id where d.code = 'administration' and t.status not in ('completed', 'cancelled', 'failed')));
  end if;

  -- Nothing to discuss → cancel (no AI, no noise).
  if v_n = 0 then
    -- One cancelled record per meeting type per day is enough.
    select ref_no into v_ref from public.hq_meetings where kind = v_kind and status = 'cancelled' and created_at::date = now()::date limit 1;
    if v_ref is not null then
      perform set_config('hq.run_message', v_ref || ' 已取消：仍然没有待讨论事项', true);
      return;
    end if;
    v_ref := public.next_ref('MTG', v_today);
    insert into public.hq_meetings (ref_no, kind, title, objective, room_code, status, chair_agent_id, participant_ids, supporting_data, cancel_reason, automation_id, created_by)
    values (v_ref, v_kind, v_title || ' · ' || to_char(v_today, 'DD Mon'), v_objective, v_room, 'cancelled', v_chair, v_part, v_data,
            '没有新数据或待决事项，会议自动取消（不消耗 AI）。', p_automation, null);
    perform set_config('hq.run_message', v_ref || ' 自动取消：没有待讨论事项', true);
    return;
  end if;

  v_ref := public.next_ref('MTG', v_today);
  insert into public.hq_meetings (ref_no, kind, title, objective, room_code, status, chair_agent_id, participant_ids, agenda, supporting_data, automation_id, started_at, ended_at, created_by)
  values (v_ref, v_kind, v_title || ' · ' || to_char(v_today, 'DD Mon'), v_objective, v_room, 'in_progress', v_chair, v_part, v_items, v_data, p_automation,
          now(), now() + interval '10 minutes', null)
  returning id into v_meeting;

  insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
  values (v_meeting, v_chair, 'share_result', format('会议开始。目的：%s 今天有 %s 项议题（全部来自系统记录）。', v_objective, v_n));
  if v_data ? 'mtd_revenue' then
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
    values (v_meeting, coalesce((select id from public.ai_agents where employee_code in ('AI-003', 'AI-021') and id = any(v_part) order by employee_code limit 1), v_chair), 'share_result',
      format('本月累计收入 RM %s，已批准支出 RM %s；昨日收入 RM %s。待处理：Founder 审批 %s 项、逾期发票 %s 张。',
        to_char((v_data->>'mtd_revenue')::numeric, 'FM999,999,990.00'), to_char((v_data->>'mtd_expenses')::numeric, 'FM999,999,990.00'),
        to_char((v_data->>'yesterday_revenue')::numeric, 'FM999,999,990.00'),
        (v_data->'action_required'->>'hq_approvals'), (v_data->'action_required'->>'overdue_invoices')));
  end if;
  if v_data ? 'runs_24h' then
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
    values (v_meeting, coalesce((select id from public.ai_agents where employee_code = 'AI-025' and id = any(v_part)), v_chair), 'share_result',
      format('过去 24 小时自动化成功 %s 次、失败 %s 次；目前有 %s 个自动化处于失败状态。', v_data->>'runs_24h', v_data->>'failures_24h', v_data->>'failing_now'));
  end if;

  -- Each agenda item: the responsible employee reports it, the chair assigns it as a tracked task.
  for it in select * from jsonb_array_elements(v_items) loop
    v_owner := (it->>'owner')::uuid;
    v_speaker := case when v_owner = any(v_part) then v_owner else v_chair end;
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
    values (v_meeting, v_speaker, 'report_exception', (it->>'title') || coalesce('：' || split_part(it->>'detail', E'\n', 1), ''));

    select id into v_task from public.hq_tasks where dedupe_key = it->>'key' and status not in ('completed', 'cancelled', 'failed');
    if v_task is null and (it->>'existing')::boolean is true then
      v_task := (regexp_replace(it->>'key', '^creative_task:', ''))::uuid;
    end if;
    v_due := coalesce((it->>'due')::date, v_today + case it->>'priority' when 'urgent' then 1 when 'high' then 2 else 5 end);
    if v_task is null then
      insert into public.hq_tasks (title, objective, division_id, department_id, assignee_agent_id, priority, due_date, source, automation_id, dedupe_key, link,
                                   created_by, created_by_agent_id, last_seen_at, meeting_id)
      values (it->>'title', it->>'detail', (it->>'division_id')::uuid, (select department_id from public.ai_agents where id = v_owner), v_owner, it->>'priority', v_due,
              'meeting', (it->>'automation_id')::uuid, it->>'key', it->>'link', null, v_chair, clock_timestamp(), v_meeting)
      returning id into v_task;
      v_created := v_created + 1;
    else
      update public.hq_tasks set meeting_id = coalesce(meeting_id, v_meeting) where id = v_task;
      insert into public.hq_task_events (task_id, kind, body, actor_agent_id) values (v_task, 'comment', '在 ' || v_ref || ' ' || v_title || '中讨论，继续跟进。', v_chair);
      v_linked := v_linked + 1;
    end if;
    select name into v_name from public.ai_agents where id = v_owner;
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body, task_id)
    values (v_meeting, v_chair, 'delegate_task', format('决定：由 %s 负责「%s」，期限 %s。', v_name, it->>'title', to_char(v_due, 'DD Mon')), v_task);
    v_decisions := v_decisions || jsonb_build_object('text', format('由 %s 负责：%s', v_name, it->>'title'), 'owner', v_owner, 'task_id', v_task, 'due', v_due);
    if it->>'priority' in ('urgent', 'high') then v_risks := v_risks || jsonb_build_object('text', it->>'title', 'priority', it->>'priority'); end if;
    v_task := null;
  end loop;

  insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
  values (v_meeting, v_chair, 'share_result', format('会议结束：%s 项行动（新任务 %s，合并已有任务 %s）。%sNOVA 会追踪完成情况。', v_n, v_created, v_linked, case when v_extra > 0 then '另有 ' || v_extra || ' 项较次要事项由各自动化规则继续处理。' else '' end));

  select string_agg(format('%s. %s', rn, d->>'text'), E'\n') into v_minutes
  from (select d, row_number() over () rn from jsonb_array_elements(v_decisions) d) x;
  update public.hq_meetings set decisions = v_decisions, risks = v_risks, approval_required = exists (select 1 from jsonb_array_elements(v_risks) r where r->>'priority' = 'urgent'),
         minutes = format(E'%s\n参加：%s\n\n决定及行动项：\n%s', v_objective,
                          (select string_agg(name, '、' order by sort_order) from public.ai_agents where id = any(v_part)), v_minutes)
  where id = v_meeting;

  perform set_config('hq.run_message', format('%s %s：%s 项议题 · 新任务 %s · 合并已有 %s', v_ref, v_title, v_n, v_created, v_linked), true);
  return;
end $$;

-- ---------------------------------------------------------------------
-- Shift handover at 00:00 / 08:00 / 16:00 (Malaysia time)
-- ---------------------------------------------------------------------
create or replace function public.hq_rule_shift_handover(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := now() at time zone 'Asia/Kuala_Lumpur';
  v_h int := extract(hour from v_local)::int;
  v_to text := case when v_h >= 16 then 'evening' when v_h >= 8 then 'morning' else 'night' end;
  v_from text := case v_to when 'morning' then 'night' when 'evening' then 'morning' else 'evening' end;
  v_label text := case v_to when 'morning' then '早班' when 'evening' then '晚班' else '夜班' end;
  v_from_label text := case v_from when 'morning' then '早班' when 'evening' then '晚班' else '夜班' end;
  v_since timestamptz := coalesce((select max(created_at) from public.hq_shift_handovers), now() - interval '8 hours');
  v_today date := public.my_today();
  v_sum jsonb;
  v_body text;
  v_urgent text;
  v_id uuid;
  f public.hq_finding;
begin
  select jsonb_build_object(
    'since', v_since,
    'open', (select count(*) from public.hq_tasks where status not in ('completed', 'cancelled', 'failed')),
    'created', (select count(*) from public.hq_tasks where created_at >= v_since),
    'completed', (select count(*) from public.hq_tasks where status = 'completed' and not auto_closed and completed_at >= v_since),
    'auto_resolved', (select count(*) from public.hq_tasks where auto_closed and completed_at >= v_since),
    'overdue', (select count(*) from public.hq_tasks where due_date < v_today and status not in ('completed', 'cancelled', 'failed')),
    'due_24h', (select count(*) from public.hq_tasks where due_date between v_today and v_today + 1 and status not in ('completed', 'cancelled', 'failed')),
    'waiting_approval', (select count(*) from public.hq_approval_requests where status = 'pending'),
    'blocked', (select count(*) from public.hq_tasks where status = 'blocked'),
    'failing_automations', (select count(*) from public.hq_automations where status = 'enabled' and consecutive_failures > 0),
    'meetings', (select count(*) from public.hq_meetings where created_at >= v_since and status <> 'cancelled'),
    'urgent', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'ref', t.ref_no, 'title', t.title, 'priority', t.priority, 'agent', a.name) order by t.priority = 'urgent' desc, t.created_at), '[]')
               from (select * from public.hq_tasks where priority in ('urgent', 'high') and status not in ('completed', 'cancelled', 'failed') order by created_at limit 8) t
               left join public.ai_agents a on a.id = t.assignee_agent_id)
  ) into v_sum;

  select string_agg(format('· %s %s（%s）', x->>'ref', x->>'title', coalesce(x->>'agent', '未分派')), E'\n') into v_urgent from jsonb_array_elements(v_sum->'urgent') x;
  v_body := format(E'%s → %s 交班\n本班新增任务 %s 项、完成 %s 项（另有 %s 项条件解除自动关闭）。\n目前未完成 %s 项，其中逾期 %s 项、24 小时内到期 %s 项、受阻 %s 项。\n等待 Founder 批准 %s 项；自动化失败 %s 个；本班会议 %s 场。%s',
    v_from_label, v_label, v_sum->>'created', v_sum->>'completed', v_sum->>'auto_resolved', v_sum->>'open', v_sum->>'overdue', v_sum->>'due_24h', v_sum->>'blocked',
    v_sum->>'waiting_approval', v_sum->>'failing_automations', v_sum->>'meetings', coalesce(E'\n\n需要优先处理：\n' || v_urgent, E'\n\n没有紧急或高优先事项。'));

  if p_dry then
    f := ('handover', v_label || '交班预览', v_body, null, 'normal', '/hq/meetings?tab=handover', null);
    return next f;
    return;
  end if;
  insert into public.hq_shift_handovers (for_date, to_shift, from_shift, title, summary, body, agent_id)
  values (v_today, v_to, v_from, format('%s交班 · %s', v_label, to_char(v_today, 'DD Mon')), v_sum, v_body, (select agent_id from public.hq_automations where id = p_automation))
  on conflict (for_date, to_shift) do update set summary = excluded.summary, body = excluded.body, created_at = now()
  returning id into v_id;
  -- Only the morning handover pings the Founder, and only when something is urgent (quiet hours otherwise).
  if v_to = 'morning' and jsonb_array_length(v_sum->'urgent') > 0 then
    perform public.notify_users(array(select id from public.profiles where role = 'owner' and is_active), 'hq.handover',
      'NOVA：夜班交接', format('有 %s 项紧急 / 高优先事项需要关注', jsonb_array_length(v_sum->'urgent')), '/hq/meetings?tab=handover', 'hq_handover', v_id);
  end if;
  perform set_config('hq.run_message', format('%s交班已整理：未完成 %s 项 · 紧急 %s 项', v_label, v_sum->>'open', jsonb_array_length(v_sum->'urgent')), true);
  return;
end $$;

-- ---------------------------------------------------------------------
-- Catalogue: meetings + shift handover (enabled, Tier 0)
-- ---------------------------------------------------------------------
insert into public.hq_automations (code, name, name_zh, description_zh, category, agent_id, frequency, run_at, conditions_zh, actions_zh, required_level, handler, status, sort_order)
select v.code, v.name, v.name_zh, v.description_zh, v.category, (select id from public.ai_agents where employee_code = v.agent),
       v.frequency, v.run_at::time, v.conditions_zh, v.actions_zh, 2, v.handler, 'enabled', v.sort_order
from (values
  ('meeting_executive', 'Executive meeting', '管理层会议', '用真实数据检视品牌表现、任务积压及待决事项，产生行动项。', 'executive', 'AI-001', 'daily', '09:30', '有品牌异常或任务积压才开会，否则自动取消', '会议纪要 + 行动项任务', 'hq_rule_meeting', 4),
  ('meeting_sales', 'Sales meeting', '销售会议', '检查销售目标、未付款客户及客户跟进。', 'revenue_sales', 'AI-010', 'daily', '10:00', '有销售待办才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 21),
  ('meeting_finance', 'Finance meeting', '财务会议', '讨论应收款、缺漏凭证、重复记录。', 'finance', 'AI-021', 'daily', '10:30', '有财务待办才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 36),
  ('meeting_administration', 'Administration meeting', '行政会议', '讨论公司资料及行政待办。', 'administration', 'AI-008', 'weekly', '11:00', '有行政待办才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 41),
  ('meeting_technology', 'Technology meeting', '技术会议', '讨论自动化失败及系统问题。', 'system_security', 'AI-025', 'daily', '11:30', '有系统问题才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 91),
  ('meeting_creative', 'Creative meeting', '创意会议', '讨论待处理的内容任务。', 'marketing', 'AI-013', 'weekly', '14:00', '有内容任务才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 61),
  ('shift_handover', 'Shift handover', '交班整理', '每次换班整理未完成任务、紧急事项、待批准、系统异常。', 'administration', 'AI-001', 'shift', '00:00', '每天 00:00 / 08:00 / 16:00', '保存交班记录（早班有紧急事项时通知 Founder）', 'hq_rule_shift_handover', 5)
) as v(code, name, name_zh, description_zh, category, agent, frequency, run_at, conditions_zh, actions_zh, handler, sort_order);
update public.hq_automations set next_run_at = public.hq_next_run(frequency, run_at, now()) where handler in ('hq_rule_meeting', 'hq_rule_shift_handover');
-- the two library templates these replace
update public.hq_automations set requires = array['已由会议中心取代'], name_zh = name_zh || '（已由会议中心取代）'
where code like 'tpl_%' and name_zh in ('会议安排', 'Shift Handover 交接');
update public.feature_flags set enabled = true, description_zh = '自动会议、会议纪要、行动项及交班（规则模式，不消耗 AI）。' where key = 'hq.meetings';

-- ---------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------
alter table public.hq_meetings enable row level security;
alter table public.hq_meeting_messages enable row level security;
alter table public.hq_shift_handovers enable row level security;
create policy hq_meetings_select on public.hq_meetings for select to authenticated using (public.is_finance());
create policy hq_meeting_messages_select on public.hq_meeting_messages for select to authenticated using (public.is_finance());
create policy hq_shift_handovers_select on public.hq_shift_handovers for select to authenticated using (public.is_finance());
grant select on public.hq_meetings, public.hq_meeting_messages, public.hq_shift_handovers to authenticated;
grant select, insert, update, delete on public.hq_meetings, public.hq_meeting_messages, public.hq_shift_handovers to service_role;
do $$
declare t text;
begin
  foreach t in array array['hq_meetings', 'hq_meeting_messages', 'hq_shift_handovers'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function public.prevent_delete()', t || '_no_delete', t);
  end loop;
end $$;
revoke execute on function public.hq_rule_meeting(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.hq_rule_shift_handover(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.hq_run_due_automations() from public, anon, authenticated;
