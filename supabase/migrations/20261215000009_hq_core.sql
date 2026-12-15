-- =====================================================================
-- DK AI Headquarters — 0009 Phase 1 "Core AI Enterprise"
-- Business divisions, departments, AI employee registry, tool registry,
-- shared task system, approval centre, knowledge base, automation engine
-- (Tier-0 rule engine, no paid AI), AI cost settings, briefings,
-- integrations, feature flags.
--
-- Backward compatible: only new tables plus two NULLABLE columns
-- (business_units.division_id, expenses.division_id). No existing finance
-- logic is changed. Safe for the live database.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Feature flags
-- ---------------------------------------------------------------------
create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  label text not null,
  label_zh text,
  description_zh text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.feature_flags (key, enabled, label, label_zh, description_zh) values
  ('hq', true, 'DK AI Headquarters', 'AI 总部', '显示 AI 总部、品牌板块、AI 员工、任务、审批、自动化、知识库等模块。'),
  ('hq.scheduler', true, 'Automation scheduler', '自动化定时器', '服务器端定时执行已启用的规则自动化（不需要打开网站）。'),
  ('hq.ai_runtime', false, 'AI model runtime', 'AI 模型调用', '允许 AI 员工调用付费 AI 模型。需要先接入 AI 供应商并设置预算。'),
  ('hq.whatsapp', false, 'WhatsApp gateway', 'WhatsApp 通道', 'NOVA 通过 WhatsApp 与 Founder / 客户沟通。尚未接入。'),
  ('hq.virtual_office', false, 'Living virtual office', '虚拟办公室', 'Phase 2：2.5D 虚拟总部及员工动画。'),
  ('hq.meetings', false, 'AI meeting engine', 'AI 会议系统', 'Phase 3：自动会议、会议纪要及行动项。');

-- ---------------------------------------------------------------------
-- Business divisions (four revenue-generating brands)
-- ---------------------------------------------------------------------
create table public.business_divisions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  name_zh text,
  tagline text,
  tagline_zh text,
  revenue_streams text[] not null default '{}',
  guardrails_zh text,
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  monthly_target_myr numeric(16,2) not null default 0 check (monthly_target_myr >= 0),
  monthly_ai_budget_usd numeric(10,2) not null default 0 check (monthly_ai_budget_usd >= 0),
  color text not null default '#b8955a',
  sort_order int not null default 100,
  manager_agent_id uuid,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger business_divisions_updated_at before update on public.business_divisions
  for each row execute function public.set_updated_at();

insert into public.business_divisions (code, name, name_zh, tagline, tagline_zh, revenue_streams, guardrails_zh, color, sort_order) values
  ('dan_school', 'Dan School', 'Dan School 游戏与学堂', 'Games, interactive school, virtual world, online learning, digital content',
   '游戏、互动学堂、虚拟世界、线上学习及数字内容',
   array['Game Top-Up', 'Virtual Currency', 'Membership', 'Premium Courses', 'Paid Events', 'Character Skin', 'Game Equipment', 'Spiritual Pets', 'VIP Access', 'Digital Items'],
   'AI 不得擅自修改游戏经济、掉落率、玩家资产或正式发布游戏更新。', '#6d8bd8', 10),
  ('dan_meditate', 'Dan Meditate', 'Dan Meditate 打坐与共修', 'Online meditation, virtual healing space, courses and group practice',
   '线上打坐、冥想、虚拟疗愈空间、课程及共修体验',
   array['Meditation Membership', 'Premium Meditation Rooms', 'Guided Meditation', 'Online Courses', 'Group Meditation', 'Digital Meditation Items', 'Premium Audio Content', 'Special Events'],
   '不得将冥想服务宣传为可以治疗疾病，也不得根据客户的心理或健康状况作出诊断。', '#5fa38a', 20),
  ('dan_service', 'Dan Service', 'Dan Service 咨询与法会', 'Metaphysics consultation, feng shui, dharma assemblies, date selection',
   '玄学咨询、风水、法会、安神、选日子及其他服务',
   array['Consultation', 'Feng Shui Services', 'Dharma Assemblies', 'Spiritual Services', 'Naming Services', 'Date Selection', 'Home & Business Services', 'Special Service Packages'],
   'AI 必须根据已批准的知识库回复客户；不得虚构师傅建议、法会结果、神明指示或保证特定结果；需要专业判断时转交真人。', '#c9894b', 30),
  ('dan_merchandise', 'Dan Merchandise', 'Dan Merchandise 水晶与商品', 'Natural crystals, bracelets, accessories, religious items, brand merchandise',
   '天然水晶、手链、饰品、宗教用品及品牌商品',
   array['Crystal Products', 'Bracelets', 'Accessories', 'Spiritual Items', 'Collectibles', 'Limited Edition Products', 'Gift Sets', 'Merchandise Collections'],
   '所有采购、价格调整、退款及库存报废必须按照批准权限处理。', '#a57cc4', 40);

-- Link the existing revenue categories (business units) and expenses to a division.
-- Both columns are optional; existing records keep working unchanged.
alter table public.business_units add column division_id uuid references public.business_divisions(id);
alter table public.expenses add column division_id uuid references public.business_divisions(id);
create index expenses_division_idx on public.expenses (division_id);

update public.business_units set division_id = (select id from public.business_divisions where code = 'dan_service')
  where name in ('Feng Shui Consultation', 'Spiritual Consultation', 'Dharma Assembly', 'Online Booking') and division_id is null;
update public.business_units set division_id = (select id from public.business_divisions where code = 'dan_merchandise')
  where name = 'Crystal & Accessories' and division_id is null;
update public.business_units set division_id = (select id from public.business_divisions where code = 'dan_school')
  where name = 'Game & Digital Services' and division_id is null;

-- ---------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------
create table public.hq_departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  name_zh text,
  kind text not null default 'shared' check (kind in ('executive', 'division', 'shared', 'facilities')),
  description_zh text,
  head_agent_id uuid,
  sort_order int not null default 100
);
insert into public.hq_departments (code, name, name_zh, kind, description_zh, sort_order) values
  ('executive', 'Executive Management', '管理层', 'executive', '总助理、营运总监及商业分析，统筹整个 AI 企业。', 10),
  ('division_management', 'Business Division Managers', '品牌事业部', 'division', '四大品牌各自的 Business Manager。', 20),
  ('administration', 'Administration', '行政管理', 'shared', '行政、SOP、文件、会议及订阅管理。', 30),
  ('sales_growth', 'Sales & Growth', '销售增长', 'shared', '销售目标、跟进、会员留存及增长。', 40),
  ('creative_studio', 'Creative & Marketing Studio', '内容创作', 'shared', '品牌创意、文案、设计、视频及营销分析。', 50),
  ('customer_experience', 'Customer Experience', '客户服务', 'shared', '客户咨询、售后及客户关系。', 60),
  ('finance', 'Finance & Accounting', '财务会计', 'shared', '收入、支出、报销、发票及会计师对接（读取现有财务模块）。', 70),
  ('technology', 'Technology & Automation', '技术研发', 'shared', '系统监控、自动化及测试。', 80),
  ('supply_chain', 'Supply Chain', '供应链', 'shared', '供应商、采购、库存及物流。', 90),
  ('quality_risk', 'Quality, Risk & Compliance', '质量风控', 'shared', '独立检查错误信息、异常及越权。', 100),
  ('facilities', 'Facilities & Virtual Office', '办公室管理', 'facilities', '虚拟办公室 NPC：接待、茶水间、清洁、保安（不调用付费 AI）。', 110);

-- ---------------------------------------------------------------------
-- Tool registry: what an AI employee may call. Enforced server-side.
-- level 1 read & analyze · 2 prepare & organize · 3 approved routine execution · 4 founder approval
-- ---------------------------------------------------------------------
create table public.hq_tools (
  key text primary key,
  name text not null,
  name_zh text,
  level smallint not null check (level between 1 and 4),
  integration text,                       -- external service needed (null = internal)
  status text not null default 'available' check (status in ('available', 'not_connected', 'planned')),
  description_zh text
);
insert into public.hq_tools (key, name, name_zh, level, integration, status, description_zh) values
  ('finance.read', 'Read finance summary', '读取财务汇总', 1, null, 'available', '收入、支出、发票、报销的汇总数据（现有财务模块）。'),
  ('division.read', 'Read division performance', '读取品牌表现', 1, null, 'available', '四大品牌的收入、支出、利润、目标。'),
  ('tasks.read', 'Read tasks', '读取任务', 1, null, 'available', '查看任务及进度。'),
  ('customers.read', 'Read customer records', '读取客户资料', 1, null, 'available', '仅限客户联系资料完整性检查，不读取私人咨询内容。'),
  ('knowledge.read', 'Read knowledge base', '读取知识库', 1, null, 'available', '只读取已批准、有效的知识文件。'),
  ('system.read', 'Read automation health', '读取系统运行状态', 1, null, 'available', '自动化执行记录及错误。'),
  ('tasks.create', 'Create internal task', '创建内部任务', 2, null, 'available', '建立、更新内部任务（自动去重）。'),
  ('briefing.create', 'Prepare briefing', '准备经营简报', 2, null, 'available', '用真实数据生成每日 / 每周简报。'),
  ('notify.inbox', 'Notify in app', '站内通知', 2, null, 'available', '向 Founder / 财务发送站内通知。'),
  ('approval.request', 'Request founder approval', '提交审批', 2, null, 'available', '把需要 Founder 决定的事项提交审批中心。'),
  ('ai.text', 'AI text generation', 'AI 文字生成', 2, 'anthropic', 'not_connected', '文案、分析、摘要（付费，需接入并设预算）。'),
  ('ai.image', 'AI image generation', 'AI 图片生成', 2, 'image_api', 'not_connected', '尚未接入：只能提供设计说明及 Prompt。'),
  ('whatsapp.send', 'Send WhatsApp message', '发送 WhatsApp', 3, 'whatsapp', 'not_connected', '官方 WhatsApp Business Cloud API，尚未接入。'),
  ('email.send', 'Send email', '发送电邮', 3, 'email', 'not_connected', '电邮服务（可选）。'),
  ('game.read', 'Read game data', '读取游戏数据', 1, 'dan_school_site', 'not_connected', 'Dan School 游戏网站 API，尚未接入。'),
  ('booking.read', 'Read bookings', '读取预约', 1, 'dan_service_booking', 'not_connected', '预约系统，尚未接入。'),
  ('inventory.read', 'Read inventory', '读取库存', 1, 'dan_merch_store', 'not_connected', '网店 / 库存系统，尚未接入。'),
  ('social.read', 'Read social media stats', '读取社交媒体数据', 1, 'social', 'not_connected', '社交平台数据，尚未接入。'),
  ('payment.execute', 'Execute payment / refund', '付款 / 退款', 4, null, 'planned', '永远需要 Founder 批准，AI 不会自行执行。');

-- ---------------------------------------------------------------------
-- AI employees (logical roles sharing one runtime — NOT 33 running models)
-- ---------------------------------------------------------------------
create table public.ai_agents (
  id uuid primary key default gen_random_uuid(),
  employee_code text not null unique,
  name text not null,
  avatar text not null default '🙂',
  avatar_color text not null default '#b8955a',
  job_title text not null,
  job_title_zh text,
  department_id uuid not null references public.hq_departments(id),
  reports_to uuid references public.ai_agents(id),
  division_ids uuid[] not null default '{}',
  job_description text,
  personality text,
  work_shift text not null default 'morning' check (work_shift in ('morning', 'evening', 'night', 'all_day')),
  skills text[] not null default '{}',
  tools text[] not null default '{}',
  permission_level smallint not null default 1 check (permission_level between 1 and 3), -- level 4 always needs the Founder
  kpis text[] not null default '{}',
  escalation_rules text,
  guardrails text,
  activation text not null default 'registered' check (activation in ('active', 'registered', 'paused', 'archived')),
  is_npc boolean not null default false,  -- decorative virtual-office role: never calls a paid model
  monthly_ai_budget_usd numeric(10,2) not null default 0 check (monthly_ai_budget_usd >= 0),
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ai_agents_updated_at before update on public.ai_agents
  for each row execute function public.set_updated_at();
alter table public.business_divisions add constraint business_divisions_manager_fk foreign key (manager_agent_id) references public.ai_agents(id);
alter table public.hq_departments add constraint hq_departments_head_fk foreign key (head_agent_id) references public.ai_agents(id);

create table public.ai_agent_memory (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.ai_agents(id),
  kind text not null check (kind in ('short_term', 'long_term')),
  content text not null check (length(content) <= 4000),
  source text,
  expires_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index ai_agent_memory_agent_idx on public.ai_agent_memory (agent_id, created_at desc);

-- Seed the 33 roles. Only roles with working Tier-0 tools start as 'active'; the rest are registered.
do $$
declare
  d_exec uuid := (select id from public.hq_departments where code = 'executive');
  d_div uuid := (select id from public.hq_departments where code = 'division_management');
  d_admin uuid := (select id from public.hq_departments where code = 'administration');
  d_sales uuid := (select id from public.hq_departments where code = 'sales_growth');
  d_cre uuid := (select id from public.hq_departments where code = 'creative_studio');
  d_cx uuid := (select id from public.hq_departments where code = 'customer_experience');
  d_fin uuid := (select id from public.hq_departments where code = 'finance');
  d_tech uuid := (select id from public.hq_departments where code = 'technology');
  d_sup uuid := (select id from public.hq_departments where code = 'supply_chain');
  d_risk uuid := (select id from public.hq_departments where code = 'quality_risk');
  d_fac uuid := (select id from public.hq_departments where code = 'facilities');
  v_school uuid := (select id from public.business_divisions where code = 'dan_school');
  v_med uuid := (select id from public.business_divisions where code = 'dan_meditate');
  v_srv uuid := (select id from public.business_divisions where code = 'dan_service');
  v_mer uuid := (select id from public.business_divisions where code = 'dan_merchandise');
  v_all uuid[];
  base_read text[] := array['finance.read', 'division.read', 'tasks.read', 'knowledge.read'];
  base_work text[] := array['finance.read', 'division.read', 'tasks.read', 'knowledge.read', 'tasks.create', 'approval.request', 'ai.text'];
begin
  v_all := array[v_school, v_med, v_srv, v_mer];
  insert into public.ai_agents (employee_code, name, avatar, avatar_color, job_title, job_title_zh, department_id, division_ids, job_description, personality, work_shift, skills, tools, permission_level, kpis, escalation_rules, activation, is_npc, sort_order) values
  ('AI-001', 'NOVA', '👩‍💼', '#b8955a', 'Chief of Staff / Executive Assistant', '首席私人助理 / 总助理', d_exec, v_all,
   '管理所有 AI 员工的任务；分配工作给不同部门；追踪任务完成；整理每日公司运营情况；识别最重要的问题；汇总需要 Founder 批准的事项；管理 Founder 的待办；防止重复工作；（接入后）通过 WhatsApp 汇报。',
   '冷静、条理清晰、先给结论再给细节。', 'all_day', array['任务调度', '跨部门协调', '经营简报'], base_work || array['briefing.create', 'notify.inbox', 'system.read', 'whatsapp.send'], 2,
   array['每日简报准时率', '待批准事项汇总完整度', '任务逾期率'], 'P0 风险立即通知 Founder；不能确认的事项交还 Founder 决定。', 'active', false, 1),
  ('AI-002', 'ATLAS', '🧭', '#5b7fa6', 'Chief Operating Officer', '营运总监 COO', d_exec, v_all,
   '四大业务板块的运营监督；跨部门项目管理；检查流程中断；监控任务积压；识别运营瓶颈；检查是否按 SOP 执行；每日汇总运营风险。',
   '务实、重视流程。', 'morning', array['流程优化', '项目管理', '风险汇总'], base_work, 2,
   array['逾期任务数量', '停滞任务数量'], '任务逾期超过 7 天或多项停滞时升级给 NOVA。', 'active', false, 2),
  ('AI-003', 'ORION', '📊', '#4f8f9f', 'Business Intelligence & Strategy Analyst', '商业分析及策略', d_exec, v_all,
   '集团经营数据分析；收入及销售趋势；品牌表现；成本与利润分析；寻找增长机会。必须区分事实、推测、预测及未经验证的假设。',
   '严谨，只用真实数据。', 'morning', array['数据分析', '趋势', '利润分析'], base_work || array['briefing.create'], 2,
   array['周报准时率'], '数据不完整时标明「数据不足」，不推测。', 'active', false, 3),
  ('AI-004', 'KAI', '🎮', '#6d8bd8', 'Dan School Business Manager', 'Dan School 品牌经理', d_div, array[v_school],
   '负责 Dan School 的收入、玩家体验、活动运营及业务增长；业务异常时自动建立调查任务。',
   '热情、懂玩家。', 'morning', array['游戏运营', '活动策划'], base_work || array['game.read'], 2,
   array['月度目标达成率'], '不得修改游戏经济、掉落率、玩家资产或发布更新；涉及这些时提交 Founder。', 'active', false, 4),
  ('AI-005', 'LUNA', '🧘', '#5fa38a', 'Dan Meditate Business Manager', 'Dan Meditate 品牌经理', d_div, array[v_med],
   '负责 Dan Meditate 的课程、会员、活动及用户体验；业务异常时自动建立调查任务。',
   '温和、细心。', 'morning', array['会员运营', '课程规划'], base_work, 2,
   array['月度目标达成率'], '不得宣传治疗疾病或作健康诊断。', 'active', false, 5),
  ('AI-006', 'SAGE', '🪷', '#c9894b', 'Dan Service Business Manager', 'Dan Service 品牌经理', d_div, array[v_srv],
   '负责服务预约、法会管理、服务执行及客户跟进；业务异常时自动建立调查任务。',
   '稳重、守规矩。', 'morning', array['法会管理', '预约管理'], base_work || array['booking.read'], 2,
   array['月度目标达成率'], '只根据已批准知识库回答；需要师傅判断的事项转交真人。', 'active', false, 6),
  ('AI-007', 'AMBER', '💎', '#a57cc4', 'Dan Merchandise Business Manager', 'Dan Merchandise 品牌经理', d_div, array[v_mer],
   '负责商品销售、库存、供应商、订单及产品运营；业务异常时自动建立调查任务。',
   '精打细算。', 'morning', array['商品运营', '库存管理'], base_work || array['inventory.read'], 2,
   array['月度目标达成率', '毛利率'], '采购、调价、退款、报废都需要批准。', 'active', false, 7),
  ('AI-008', 'OLIVIA', '🗂️', '#8a7a68', 'Administration Manager', '行政经理', d_admin, v_all,
   '公司行政管理；SOP；文件管理；合同及公司文件到期提醒；会议安排；订阅管理；行政事项检查。',
   '有条理、注重细节。', 'morning', array['行政', 'SOP', '文件'], base_work, 2,
   array['公司资料完整度'], '涉及法律文件时交 Founder。', 'active', false, 8),
  ('AI-009', 'MIA', '📎', '#9a8c7a', 'Administrative Executive', '行政专员', d_admin, v_all,
   '整理文件；检查资料完整；更新公司记录；跟进待处理行政事项；管理公司日历；追踪供应商文件。',
   '勤快。', 'morning', array['文件整理'], base_read, 1, array['资料完整度'], '找不到资料时建立澄清任务。', 'registered', false, 9),
  ('AI-010', 'ALEX', '📈', '#c7663f', 'Sales Director', '销售总监', d_sales, v_all,
   '四大业务的整体销售目标；销售策略；销售管道；转化率；促销；销售业绩监督。',
   '目标导向，但不施压客户。', 'morning', array['销售策略', '目标管理'], base_work, 2,
   array['集团目标达成率'], '禁止频繁骚扰客户、制造恐惧、虚假承诺或未经同意发送营销信息。', 'active', false, 10),
  ('AI-011', 'CHLOE', '📞', '#d27c5a', 'Sales Executive', '销售专员', d_sales, v_all,
   '跟进潜在客户；跟进未确认报价；提醒客户付款；生成跟进信息草稿；更新 CRM 销售状态。',
   '亲切、不过度推销。', 'morning', array['客户跟进'], base_read, 1, array['跟进及时率'], '客户要求停止联系时立即停止。', 'registered', false, 11),
  ('AI-012', 'LEO', '🔁', '#d8935f', 'Growth & Retention Specialist', '增长及留存专员', d_sales, v_all,
   '会员留存；客户回购；客户生命周期；推荐计划；交叉销售；弃单挽回；留存活动。',
   '有创意。', 'morning', array['留存', '推荐'], base_read, 1, array['回购率'], '营销信息须获客户同意。', 'registered', false, 12),
  ('AI-013', 'ARIA', '🎨', '#c26a8f', 'Creative Director', '创意总监', d_cre, v_all,
   '负责四大品牌的整体创意方向、品牌定位、视觉规范及内容质量；主持内容会议；内容发布前须 Founder 批准。',
   '有品味、重视品牌一致性。', 'morning', array['品牌', '创意方向'], base_work, 2,
   array['内容批准率'], '不得发布未经批准的营销内容或虚假宣传。', 'active', false, 13),
  ('AI-014', 'IRIS', '✍️', '#d07fa3', 'Content Creator', '内容创作', d_cre, v_all,
   '社交媒体内容、IG / FB / 小红书文案、TikTok 脚本、WhatsApp 广播草稿、活动文案、产品介绍、游戏公告、会员推广。',
   '文字温暖自然。', 'morning', array['文案'], base_read || array['ai.text'], 1, array['内容完成率'], '内容先交 ARIA 审核。', 'registered', false, 14),
  ('AI-015', 'PIXEL', '🖌️', '#b884c9', 'Graphic Designer', '平面设计', d_cre, v_all,
   '海报设计 Brief、社交媒体视觉、活动横幅、产品视觉、图片生成 Prompt、品牌视觉一致性。未接入图片 API 时只提供设计说明，不假装已生成图片。',
   '视觉敏锐。', 'morning', array['设计 Brief'], base_read || array['ai.image'], 1, array['设计完成率'], '先交 ARIA 审核。', 'registered', false, 15),
  ('AI-016', 'REEL', '🎬', '#9d6fc0', 'Video Content Producer', '视频制作', d_cre, v_all,
   '短视频策划、脚本、分镜、Reels / TikTok、标题、字幕草稿、视频日历、视频表现分析。',
   '节奏感强。', 'morning', array['视频脚本'], base_read, 1, array['脚本完成率'], '先交 ARIA 审核。', 'registered', false, 16),
  ('AI-017', 'ECHO', '📣', '#7f6fc0', 'Social Media & Marketing Analyst', '社媒及营销分析', d_cre, v_all,
   '监控已连接平台数据；互动率、内容转化、广告支出、发布时间建议、活动表现、竞品研究。只用真实可访问的数据。',
   '数据导向。', 'morning', array['社媒分析'], base_read || array['social.read'], 1, array['报告准确度'], '没有数据时显示「未接入」。', 'registered', false, 17),
  ('AI-018', 'BELLA', '💬', '#4fa3a5', 'Customer Service Manager', '客服经理', d_cx, v_all,
   '客户服务质量、投诉处理、服务流程、沟通规范；检查客户资料是否完整以便跟进。',
   '耐心、有同理心。', 'all_day', array['客服管理', '投诉处理'], base_work || array['customers.read'], 2,
   array['客户资料完整度', '投诉处理时效'], '客户要求真人、投诉或特殊判断时转交真人。', 'active', false, 18),
  ('AI-019', 'EMMA', '🙋', '#5ab3b5', 'Customer Service Executive', '客服专员', d_cx, v_all,
   'WhatsApp 客户咨询、常见问题、服务介绍、订单 / 预约 / 付款 / 物流查询、法会报名资料检查（需接入 WhatsApp）。',
   '亲切、简洁。', 'all_day', array['客户咨询'], base_read || array['whatsapp.send'], 1, array['回复时效'], '不冒充真人师傅。', 'registered', false, 19),
  ('AI-020', 'HAZEL', '🤝', '#6ab0a0', 'Customer Relationship Specialist', '客户关系专员', d_cx, v_all,
   '客户满意度、售后、老客户维护、会员关怀、客户反馈、投诉跟进。',
   '温暖。', 'morning', array['客户关系'], base_read, 1, array['满意度'], '投诉升级给 BELLA。', 'registered', false, 20),
  ('AI-021', 'FELIX', '💼', '#3f8f6b', 'Chief Financial Officer / AI Finance Manager', '财务经理 CFO', d_fin, v_all,
   '收入与支出、现金流、损益摘要、预算监控、各品牌财务表现、异常支出、未付款发票、资金风险提醒。读取现有财务模块，不重复建立财务系统。',
   '谨慎、精确。', 'morning', array['财务分析', '应收应付'], base_work || array['notify.inbox'], 2,
   array['逾期应收跟进率'], '不得擅自付款、修改已结算账目、提交税务申报或批准自己的财务操作。', 'active', false, 21),
  ('AI-022', 'IVY', '🧾', '#4f9f78', 'Accounts Executive', '会计专员', d_fin, v_all,
   '收据检查、支出分类、报销追踪、发票核对、付款核对、创办人垫付、缺失凭证、月度 Excel 导出。',
   '细致。', 'morning', array['凭证检查'], base_work, 2, array['缺失凭证数量'], '不得修改已入账记录。', 'active', false, 22),
  ('AI-023', 'OSCAR', '📦', '#5f9f88', 'Accountant Liaison Officer', '会计师联络', d_fin, v_all,
   '整理每月会计资料；检查缺失凭证；准备会计师资料包；跟进会计师备注；追踪结算进度。',
   '可靠。', 'morning', array['会计资料包'], base_read, 1, array['资料包准时率'], '不得提交税务申报。', 'registered', false, 23),
  ('AI-024', 'ZERO', '🛰️', '#55606e', 'Chief Technology Officer', '技术总监 CTO', d_tech, v_all,
   '网站监控、系统健康、API 集成、数据库监控、安全监控、系统性能、技术问题管理。',
   '冷静、逻辑强。', 'all_day', array['系统监控'], base_read || array['system.read'], 1, array['系统可用率'], '不得未经批准修改生产代码或部署。', 'registered', false, 24),
  ('AI-025', 'BYTE', '⚙️', '#66707e', 'Automation Engineer', '自动化工程师', d_tech, v_all,
   '创建自动化流程；检查自动化是否成功执行；识别失败任务；管理重试；优化 AI 用量；检查第三方集成。',
   '一丝不苟。', 'all_day', array['自动化', '故障排查'], base_work || array['system.read'], 2,
   array['自动化成功率'], '连续失败的自动化升级给 Founder。', 'active', false, 25),
  ('AI-026', 'GLITCH', '🐞', '#7a8494', 'QA & Game Testing Specialist', '测试专员', d_tech, v_all,
   '游戏功能测试、网站功能测试、Bug 检测、回归测试、用户反馈整理、任务结果验证。',
   '较真。', 'evening', array['测试'], base_read, 1, array['Bug 发现数'], '不得删除数据或部署。', 'registered', false, 26),
  ('AI-027', 'HUGO', '🚚', '#8d7b5a', 'Supply Chain & Procurement Manager', '供应链及采购经理', d_sup, array[v_mer],
   '供应商管理、采购计划、库存成本、采购需求、商品供应、库存风险。',
   '稳健。', 'morning', array['采购'], base_read || array['inventory.read'], 1, array['缺货次数'], '采购须 Founder 批准。', 'registered', false, 27),
  ('AI-028', 'RUBY', '📮', '#9d8a62', 'Inventory & Fulfilment Executive', '库存及发货专员', d_sup, array[v_mer],
   '库存监控、订单履行、包装、物流追踪、库存变动、配送异常、库存预警。',
   '手脚麻利。', 'evening', array['发货'], base_read || array['inventory.read'], 1, array['准时发货率'], '报废须批准。', 'registered', false, 28),
  ('AI-029', 'VERA', '🛡️', '#b24c4c', 'Quality & Risk Officer', '质量及风控', d_risk, v_all,
   '独立检查：错误信息、财务异常、不准确报价、越权、重复付款或重复订单、自动化错误、遗漏投诉、虚假宣传、敏感数据访问。不受销售 KPI 影响，可暂停高风险自动化并直接上报 Founder。',
   '独立、直言。', 'all_day', array['风险检查', '重复检测'], base_work || array['notify.inbox', 'system.read'], 2,
   array['异常发现数', '误报率'], '高风险问题直接通知 NOVA 及 Founder，不能被其他部门隐藏。', 'active', false, 29),
  ('AI-030', 'MOCHI', '🎀', '#d9a0a0', 'Receptionist', '前台接待', d_fac, '{}',
   '在前台接待访客、显示欢迎信息、引导前往各部门（虚拟办公室 NPC）。', '活泼。', 'morning', '{}', '{}', 1, '{}', null, 'registered', true, 30),
  ('AI-031', 'COCO', '☕', '#b08060', 'Pantry & Cafe Attendant', '茶水间及咖啡厅', d_fac, '{}',
   '在茶水间 / 咖啡厅工作、准备虚拟咖啡（虚拟办公室 NPC）。', '友善。', 'morning', '{}', '{}', 1, '{}', null, 'registered', true, 31),
  ('AI-032', 'BUBBLE', '🧽', '#80a8c0', 'Cleaner', '清洁', d_fac, '{}',
   '定时清理办公桌、地板、会议室及茶水间（虚拟办公室 NPC）。', '勤劳。', 'all_day', '{}', '{}', 1, '{}', null, 'registered', true, 32),
  ('AI-033', 'GUARDIAN', '💂', '#606a80', 'Security Officer', '保安', d_fac, '{}',
   '在前台、入口及办公区巡逻；显示真实系统安全模块提供的警报状态（虚拟办公室 NPC）。', '可靠。', 'all_day', '{}', '{}', 1, '{}', null, 'registered', true, 33);

  -- Reporting lines
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-001')
    where employee_code in ('AI-002', 'AI-003', 'AI-008', 'AI-010', 'AI-013', 'AI-018', 'AI-021', 'AI-024', 'AI-027', 'AI-029', 'AI-030');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-002')
    where employee_code in ('AI-004', 'AI-005', 'AI-006', 'AI-007');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-008') where employee_code in ('AI-009', 'AI-031', 'AI-032', 'AI-033');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-010') where employee_code in ('AI-011', 'AI-012');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-013') where employee_code in ('AI-014', 'AI-015', 'AI-016', 'AI-017');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-018') where employee_code in ('AI-019', 'AI-020');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-021') where employee_code in ('AI-022', 'AI-023');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-024') where employee_code in ('AI-025', 'AI-026');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-027') where employee_code = 'AI-028';

  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-004') where code = 'dan_school';
  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-005') where code = 'dan_meditate';
  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-006') where code = 'dan_service';
  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-007') where code = 'dan_merchandise';

  update public.hq_departments d set head_agent_id = a.id from public.ai_agents a where
    (d.code, a.employee_code) in (('executive', 'AI-001'), ('division_management', 'AI-002'), ('administration', 'AI-008'), ('sales_growth', 'AI-010'),
      ('creative_studio', 'AI-013'), ('customer_experience', 'AI-018'), ('finance', 'AI-021'), ('technology', 'AI-024'),
      ('supply_chain', 'AI-027'), ('quality_risk', 'AI-029'), ('facilities', 'AI-008'));
end $$;

-- Server-side permission check: an agent may use a tool only if it is assigned, available,
-- within the agent's permission level, and the agent is active.
create or replace function public.hq_agent_can(p_agent uuid, p_tool text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ai_agents a join public.hq_tools t on t.key = p_tool
    where a.id = p_agent and a.activation = 'active' and not a.is_npc
      and p_tool = any(a.tools) and t.status = 'available' and t.level <= a.permission_level
  )
$$;

-- ---------------------------------------------------------------------
-- Shared task system
-- ---------------------------------------------------------------------
create table public.hq_tasks (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  title text not null check (length(title) between 1 and 300),
  objective text,
  division_id uuid references public.business_divisions(id),
  department_id uuid references public.hq_departments(id),
  assignee_agent_id uuid references public.ai_agents(id),
  assignee_user_id uuid references public.profiles(id),
  parent_task_id uuid references public.hq_tasks(id),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'new' check (status in ('new', 'assigned', 'in_progress', 'waiting_data', 'under_review', 'waiting_approval', 'completed', 'blocked', 'failed', 'cancelled')),
  due_date date,
  source text not null default 'manual' check (source in ('manual', 'nova', 'automation', 'meeting', 'whatsapp', 'agent')),
  automation_id uuid,
  dedupe_key text,
  last_seen_at timestamptz,
  occurrences int not null default 1,
  link text,
  execution_plan text,
  deliverables text,
  result text,
  verification text,
  requires_approval boolean not null default false,
  estimated_cost_usd numeric(10,4) not null default 0,
  actual_cost_usd numeric(10,4) not null default 0,
  auto_closed boolean not null default false,
  reopen_count int not null default 0,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_by_agent_id uuid references public.ai_agents(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);
create unique index hq_tasks_open_dedupe on public.hq_tasks (dedupe_key)
  where dedupe_key is not null and status not in ('completed', 'cancelled', 'failed');
create index hq_tasks_status_idx on public.hq_tasks (status, due_date);
create index hq_tasks_agent_idx on public.hq_tasks (assignee_agent_id, status);
create index hq_tasks_division_idx on public.hq_tasks (division_id);
create index hq_tasks_automation_idx on public.hq_tasks (automation_id, status);

create table public.hq_task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.hq_tasks(id),
  kind text not null check (kind in ('created', 'status', 'assigned', 'comment', 'approval', 'automation', 'system')),
  from_status text,
  to_status text,
  body text,
  actor_user_id uuid references public.profiles(id) default auth.uid(),
  actor_agent_id uuid references public.ai_agents(id),
  created_at timestamptz not null default now()
);
create index hq_task_events_task_idx on public.hq_task_events (task_id, created_at);
create index hq_task_events_time_idx on public.hq_task_events (created_at desc);

-- ---------------------------------------------------------------------
-- Approval centre (Level-4 decisions always need the Founder)
-- ---------------------------------------------------------------------
create table public.hq_approval_requests (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  title text not null,
  details text,
  category text not null default 'other' check (category in ('payment', 'refund', 'purchase', 'price_change', 'discount', 'marketing', 'game_rule',
    'customer_asset', 'data_delete', 'permission', 'tax', 'deployment', 'sensitive_data', 'ai_budget', 'other')),
  task_id uuid references public.hq_tasks(id),
  division_id uuid references public.business_divisions(id),
  amount_myr numeric(16,2),
  requested_by_agent_id uuid references public.ai_agents(id),
  requested_by_user_id uuid references public.profiles(id) default auth.uid(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hq_approvals_status_idx on public.hq_approval_requests (status, created_at desc);
create trigger hq_approvals_updated_at before update on public.hq_approval_requests
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Task triggers: ref no, status bookkeeping, event log, approval guard
-- ---------------------------------------------------------------------
create or replace function public.hq_tasks_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.ref_no is null then new.ref_no := public.next_ref('TSK', public.my_today()); end if;
    if new.status = 'new' and (new.assignee_agent_id is not null or new.assignee_user_id is not null) then new.status := 'assigned'; end if;
    if new.last_seen_at is null then new.last_seen_at := now(); end if;
  else
    new.updated_at := now();
    if new.status is distinct from old.status then
      if old.status in ('completed', 'cancelled', 'failed') and new.status not in ('completed', 'cancelled', 'failed') then
        new.reopen_count := old.reopen_count + 1;
        new.completed_at := null;
        new.auto_closed := false;
      end if;
      if new.status = 'in_progress' and new.started_at is null then new.started_at := now(); end if;
      if new.status in ('completed', 'cancelled', 'failed') then new.completed_at := now(); end if;
      -- A task that needs Founder approval can't be completed or worked on without an approved request.
      if new.requires_approval and new.status in ('completed', 'in_progress')
         and not exists (select 1 from public.hq_approval_requests r where r.task_id = new.id and r.status = 'approved') then
        raise exception '这个任务需要 Founder 批准后才能继续 / This task needs Founder approval first';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger hq_tasks_before before insert or update on public.hq_tasks
  for each row execute function public.hq_tasks_before();

create or replace function public.hq_tasks_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_agent uuid := nullif(current_setting('hq.actor_agent', true), '')::uuid;
begin
  if tg_op = 'INSERT' then
    insert into public.hq_task_events (task_id, kind, to_status, body, actor_user_id, actor_agent_id)
    values (new.id, 'created', new.status, new.title, auth.uid(), coalesce(v_agent, new.created_by_agent_id));
  else
    if new.status is distinct from old.status then
      insert into public.hq_task_events (task_id, kind, from_status, to_status, body, actor_user_id, actor_agent_id)
      values (new.id, 'status', old.status, new.status, case when new.auto_closed and not old.auto_closed then new.result end, auth.uid(), v_agent);
    end if;
    if new.assignee_agent_id is distinct from old.assignee_agent_id or new.assignee_user_id is distinct from old.assignee_user_id then
      insert into public.hq_task_events (task_id, kind, body, actor_user_id, actor_agent_id)
      values (new.id, 'assigned', coalesce((select name || ' · ' || job_title from public.ai_agents where id = new.assignee_agent_id),
                                           (select full_name from public.profiles where id = new.assignee_user_id), '—'), auth.uid(), v_agent);
    end if;
  end if;
  return null;
end $$;
create trigger hq_tasks_after after insert or update on public.hq_tasks
  for each row execute function public.hq_tasks_after();

create or replace function public.hq_approvals_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.ref_no is null then new.ref_no := public.next_ref('APR', public.my_today()); end if;
    new.status := 'pending'; new.decided_by := null; new.decided_at := null;
  elsif new.status is distinct from old.status then
    if old.status <> 'pending' then raise exception 'This request was already decided'; end if;
    if new.status in ('approved', 'rejected') and not public.has_role('owner') then
      raise exception '只有 Founder 可以批准或拒绝 / Only the Founder can decide approvals';
    end if;
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  return new;
end $$;
create trigger hq_approvals_before before insert or update on public.hq_approval_requests
  for each row execute function public.hq_approvals_before();

create or replace function public.hq_approvals_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.task_id is null then return null; end if;
  if tg_op = 'INSERT' then
    update public.hq_tasks set status = 'waiting_approval', requires_approval = true where id = new.task_id and status not in ('completed', 'cancelled', 'failed');
    insert into public.hq_task_events (task_id, kind, body, actor_user_id, actor_agent_id)
    values (new.task_id, 'approval', '已提交审批 ' || new.ref_no || '：' || new.title, auth.uid(), new.requested_by_agent_id);
  elsif new.status is distinct from old.status then
    insert into public.hq_task_events (task_id, kind, body, actor_user_id)
    values (new.task_id, 'approval', new.ref_no || ' ' || case new.status when 'approved' then '已批准' when 'rejected' then '已拒绝' else '已取消' end
            || coalesce('：' || new.decision_note, ''), auth.uid());
    if new.status = 'approved' then
      update public.hq_tasks set status = 'in_progress' where id = new.task_id and status = 'waiting_approval';
    elsif new.status = 'rejected' then
      -- Rejected: the task stops. Nothing external may continue (Test 13).
      update public.hq_tasks set status = 'blocked' where id = new.task_id and status not in ('completed', 'cancelled', 'failed');
    end if;
  end if;
  return null;
end $$;
create trigger hq_approvals_after after insert or update on public.hq_approval_requests
  for each row execute function public.hq_approvals_after();

-- ---------------------------------------------------------------------
-- Knowledge base (Corporate Brain) with versions & approval
-- ---------------------------------------------------------------------
create table public.hq_knowledge_docs (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('company', 'divisions', 'products_services', 'price_list', 'cs_sop', 'sales_sop', 'finance_sop',
    'marketing_guidelines', 'brand_guidelines', 'game_rules', 'membership_rules', 'booking_rules', 'refund_policy', 'suppliers',
    'calendar', 'meeting_decisions', 'faq', 'founder_preferences')),
  title text not null check (length(title) between 1 and 300),
  body text not null default '',
  division_id uuid references public.business_divisions(id),
  source text,
  version int not null default 1,
  status text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  access_level text not null default 'management' check (access_level in ('all_staff', 'management', 'finance', 'owner')),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  valid_until date,
  created_by uuid references public.profiles(id) default auth.uid(),
  updated_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hq_knowledge_category_idx on public.hq_knowledge_docs (category, status);

create table public.hq_knowledge_versions (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.hq_knowledge_docs(id),
  version int not null,
  title text not null,
  body text not null,
  status text not null,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now()
);

create or replace function public.hq_knowledge_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.updated_by := auth.uid();
    if (new.title, new.body, new.category, new.access_level, new.division_id) is distinct from (old.title, old.body, old.category, old.access_level, old.division_id) then
      insert into public.hq_knowledge_versions (doc_id, version, title, body, status, changed_by)
      values (old.id, old.version, old.title, old.body, old.status, auth.uid());
      new.version := old.version + 1;
      -- Changed content must be approved again before AI may use it.
      if new.status = 'approved' and old.status = 'approved' then new.status := 'draft'; end if;
      new.approved_by := null; new.approved_at := null;
    end if;
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    if not public.has_role('owner') then raise exception '只有 Founder 可以批准知识库内容 / Only the Founder can approve knowledge'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  return new;
end $$;
create trigger hq_knowledge_before before insert or update on public.hq_knowledge_docs
  for each row execute function public.hq_knowledge_before();

-- ---------------------------------------------------------------------
-- AI cost management (no AI calls are made until an owner connects a provider)
-- ---------------------------------------------------------------------
create table public.hq_ai_settings (
  id smallint primary key default 1 check (id = 1),
  ai_enabled boolean not null default false,          -- global AI kill switch (off = no paid model calls)
  provider text not null default 'anthropic',
  daily_budget_usd numeric(10,2) not null default 0.50 check (daily_budget_usd >= 0),
  monthly_budget_usd numeric(10,2) not null default 5 check (monthly_budget_usd >= 0),
  emergency_reserve_usd numeric(10,2) not null default 1 check (emergency_reserve_usd >= 0),
  tier1_model text not null default 'claude-haiku-5-5',
  tier2_model text not null default 'claude-sonnet-5-5',
  tier3_model text not null default 'claude-opus-5-5',
  max_tokens_per_task int not null default 4000 check (max_tokens_per_task between 256 and 64000),
  max_agent_turns int not null default 4 check (max_agent_turns between 1 and 20),
  briefing_time time not null default '08:30',
  quiet_hours_start time not null default '22:00',
  quiet_hours_end time not null default '08:00',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.hq_ai_settings (id) values (1);

create table public.hq_ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references public.ai_agents(id),
  division_id uuid references public.business_divisions(id),
  task_id uuid references public.hq_tasks(id),
  automation_id uuid,
  model text not null,
  tier smallint not null check (tier between 1 and 3),
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cost_usd numeric(12,6) not null default 0,
  status text not null default 'success' check (status in ('success', 'failed', 'blocked_budget', 'blocked_kill_switch')),
  created_at timestamptz not null default now()
);
create index hq_ai_usage_time_idx on public.hq_ai_usage_logs (created_at desc);

-- ---------------------------------------------------------------------
-- Integrations (status only; nothing is faked as connected)
-- ---------------------------------------------------------------------
create table public.hq_integrations (
  key text primary key,
  name text not null,
  name_zh text,
  category text not null,
  status text not null default 'not_connected' check (status in ('connected', 'not_connected', 'error')),
  auth_status text,
  last_sync_at timestamptz,
  sync_frequency text,
  data_scope text,
  permission_scope text,
  last_error text,
  retry_status text,
  sort_order int not null default 100,
  updated_at timestamptz not null default now()
);
insert into public.hq_integrations (key, name, name_zh, category, data_scope, sort_order) values
  ('finance_core', 'DK AI Office Finance', '现有财务模块', 'internal', '收入、支出、报销、发票、银行（内部）', 1),
  ('dan_school_site', 'Dan School Website / Game', 'Dan School 网站 / 游戏', 'business', '玩家、充值、活动', 10),
  ('dan_meditate_site', 'Dan Meditate Website', 'Dan Meditate 网站', 'business', '会员、课程、活动', 11),
  ('dan_service_booking', 'Dan Service Booking', 'Dan Service 预约系统', 'business', '预约、法会报名', 12),
  ('dan_merch_store', 'Dan Merchandise Store', 'Dan Merchandise 网店', 'business', '订单、库存、物流', 13),
  ('stripe', 'Stripe', 'Stripe 支付', 'payment', '付款、退款', 20),
  ('whatsapp', 'WhatsApp Business Cloud API', 'WhatsApp 官方 API', 'messaging', 'Founder 助理、客户服务', 30),
  ('email', 'Email (Resend)', '电邮', 'messaging', '通知电邮', 31),
  ('calendar', 'Calendar', '日历', 'productivity', '会议、预约', 40),
  ('accounting', 'Accounting System', '会计系统', 'finance', '会计入账', 41),
  ('social', 'Social Media Platforms', '社交媒体平台', 'marketing', '互动、广告数据', 50),
  ('shipping', 'Shipping Provider', '物流', 'operations', '物流追踪', 51),
  ('anthropic', 'AI Text Model (Anthropic Claude)', 'AI 文字模型', 'ai', 'AI 员工分析、文案', 60),
  ('image_api', 'AI Image Generation', 'AI 图片生成', 'ai', '海报、视觉', 61),
  ('video_api', 'AI Video Generation', 'AI 视频生成', 'ai', '短视频', 62);
update public.hq_integrations set status = 'connected', auth_status = '内部模块', sync_frequency = '实时' where key = 'finance_core';

-- ---------------------------------------------------------------------
-- Automation engine (Tier 0: SQL rules, no paid AI)
-- ---------------------------------------------------------------------
create table public.hq_automations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  name_zh text,
  description_zh text,
  category text not null check (category in ('executive', 'revenue_sales', 'customer_service', 'marketing', 'finance', 'administration',
    'dan_school', 'dan_meditate', 'dan_service', 'dan_merchandise', 'system_security')),
  division_id uuid references public.business_divisions(id),
  agent_id uuid references public.ai_agents(id),
  trigger_type text not null default 'schedule' check (trigger_type in ('schedule', 'event', 'manual')),
  trigger_event text,
  frequency text not null default 'daily' check (frequency in ('hourly', 'daily', 'weekly', 'monthly', 'event', 'manual')),
  run_at time not null default '09:00',
  conditions_zh text,
  actions_zh text,
  required_level smallint not null default 2 check (required_level between 1 and 4),
  approval_rule_zh text,
  ai_tier smallint not null default 0 check (ai_tier between 0 and 3),
  max_ai_cost_usd numeric(10,4) not null default 0,
  retry_max int not null default 3 check (retry_max between 0 and 10),
  handler text,                         -- SQL function name; null = template not built yet
  requires text[] not null default '{}', -- integrations / modules still missing
  status text not null default 'not_enabled' check (status in ('enabled', 'paused', 'not_enabled')),
  last_run_at timestamptz,
  next_run_at timestamptz,
  last_status text,
  last_message text,
  last_error text,
  consecutive_failures int not null default 0,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger hq_automations_updated_at before update on public.hq_automations
  for each row execute function public.set_updated_at();

create table public.hq_automation_runs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.hq_automations(id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('success', 'failed', 'skipped', 'dry_run')),
  trigger text not null default 'manual' check (trigger in ('schedule', 'manual', 'test')),
  findings int not null default 0,
  tasks_created int not null default 0,
  tasks_updated int not null default 0,
  tasks_closed int not null default 0,
  message text,
  error text,
  details jsonb,
  triggered_by uuid references public.profiles(id) default auth.uid()
);
create index hq_automation_runs_idx on public.hq_automation_runs (automation_id, started_at desc);
create index hq_automation_runs_time_idx on public.hq_automation_runs (started_at desc);
alter table public.hq_tasks add constraint hq_tasks_automation_fk foreign key (automation_id) references public.hq_automations(id);
alter table public.hq_ai_usage_logs add constraint hq_ai_usage_automation_fk foreign key (automation_id) references public.hq_automations(id);

-- An automation can only be enabled if it is actually built and nothing it needs is missing.
create or replace function public.hq_automations_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'enabled' and (new.handler is null or cardinality(new.requires) > 0) then
    raise exception '这个自动化尚未完成或缺少接入（%），不能启用', coalesce(array_to_string(new.requires, ', '), '未开发');
  end if;
  if new.status = 'enabled' and (tg_op = 'INSERT' or old.status <> 'enabled') and new.next_run_at is null then
    new.next_run_at := now();
  end if;
  return new;
end $$;
create trigger hq_automations_guard before insert or update on public.hq_automations
  for each row execute function public.hq_automations_guard();

create table public.hq_briefings (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('daily', 'closing', 'weekly', 'monthly')),
  for_date date not null,
  title text not null,
  content jsonb not null,
  agent_id uuid references public.ai_agents(id),
  whatsapp_status text not null default 'not_connected' check (whatsapp_status in ('not_connected', 'pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  unique (kind, for_date)
);

-- One finding produced by a rule. The engine turns findings into de-duplicated tasks.
create type public.hq_finding as (
  dedupe_key text,
  title text,
  objective text,
  division_id uuid,
  priority text,
  link text,
  due_date date
);

-- Next run time in Malaysia time.
create or replace function public.hq_next_run(p_frequency text, p_run_at time, p_from timestamptz default now()) returns timestamptz
language plpgsql stable set search_path = public as $$
declare
  v_local timestamp := p_from at time zone 'Asia/Kuala_Lumpur';
  v_next timestamp;
begin
  case p_frequency
    when 'hourly' then return date_trunc('hour', p_from) + interval '1 hour';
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

-- Revenue / expenses per division for a period (cash-basis revenue, approved expenses —
-- the same definitions the existing P&L uses). Runs with the caller's RLS.
create or replace function public.division_performance(p_from date, p_to date) returns table (
  division_id uuid, code text, name text, name_zh text, status text, color text, monthly_target_myr numeric,
  revenue numeric, revenue_count bigint, customers bigint, expenses numeric, profit numeric
) language sql stable set search_path = public as $$
  with rev as (
    select bu.division_id, sum(i.amount_myr - i.gateway_fee - i.commission) as revenue, count(*) as cnt,
           count(distinct coalesce(i.customer_id::text, nullif(lower(trim(i.customer_name)), ''))) as customers
    from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where not i.is_void and i.income_date between p_from and p_to and bu.division_id is not null
    group by bu.division_id
  ), exp as (
    select e.division_id, sum(e.amount_myr) as expenses
    from public.expenses e
    where e.status = 'approved' and e.transaction_date between p_from and p_to and e.division_id is not null
    group by e.division_id
  )
  select d.id, d.code, d.name, d.name_zh, d.status, d.color, d.monthly_target_myr,
         coalesce(r.revenue, 0), coalesce(r.cnt, 0), coalesce(r.customers, 0), coalesce(x.expenses, 0),
         coalesce(r.revenue, 0) - coalesce(x.expenses, 0)
  from public.business_divisions d left join rev r on r.division_id = d.id left join exp x on x.division_id = d.id
  where d.status <> 'archived'
  order by d.sort_order
$$;

-- ---------------------------------------------------------------------
-- Rule handlers. Each returns findings; all read real data only.
-- Signature: (p_automation uuid, p_dry boolean) returns setof hq_finding
-- ---------------------------------------------------------------------

-- KAI / LUNA / SAGE / AMBER: division revenue pace & sudden drops
create or replace function public.hq_rule_division_health(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  d record;
  v_today date := public.my_today();
  v_month_start date := date_trunc('month', public.my_today())::date;
  v_days int := extract(day from (date_trunc('month', public.my_today()) + interval '1 month - 1 day'))::int;
  v_elapsed int := extract(day from public.my_today())::int;
  v_mtd numeric; v_last7 numeric; v_prev28 numeric; v_units int;
  f public.hq_finding;
begin
  select bd.* into d from public.business_divisions bd join public.hq_automations a on a.division_id = bd.id where a.id = p_automation;
  if d.id is null or d.status <> 'active' then return; end if;
  select count(*) into v_units from public.business_units where division_id = d.id and is_active;
  if v_units = 0 then
    f := ('setup_units:' || d.code, d.name || '：尚未设定收入归属',
          '没有任何「收入类别」(business unit) 属于 ' || d.name || '，所以系统算不出这个品牌的收入。请到 AI 总部 → 品牌板块 → ' || d.name || ' 设定收入类别。',
          d.id, 'normal', '/hq/divisions/' || d.id, null)::public.hq_finding;
    return next f;
    return;
  end if;
  select coalesce(sum(i.amount_myr), 0) into v_mtd from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where bu.division_id = d.id and not i.is_void and i.income_date between v_month_start and v_today;
  select coalesce(sum(i.amount_myr), 0) into v_last7 from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where bu.division_id = d.id and not i.is_void and i.income_date between v_today - 6 and v_today;
  select coalesce(sum(i.amount_myr), 0) into v_prev28 from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where bu.division_id = d.id and not i.is_void and i.income_date between v_today - 34 and v_today - 7;

  if d.monthly_target_myr > 0 and v_elapsed >= 5 and v_mtd < d.monthly_target_myr * v_elapsed / v_days * 0.8 then
    f := ('pace:' || d.code || ':' || to_char(v_month_start, 'YYYY-MM'),
          d.name || '：本月销售进度落后',
          format('事实：本月至今收入 RM %s，目标 RM %s，按天数应达到约 RM %s（第 %s/%s 天）。请调查原因并提出改善方案。',
                 to_char(v_mtd, 'FM999,999,990.00'), to_char(d.monthly_target_myr, 'FM999,999,990.00'),
                 to_char(d.monthly_target_myr * v_elapsed / v_days, 'FM999,999,990.00'), v_elapsed, v_days),
          d.id, 'high', '/hq/divisions/' || d.id, v_today + 3)::public.hq_finding;
    return next f;
  end if;
  if v_prev28 > 0 and v_last7 < (v_prev28 / 4) * 0.5 then
    f := ('drop7:' || d.code, d.name || '：近 7 天收入明显下降',
          format('事实：近 7 天收入 RM %s，之前 4 周平均每周 RM %s（下降超过 50%%）。请调查原因（活动、付款渠道、记录是否漏入等）。',
                 to_char(v_last7, 'FM999,999,990.00'), to_char(v_prev28 / 4, 'FM999,999,990.00')),
          d.id, 'high', '/revenue', v_today + 2)::public.hq_finding;
    return next f;
  end if;
end $$;

-- ALEX: group sales targets
create or replace function public.hq_rule_sales_targets(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_missing text;
  f public.hq_finding;
begin
  select string_agg(name, '、' order by sort_order) into v_missing from public.business_divisions where status = 'active' and monthly_target_myr = 0;
  if v_missing is not null then
    f := ('targets_missing', '设定品牌月度销售目标', '以下品牌还没有月度销售目标，系统无法追踪进度：' || v_missing || '。请 Founder 在品牌板块设定目标。',
          null, 'normal', '/hq/divisions', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- FELIX: overdue receivables and payables due soon
create or replace function public.hq_rule_receivables(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_today date := public.my_today();
  f public.hq_finding;
begin
  for r in
    select s.id, s.ref_no, s.customer_name, s.due_date, s.balance_due, s.currency, bu.division_id
    from public.v_sales_invoices s left join public.business_units bu on bu.id = s.business_unit_id
    where s.effective_status in ('overdue') and s.balance_due > 0
    order by s.due_date limit 50
  loop
    f := ('inv_overdue:' || r.id, '跟进逾期发票 ' || r.ref_no || '（' || r.customer_name || '）',
          format('事实：发票 %s 已于 %s 到期，尚欠 %s %s，逾期 %s 天。请跟进收款（发送提醒需真人或已接入的通道）。',
                 r.ref_no, r.due_date, r.currency, to_char(r.balance_due, 'FM999,999,990.00'), v_today - r.due_date),
          r.division_id, case when v_today - r.due_date > 30 then 'high' else 'normal' end, '/sales-invoices/' || r.id, null)::public.hq_finding;
    return next f;
  end loop;
  for r in
    select si.id, si.ref_no, si.supplier_name, si.due_date, si.outstanding_amount as balance_due, si.currency
    from public.v_supplier_invoices si
    where si.payment_status in ('unpaid', 'partially_paid') and si.due_date is not null and si.due_date <= v_today + 3
    order by si.due_date limit 50
  loop
    f := ('sup_due:' || r.id, '供应商发票即将到期 ' || coalesce(r.ref_no, '') || '（' || r.supplier_name || '）',
          format('事实：供应商发票 %s 到期日 %s，未付 %s %s。付款需 Founder / 财务处理，AI 不会自行付款。',
                 coalesce(r.ref_no, ''), r.due_date, r.currency, to_char(r.balance_due, 'FM999,999,990.00')),
          null, case when r.due_date < v_today then 'high' else 'normal' end, '/supplier-invoices/' || r.id, r.due_date)::public.hq_finding;
    return next f;
  end loop;
end $$;

-- IVY: approved expenses still missing a receipt, approvals waiting too long
create or replace function public.hq_rule_missing_receipts(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_n int; v_amt numeric; v_pending int;
  f public.hq_finding;
begin
  select count(*), coalesce(sum(amount_myr), 0) into v_n, v_amt from public.expenses
    where receipt_missing and status = 'approved' and transaction_date < public.my_today() - 7;
  if v_n > 0 then
    f := ('missing_receipts', format('补齐 %s 笔支出的收据', v_n),
          format('事实：%s 笔已批准支出（合计 RM %s）超过 7 天仍没有收据。会计师月结需要凭证。', v_n, to_char(v_amt, 'FM999,999,990.00')),
          null, 'normal', '/expenses?receipt=missing', null)::public.hq_finding;
    return next f;
  end if;
  select count(*) into v_pending from public.expenses where status = 'pending_approval' and claim_id is null and updated_at < now() - interval '3 days';
  select v_pending + count(*) into v_pending from public.claims where status = 'pending_approval' and updated_at < now() - interval '3 days';
  if v_pending > 0 then
    f := ('stale_approvals', format('%s 项支出 / 报销等待批准超过 3 天', v_pending),
          '请 Founder / 财务尽快审批，避免员工报销延迟。', null, 'high', '/tasks', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- ATLAS: task backlog and stalled work
create or replace function public.hq_rule_task_backlog(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_overdue int; v_list text; v_stalled int;
  f public.hq_finding;
begin
  select count(*), string_agg(ref_no || ' ' || left(title, 60), E'\n' order by due_date) into v_overdue, v_list
  from (select ref_no, title, due_date from public.hq_tasks
        where due_date < public.my_today() and status not in ('completed', 'cancelled', 'failed') and coalesce(dedupe_key, '') not like 'task_backlog:%'
        order by due_date limit 20) t;
  if v_overdue > 0 then
    f := ('overdue_tasks', format('%s 项任务已逾期', v_overdue), E'以下任务已过期限，请负责人更新进度或调整期限：\n' || v_list,
          null, case when v_overdue >= 5 then 'high' else 'normal' end, '/hq/tasks?due=overdue', null)::public.hq_finding;
    return next f;
  end if;
  select count(*) into v_stalled from public.hq_tasks where status in ('in_progress', 'waiting_data', 'blocked') and updated_at < now() - interval '3 days';
  if v_stalled > 0 then
    f := ('stalled_tasks', format('%s 项任务超过 3 天没有进展', v_stalled), '请检查卡住的原因（等待资料、被拒绝审批、负责人未处理）。',
          null, 'normal', '/hq/tasks?status=in_progress', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- VERA: possible duplicates (expenses & income), management accounts without 2FA
create or replace function public.hq_rule_duplicates(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  r record;
  f public.hq_finding;
begin
  for r in
    select a.id as a_id, b.id as b_id, a.ref_no as a_ref, b.ref_no as b_ref, a.vendor_name, a.amount_myr, a.transaction_date, a.division_id
    from public.expenses a join public.expenses b
      on b.id > a.id and lower(trim(b.vendor_name)) = lower(trim(a.vendor_name)) and b.amount_myr = a.amount_myr and b.transaction_date = a.transaction_date
    where a.status not in ('void', 'rejected') and b.status not in ('void', 'rejected') and a.transaction_date > public.my_today() - 120
      and a.corrects_expense_id is distinct from b.id and b.corrects_expense_id is distinct from a.id
    limit 30
  loop
    f := ('dup_exp:' || r.a_id || ':' || r.b_id, '可能重复的支出 ' || r.a_ref || ' / ' || r.b_ref,
          format('事实：两笔支出商家（%s）、日期（%s）、金额（RM %s）完全相同。请确认是否重复记录；如果是，请作废其中一笔。',
                 r.vendor_name, r.transaction_date, to_char(r.amount_myr, 'FM999,999,990.00')),
          r.division_id, 'high', '/expenses/' || r.b_id, null)::public.hq_finding;
    return next f;
  end loop;
  for r in
    select a.id as a_id, b.id as b_id, a.ref_no as a_ref, b.ref_no as b_ref, a.customer_name, a.amount_myr, a.income_date
    from public.income_records a join public.income_records b
      on b.id > a.id and b.amount_myr = a.amount_myr and b.income_date = a.income_date
     and lower(coalesce(b.customer_name, '')) = lower(coalesce(a.customer_name, '')) and coalesce(a.customer_name, '') <> ''
    where not a.is_void and not b.is_void and a.income_date > public.my_today() - 120
      and (a.payment_reference is null or a.payment_reference is not distinct from b.payment_reference)
    limit 30
  loop
    f := ('dup_inc:' || r.a_id || ':' || r.b_id, '可能重复的收入 ' || r.a_ref || ' / ' || r.b_ref,
          format('事实：两笔收入客户（%s）、日期（%s）、金额（RM %s）相同。请确认是否重复计算收入。',
                 r.customer_name, r.income_date, to_char(r.amount_myr, 'FM999,999,990.00')),
          null, 'high', '/revenue', null)::public.hq_finding;
    return next f;
  end loop;
  for r in
    select p.id, p.full_name, p.email, p.role from public.profiles p
    where p.is_active and p.role in ('owner', 'finance_admin')
      and not exists (select 1 from auth.mfa_factors m where m.user_id = p.id and m.status = 'verified')
  loop
    f := ('no_mfa:' || r.id, '管理帐号未开启两步验证：' || coalesce(nullif(r.full_name, ''), r.email),
          '这个帐号可以查看全部财务资料，建议在 设置 → 安全 开启两步验证（2FA）。', null, 'normal', '/settings', null)::public.hq_finding;
    return next f;
  end loop;
end $$;

-- OLIVIA: company profile completeness (needed for invoices / e-Invoice / accountant)
create or replace function public.hq_rule_company_profile(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  c public.company_settings;
  v_missing text[] := '{}';
  f public.hq_finding;
begin
  select * into c from public.company_settings where id = 1;
  if c.registration_number is null or c.registration_number = '' then v_missing := array_append(v_missing, 'SSM 注册号'); end if;
  if c.tin is null or c.tin = '' then v_missing := array_append(v_missing, 'TIN 税号'); end if;
  if c.address_line1 is null or c.address_line1 = '' then v_missing := array_append(v_missing, '公司地址'); end if;
  if c.phone is null or c.phone = '' then v_missing := array_append(v_missing, '公司电话'); end if;
  if c.email is null or c.email = '' then v_missing := array_append(v_missing, '公司电邮'); end if;
  if c.bank_account_number is null or c.bank_account_number = '' then v_missing := array_append(v_missing, '收款银行帐号'); end if;
  if cardinality(v_missing) > 0 then
    f := ('company_profile', '补齐公司资料', '以下公司资料尚未填写（发票、e-Invoice 及会计师需要）：' || array_to_string(v_missing, '、') || '。请到 设置 → 公司资料 填写。',
          null, 'normal', '/settings', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- BELLA: customers with unpaid invoices but no way to contact them
create or replace function public.hq_rule_customer_contact(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_n int; v_list text;
  f public.hq_finding;
begin
  select count(*), string_agg(ref_no || ' ' || customer_name, '、') into v_n, v_list from (
    select s.ref_no, s.customer_name from public.v_sales_invoices s left join public.customers c on c.id = s.customer_id
    where s.effective_status in ('issued', 'unpaid', 'partially_paid', 'overdue') and s.balance_due > 0
      and coalesce(nullif(s.customer_email, ''), nullif(s.customer_phone, ''), nullif(c.email, ''), nullif(c.phone, '')) is null
    limit 20) t;
  if v_n > 0 then
    f := ('customer_contact', format('%s 张未付发票缺少客户联系方式', v_n), '这些发票的客户没有电话或电邮，无法跟进付款：' || v_list || '。请补充客户资料。',
          null, 'normal', '/customers', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- BYTE: automation health (failures, scheduler not running)
create or replace function public.hq_rule_automation_health(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  r record;
  f public.hq_finding;
begin
  for r in select id, code, name_zh, consecutive_failures, last_error from public.hq_automations
           where status = 'enabled' and consecutive_failures > 0 and id <> p_automation
  loop
    f := ('auto_fail:' || r.code, '自动化执行失败：' || r.name_zh,
          format('已连续失败 %s 次。最近错误：%s', r.consecutive_failures, coalesce(r.last_error, '—')), null,
          case when r.consecutive_failures >= 3 then 'urgent' else 'high' end, '/hq/automations/' || r.id, null)::public.hq_finding;
    return next f;
  end loop;
  -- Scheduler health: an enabled automation that is overdue by more than 2 hours means the server timer is not running.
  if exists (select 1 from public.hq_automations where status = 'enabled' and next_run_at < now() - interval '2 hours') then
    f := ('scheduler_stalled', '自动化定时器可能没有运行', '有已启用的自动化超过 2 小时没有按时执行。请检查 Supabase 的 pg_cron（Database → Cron）或功能开关「自动化定时器」。',
          null, 'urgent', '/hq/automations', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- NOVA: daily briefing (stored + in-app notification; WhatsApp not connected)
create or replace function public.hq_build_briefing(p_date date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_y date := p_date - 1;
  v_ms date := date_trunc('month', p_date)::date;
  v jsonb;
begin
  -- server (cron) or Owner / Finance only: this summarises company-wide finance data
  if auth.uid() is not null and not public.is_finance() then raise exception 'You do not have permission to do this'; end if;
  select jsonb_build_object(
    'date', p_date,
    'yesterday_revenue', (select coalesce(sum(amount_myr), 0) from public.income_records where not is_void and income_date = v_y),
    'mtd_revenue', (select coalesce(sum(amount_myr), 0) from public.income_records where not is_void and income_date between v_ms and p_date),
    'mtd_expenses', (select coalesce(sum(amount_myr), 0) from public.expenses where status = 'approved' and transaction_date between v_ms and p_date),
    'unassigned_revenue_mtd', (select coalesce(sum(i.amount_myr), 0) from public.income_records i left join public.business_units bu on bu.id = i.business_unit_id
                               where not i.is_void and i.income_date between v_ms and p_date and bu.division_id is null),
    'divisions', (select coalesce(jsonb_agg(jsonb_build_object('name', d.name, 'yesterday', coalesce(y.amt, 0), 'mtd', coalesce(m.amt, 0), 'target', d.monthly_target_myr) order by d.sort_order), '[]')
                  from public.business_divisions d
                  left join lateral (select sum(i.amount_myr) amt from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
                                     where bu.division_id = d.id and not i.is_void and i.income_date = v_y) y on true
                  left join lateral (select sum(i.amount_myr) amt from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
                                     where bu.division_id = d.id and not i.is_void and i.income_date between v_ms and p_date) m on true
                  where d.status = 'active'),
    'action_required', jsonb_build_object(
      'hq_approvals', (select count(*) from public.hq_approval_requests where status = 'pending'),
      'expenses_pending', (select count(*) from public.expenses where status = 'pending_approval' and claim_id is null),
      'claims_pending', (select count(*) from public.claims where status = 'pending_approval'),
      'overdue_invoices', (select count(*) from public.v_sales_invoices where effective_status = 'overdue' and balance_due > 0),
      'overdue_amount', (select coalesce(sum(balance_due * exchange_rate), 0) from public.v_sales_invoices where effective_status = 'overdue' and balance_due > 0),
      'supplier_due_7d', (select count(*) from public.supplier_invoices where payment_status in ('unpaid', 'partially_paid') and due_date <= p_date + 7),
      'urgent_tasks', (select count(*) from public.hq_tasks where priority in ('urgent', 'high') and status not in ('completed', 'cancelled', 'failed'))
    ),
    'team', jsonb_build_object(
      'completed_yesterday', (select count(*) from public.hq_tasks where status = 'completed' and not auto_closed
                              and (completed_at at time zone 'Asia/Kuala_Lumpur')::date = v_y),
      'auto_resolved_yesterday', (select count(*) from public.hq_tasks where auto_closed and (completed_at at time zone 'Asia/Kuala_Lumpur')::date = v_y),
      'open', (select count(*) from public.hq_tasks where status not in ('completed', 'cancelled', 'failed')),
      'overdue', (select count(*) from public.hq_tasks where due_date < p_date and status not in ('completed', 'cancelled', 'failed')),
      'automation_runs_yesterday', (select count(*) from public.hq_automation_runs where status = 'success' and (started_at at time zone 'Asia/Kuala_Lumpur')::date = v_y),
      'automation_failures_yesterday', (select count(*) from public.hq_automation_runs where status = 'failed' and (started_at at time zone 'Asia/Kuala_Lumpur')::date = v_y)
    )
  ) into v;
  return v;
end $$;

create or replace function public.hq_rule_daily_briefing(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_date date := public.my_today();
  v_content jsonb := public.hq_build_briefing(public.my_today());
  v_agent uuid := (select agent_id from public.hq_automations where id = p_automation);
  v_id uuid;
begin
  if p_dry then return; end if;
  insert into public.hq_briefings (kind, for_date, title, content, agent_id)
  values ('daily', v_date, 'DK Healing Daily Briefing ' || to_char(v_date, 'DD Mon YYYY'), v_content, v_agent)
  on conflict (kind, for_date) do update set content = excluded.content, created_at = now()
  returning id into v_id;
  perform public.notify_users(array(select id from public.profiles where role = 'owner' and is_active), 'hq.briefing',
    'NOVA：今日经营简报', format('昨日收入 RM %s · 本月累计 RM %s', to_char((v_content->>'yesterday_revenue')::numeric, 'FM999,999,990.00'),
    to_char((v_content->>'mtd_revenue')::numeric, 'FM999,999,990.00')), '/hq', 'hq_briefing', v_id);
  return;
end $$;

-- ORION: weekly division performance snapshot (facts only)
create or replace function public.hq_rule_weekly_review(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_end date := date_trunc('week', public.my_today())::date - 1;    -- last Sunday
  v_start date := date_trunc('week', public.my_today())::date - 7;  -- last Monday
  v_content jsonb;
begin
  if p_dry then return; end if;
  select jsonb_build_object('from', v_start, 'to', v_end,
    'this_week', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.division_performance(v_start, v_end) p),
    'prior_week', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.division_performance(v_start - 7, v_end - 7) p),
    'note', '以上为真实记录的事实数据；没有记录的品牌显示 0，不代表实际没有销售（可能尚未接入或未入账）。')
  into v_content;
  insert into public.hq_briefings (kind, for_date, title, content, agent_id)
  values ('weekly', v_end, 'Weekly Business Review ' || to_char(v_start, 'DD Mon') || ' – ' || to_char(v_end, 'DD Mon YYYY'), v_content,
          (select agent_id from public.hq_automations where id = p_automation))
  on conflict (kind, for_date) do update set content = excluded.content, created_at = now();
  return;
end $$;

-- ---------------------------------------------------------------------
-- The engine: run one automation (or dry-run it), turning findings into
-- de-duplicated tasks, auto-closing resolved ones, with retry/backoff.
-- ---------------------------------------------------------------------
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

-- Called by the server scheduler (pg_cron) every 15 minutes. Runs only what is due.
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
  -- housekeeping: expire short-term agent memory
  delete from public.ai_agent_memory where kind = 'short_term' and expires_at < now();
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Automation catalogue: built Tier-0 rules (enabled) + library templates (not enabled)
-- ---------------------------------------------------------------------
insert into public.hq_automations (code, name, name_zh, description_zh, category, division_id, agent_id, frequency, run_at, conditions_zh, actions_zh, required_level, handler, status, sort_order)
select v.code, v.name, v.name_zh, v.description_zh, v.category, (select id from public.business_divisions where code = v.division), (select id from public.ai_agents where employee_code = v.agent),
       v.frequency, v.run_at::time, v.conditions_zh, v.actions_zh, 2, v.handler, 'enabled', v.sort_order
from (values
  ('nova_daily_briefing', 'Founder daily briefing', 'Founder 每日经营简报', '每天早上用真实数据整理昨日收入、本月累计、各品牌表现、需要处理的事项及 AI 团队工作。', 'executive', null, 'AI-001', 'daily', '08:30', '每天 08:30（马来西亚时间）', '保存简报 + 站内通知 Founder（WhatsApp 未接入）', 'hq_rule_daily_briefing', 1),
  ('atlas_task_backlog', 'Task backlog check', '任务积压检查', '检查逾期及停滞的任务。', 'executive', null, 'AI-002', 'daily', '09:00', '有任务过期或 3 天没有进展', '建立 / 更新跟进任务', 'hq_rule_task_backlog', 2),
  ('orion_weekly_review', 'Weekly business review', '每周经营回顾', '每周一整理上周各品牌收入、支出、利润（仅事实数据）。', 'executive', null, 'AI-003', 'weekly', '08:00', '每周一 08:00', '保存周报', 'hq_rule_weekly_review', 3),
  ('kai_division_health', 'Dan School performance check', 'Dan School 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_school', 'dan_school', 'AI-004', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 10),
  ('luna_division_health', 'Dan Meditate performance check', 'Dan Meditate 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_meditate', 'dan_meditate', 'AI-005', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 11),
  ('sage_division_health', 'Dan Service performance check', 'Dan Service 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_service', 'dan_service', 'AI-006', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 12),
  ('amber_division_health', 'Dan Merchandise performance check', 'Dan Merchandise 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_merchandise', 'dan_merchandise', 'AI-007', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 13),
  ('alex_sales_targets', 'Revenue target tracking', '销售目标追踪', '检查各品牌是否已设定月度销售目标。', 'revenue_sales', null, 'AI-010', 'weekly', '09:30', '有品牌未设定目标', '提醒 Founder 设定', 'hq_rule_sales_targets', 20),
  ('felix_receivables', 'Outstanding invoice reminder', '应收 / 应付提醒', '逾期销售发票及 3 天内到期的供应商发票。', 'finance', null, 'AI-021', 'daily', '09:30', '发票逾期或供应商发票即将到期', '每张发票一项跟进任务（AI 不会自行付款或发信息）', 'hq_rule_receivables', 30),
  ('ivy_missing_receipts', 'Missing receipt detection', '缺失收据检查', '已批准但超过 7 天仍没有收据的支出；等待批准超过 3 天的支出 / 报销。', 'finance', null, 'AI-022', 'daily', '10:00', '缺收据或审批延迟', '建立跟进任务', 'hq_rule_missing_receipts', 31),
  ('olivia_company_profile', 'Company records check', '公司资料完整检查', '检查发票及会计需要的公司资料是否齐全。', 'administration', null, 'AI-008', 'weekly', '10:00', '公司资料有缺漏', '建立补齐任务', 'hq_rule_company_profile', 40),
  ('bella_customer_contact', 'Customer data missing', '客户资料缺失提醒', '未付发票的客户没有电话或电邮时提醒补充。', 'customer_service', null, 'AI-018', 'daily', '10:30', '未付发票客户缺联系方式', '建立补充资料任务', 'hq_rule_customer_contact', 50),
  ('vera_duplicates', 'Duplicate & risk check', '重复记录及风险检查', '可能重复的支出 / 收入；管理帐号未开启两步验证。', 'system_security', null, 'AI-029', 'daily', '11:00', '发现可能重复或安全风险', '建立风险任务，通知 Founder', 'hq_rule_duplicates', 60),
  ('byte_automation_health', 'Automation error escalation', '自动化健康检查', '检查自动化失败及定时器是否正常运行。', 'system_security', null, 'AI-025', 'hourly', '00:00', '自动化失败或定时器停止', '建立紧急任务', 'hq_rule_automation_health', 61)
) as v(code, name, name_zh, description_zh, category, division, agent, frequency, run_at, conditions_zh, actions_zh, handler, sort_order);
update public.hq_automations set next_run_at = public.hq_next_run(frequency, run_at, now()) where status = 'enabled';

-- Library templates (from the spec). Not built yet or waiting for an integration → shown as 未启用, never "running".
insert into public.hq_automations (code, name, name_zh, category, division_id, agent_id, frequency, ai_tier, requires, status, sort_order)
select 'tpl_' || lpad(row_number() over ()::text, 3, '0'), v.name_zh, v.name_zh, v.category, (select id from public.business_divisions where code = v.division),
       (select id from public.ai_agents where employee_code = v.agent), v.frequency, v.ai_tier, v.requires, 'not_enabled', 500 + (row_number() over ())::int
from (values
  -- Revenue & sales
  ('每日销售统计', 'revenue_sales', null, 'AI-003', 'daily', 0, array['已包含在每日简报']),
  ('销售下降分析（AI 原因分析）', 'revenue_sales', null, 'AI-003', 'event', 2, array['AI 文字模型']),
  ('未确认报价跟进', 'revenue_sales', null, 'AI-011', 'daily', 0, array['报价模块']),
  ('Abandoned Checkout Recovery', 'revenue_sales', null, 'AI-012', 'event', 1, array['网店接入', 'WhatsApp']),
  ('会员续费提醒', 'revenue_sales', 'dan_meditate', 'AI-012', 'daily', 0, array['会员系统接入', 'WhatsApp']),
  ('销售机会识别', 'revenue_sales', null, 'AI-010', 'weekly', 2, array['AI 文字模型', 'CRM']),
  ('法会报名表现分析', 'revenue_sales', 'dan_service', 'AI-006', 'weekly', 0, array['预约系统接入']),
  ('Cross-Selling Recommendation', 'revenue_sales', null, 'AI-012', 'weekly', 2, array['AI 文字模型', '订单数据']),
  -- Customer service
  ('自动识别客户咨询意图', 'customer_service', null, 'AI-019', 'event', 1, array['WhatsApp', 'AI 文字模型']),
  ('自动匹配正确品牌', 'customer_service', null, 'AI-019', 'event', 1, array['WhatsApp']),
  ('自动回答已批准 FAQ', 'customer_service', null, 'AI-019', 'event', 1, array['WhatsApp', '知识库内容']),
  ('客户长时间未获回复提醒', 'customer_service', null, 'AI-018', 'hourly', 0, array['客户收件箱']),
  ('投诉识别及升级处理', 'customer_service', null, 'AI-018', 'event', 1, array['客户收件箱', 'AI 文字模型']),
  ('服务完成后满意度调查', 'customer_service', 'dan_service', 'AI-020', 'event', 0, array['WhatsApp', '预约系统接入']),
  -- Marketing
  ('Weekly Content Calendar', 'marketing', null, 'AI-013', 'weekly', 2, array['内容模块', 'AI 文字模型']),
  ('法会宣传计划', 'marketing', 'dan_service', 'AI-013', 'event', 2, array['内容模块', 'AI 文字模型']),
  ('新产品 / 游戏更新宣传', 'marketing', null, 'AI-014', 'event', 2, array['内容模块', 'AI 文字模型']),
  ('节日营销内容', 'marketing', null, 'AI-014', 'monthly', 2, array['内容模块', 'AI 文字模型']),
  ('Social Media Performance Report', 'marketing', null, 'AI-017', 'weekly', 0, array['社交媒体接入']),
  ('Campaign ROI Analysis', 'marketing', null, 'AI-017', 'monthly', 2, array['社交媒体接入', '广告数据']),
  ('发布前品牌质量审核', 'marketing', null, 'AI-029', 'event', 2, array['内容模块', 'AI 文字模型']),
  -- Finance
  ('Receipt OCR（AI 读收据）', 'finance', null, 'AI-022', 'event', 1, array['AI 文字模型']),
  ('Invoice Payment Matching', 'finance', null, 'AI-022', 'daily', 0, array['银行对账数据']),
  ('Founder Advance Tracking', 'finance', null, 'AI-022', 'weekly', 0, array['开发中']),
  ('Monthly Accountant Package 提醒', 'finance', null, 'AI-023', 'monthly', 0, array['开发中']),
  ('Cash Flow Alert', 'finance', null, 'AI-021', 'daily', 0, array['开发中']),
  ('Budget Variance Detection', 'finance', null, 'AI-021', 'monthly', 0, array['预算模块']),
  ('Subscription Cost Review', 'finance', null, 'AI-008', 'monthly', 0, array['订阅清单']),
  -- Administration
  ('公司文件 / 合同到期提醒', 'administration', null, 'AI-008', 'daily', 0, array['文件管理模块']),
  ('软件订阅续费提醒', 'administration', null, 'AI-008', 'daily', 0, array['订阅清单']),
  ('会议安排', 'administration', null, 'AI-001', 'event', 1, array['AI 会议系统（Phase 3）']),
  ('SOP Review', 'administration', null, 'AI-008', 'monthly', 2, array['AI 文字模型']),
  ('Shift Handover 交接', 'administration', null, 'AI-001', 'daily', 0, array['Phase 3']),
  -- Dan School
  ('玩家活跃度监控', 'dan_school', 'dan_school', 'AI-004', 'daily', 0, array['Dan School 游戏接入']),
  ('游戏充值异常提醒', 'dan_school', 'dan_school', 'AI-004', 'hourly', 0, array['Dan School 游戏接入']),
  ('玩家流失趋势分析', 'dan_school', 'dan_school', 'AI-004', 'weekly', 0, array['Dan School 游戏接入']),
  ('游戏活动策划', 'dan_school', 'dan_school', 'AI-004', 'monthly', 2, array['AI 文字模型']),
  ('Bug Report Classification', 'dan_school', 'dan_school', 'AI-026', 'event', 1, array['Bug 回报渠道', 'AI 文字模型']),
  ('Game Economy Monitoring', 'dan_school', 'dan_school', 'AI-004', 'daily', 0, array['Dan School 游戏接入']),
  ('游戏更新公告草稿', 'dan_school', 'dan_school', 'AI-014', 'event', 2, array['AI 文字模型']),
  ('新手玩家体验分析', 'dan_school', 'dan_school', 'AI-004', 'weekly', 0, array['Dan School 游戏接入']),
  ('Payment Gateway 状态监控', 'dan_school', 'dan_school', 'AI-024', 'hourly', 0, array['Stripe 接入']),
  -- Dan Meditate
  ('每日活动提醒', 'dan_meditate', 'dan_meditate', 'AI-005', 'daily', 0, array['Dan Meditate 网站接入', 'WhatsApp']),
  ('共修活动安排', 'dan_meditate', 'dan_meditate', 'AI-005', 'weekly', 0, array['Dan Meditate 网站接入']),
  ('会员活跃度检查', 'dan_meditate', 'dan_meditate', 'AI-005', 'daily', 0, array['Dan Meditate 网站接入']),
  ('课程完成率分析', 'dan_meditate', 'dan_meditate', 'AI-005', 'weekly', 0, array['Dan Meditate 网站接入']),
  ('Meditation Content Planning', 'dan_meditate', 'dan_meditate', 'AI-005', 'weekly', 2, array['AI 文字模型']),
  -- Dan Service
  ('预约确认提醒', 'dan_service', 'dan_service', 'AI-006', 'daily', 0, array['预约系统接入', 'WhatsApp']),
  ('订金跟进', 'dan_service', 'dan_service', 'AI-006', 'daily', 0, array['预约系统接入']),
  ('法会报名资料检查', 'dan_service', 'dan_service', 'AI-009', 'daily', 0, array['预约系统接入']),
  ('报名名单汇总', 'dan_service', 'dan_service', 'AI-006', 'daily', 0, array['预约系统接入']),
  ('客户付款核对', 'dan_service', 'dan_service', 'AI-021', 'daily', 0, array['预约系统接入']),
  ('师傅行程冲突提醒', 'dan_service', 'dan_service', 'AI-006', 'hourly', 0, array['日历接入']),
  ('每场法会收支汇总', 'dan_service', 'dan_service', 'AI-021', 'event', 0, array['法会活动标记（开发中）']),
  -- Dan Merchandise
  ('Low Stock / Out-of-Stock Alert', 'dan_merchandise', 'dan_merchandise', 'AI-028', 'hourly', 0, array['网店 / 库存接入']),
  ('未发货订单检查', 'dan_merchandise', 'dan_merchandise', 'AI-028', 'daily', 0, array['网店 / 库存接入']),
  ('物流异常提醒', 'dan_merchandise', 'dan_merchandise', 'AI-028', 'daily', 0, array['物流接入']),
  ('商品补货建议', 'dan_merchandise', 'dan_merchandise', 'AI-027', 'weekly', 0, array['网店 / 库存接入']),
  ('供应商价格变化检查', 'dan_merchandise', 'dan_merchandise', 'AI-027', 'weekly', 0, array['供应商资料']),
  ('商品利润分析', 'dan_merchandise', 'dan_merchandise', 'AI-007', 'monthly', 0, array['商品成本数据']),
  ('退换货处理跟进', 'dan_merchandise', 'dan_merchandise', 'AI-007', 'daily', 0, array['网店 / 库存接入']),
  -- System & security
  ('Website Uptime Monitoring', 'system_security', null, 'AI-024', 'hourly', 0, array['外部监控服务']),
  ('Database Backup Monitoring', 'system_security', null, 'AI-024', 'daily', 0, array['备份已暂停']),
  ('Integration Health Check', 'system_security', null, 'AI-025', 'hourly', 0, array['尚无已接入的第三方服务']),
  ('AI Budget Monitoring', 'system_security', null, 'AI-025', 'hourly', 0, array['AI 文字模型'])
) as v(name_zh, category, division, agent, frequency, ai_tier, requires);

-- ---------------------------------------------------------------------
-- No deletes on operational history; audit trail on configuration
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['hq_tasks', 'hq_task_events', 'hq_approval_requests', 'hq_automation_runs', 'hq_ai_usage_logs', 'hq_knowledge_versions', 'hq_briefings', 'business_divisions', 'ai_agents', 'hq_automations'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function public.prevent_delete()', t || '_no_delete', t);
  end loop;
  foreach t in array array['business_divisions', 'ai_agents', 'hq_departments', 'hq_automations', 'hq_approval_requests', 'hq_knowledge_docs', 'hq_ai_settings', 'feature_flags', 'hq_integrations', 'hq_tools'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Row-level security. HQ is a management area: Owner + Finance admin.
-- Founder-only decisions (agent HR, automations on/off, AI budget, approvals) need Owner.
-- ---------------------------------------------------------------------
alter table public.feature_flags enable row level security;
alter table public.business_divisions enable row level security;
alter table public.hq_departments enable row level security;
alter table public.hq_tools enable row level security;
alter table public.ai_agents enable row level security;
alter table public.ai_agent_memory enable row level security;
alter table public.hq_tasks enable row level security;
alter table public.hq_task_events enable row level security;
alter table public.hq_approval_requests enable row level security;
alter table public.hq_knowledge_docs enable row level security;
alter table public.hq_knowledge_versions enable row level security;
alter table public.hq_ai_settings enable row level security;
alter table public.hq_ai_usage_logs enable row level security;
alter table public.hq_integrations enable row level security;
alter table public.hq_automations enable row level security;
alter table public.hq_automation_runs enable row level security;
alter table public.hq_briefings enable row level security;

create policy feature_flags_select on public.feature_flags for select to authenticated using (public.is_active_user());
create policy feature_flags_update on public.feature_flags for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

-- divisions: everyone active can read names (expense form); admins manage
create policy business_divisions_select on public.business_divisions for select to authenticated using (public.is_active_user());
create policy business_divisions_insert on public.business_divisions for insert to authenticated with check (public.is_finance());
create policy business_divisions_update on public.business_divisions for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy hq_departments_select on public.hq_departments for select to authenticated using (public.is_finance());
create policy hq_departments_update on public.hq_departments for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy hq_tools_select on public.hq_tools for select to authenticated using (public.is_finance());

create policy ai_agents_select on public.ai_agents for select to authenticated using (public.is_finance());
create policy ai_agents_insert on public.ai_agents for insert to authenticated with check (public.has_role('owner'));
create policy ai_agents_update on public.ai_agents for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

create policy ai_agent_memory_select on public.ai_agent_memory for select to authenticated using (public.is_finance());
create policy ai_agent_memory_insert on public.ai_agent_memory for insert to authenticated with check (public.is_finance() and created_by = auth.uid());
create policy ai_agent_memory_delete on public.ai_agent_memory for delete to authenticated using (public.has_role('owner'));

create policy hq_tasks_select on public.hq_tasks for select to authenticated using (public.is_finance() or assignee_user_id = auth.uid());
create policy hq_tasks_insert on public.hq_tasks for insert to authenticated with check (public.is_finance() and created_by = auth.uid());
create policy hq_tasks_update on public.hq_tasks for update to authenticated
  using (public.is_finance() or assignee_user_id = auth.uid()) with check (public.is_finance() or assignee_user_id = auth.uid());

create policy hq_task_events_select on public.hq_task_events for select to authenticated using (exists (select 1 from public.hq_tasks t where t.id = task_id));
create policy hq_task_events_insert on public.hq_task_events for insert to authenticated
  with check (kind = 'comment' and actor_user_id = auth.uid() and exists (select 1 from public.hq_tasks t where t.id = task_id));

create policy hq_approvals_select on public.hq_approval_requests for select to authenticated using (public.is_finance());
create policy hq_approvals_insert on public.hq_approval_requests for insert to authenticated with check (public.is_finance());
create policy hq_approvals_update on public.hq_approval_requests for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy hq_knowledge_select on public.hq_knowledge_docs for select to authenticated using (
  case access_level when 'all_staff' then public.is_active_user() when 'management' then public.is_finance()
                    when 'finance' then public.is_finance() else public.has_role('owner') end);
create policy hq_knowledge_insert on public.hq_knowledge_docs for insert to authenticated with check (public.is_finance());
create policy hq_knowledge_update on public.hq_knowledge_docs for update to authenticated using (public.is_finance()) with check (public.is_finance());
create policy hq_knowledge_versions_select on public.hq_knowledge_versions for select to authenticated
  using (exists (select 1 from public.hq_knowledge_docs d where d.id = doc_id));

create policy hq_ai_settings_select on public.hq_ai_settings for select to authenticated using (public.is_finance());
create policy hq_ai_settings_update on public.hq_ai_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy hq_ai_usage_select on public.hq_ai_usage_logs for select to authenticated using (public.is_finance());

create policy hq_integrations_select on public.hq_integrations for select to authenticated using (public.is_finance());
create policy hq_integrations_update on public.hq_integrations for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

create policy hq_automations_select on public.hq_automations for select to authenticated using (public.is_finance());
create policy hq_automations_update on public.hq_automations for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy hq_automation_runs_select on public.hq_automation_runs for select to authenticated using (public.is_finance());

create policy hq_briefings_select on public.hq_briefings for select to authenticated using (public.is_finance());

-- ---------------------------------------------------------------------
-- Data API grants (new Supabase projects don't grant automatically — see 0008)
-- ---------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to service_role;
revoke all on all tables in schema public from anon;
grant execute on function public.hq_agent_can(uuid, text) to authenticated;
grant execute on function public.hq_run_automation(text, boolean, text) to authenticated;
grant execute on function public.division_performance(date, date) to authenticated;
grant execute on function public.hq_next_run(text, time, timestamptz) to authenticated;
grant execute on function public.hq_build_briefing(date) to authenticated;
-- trigger functions run as the table writer
grant execute on function public.hq_tasks_before() to authenticated;
grant execute on function public.hq_tasks_after() to authenticated;
grant execute on function public.hq_approvals_before() to authenticated;
grant execute on function public.hq_approvals_after() to authenticated;
grant execute on function public.hq_knowledge_before() to authenticated;
grant execute on function public.hq_automations_guard() to authenticated;
-- rule handlers & the scheduler entry point are server-only
revoke execute on function public.hq_run_due_automations() from public, anon, authenticated;
do $$
declare fn text;
begin
  foreach fn in array array['hq_rule_division_health', 'hq_rule_sales_targets', 'hq_rule_receivables', 'hq_rule_missing_receipts', 'hq_rule_task_backlog',
                            'hq_rule_duplicates', 'hq_rule_company_profile', 'hq_rule_customer_contact', 'hq_rule_automation_health',
                            'hq_rule_daily_briefing', 'hq_rule_weekly_review'] loop
    execute format('revoke execute on function public.%I(uuid, boolean) from public, anon, authenticated', fn);
  end loop;
end $$;
revoke execute on function public.hq_build_briefing(date) from public, anon;

-- ---------------------------------------------------------------------
-- Free 24/7 server scheduler: Supabase pg_cron, every 15 minutes.
-- Runs on the database server, so it keeps working with the website closed.
-- If pg_cron is unavailable the rest of this migration still applies.
-- ---------------------------------------------------------------------
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('dk-hq-automations', '*/15 * * * *', 'select public.hq_run_due_automations()');
exception when others then
  raise notice 'pg_cron not available (%). Automations can still be run manually.', sqlerrm;
end $$;
