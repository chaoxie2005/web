-- 羽球局 · 记分牌 MVP 数据库结构
-- 在 Supabase Dashboard → SQL Editor 中整段执行即可。

create extension if not exists pgcrypto;

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '未命名比赛',
  creator_name text not null default '',
  player_a text not null default 'A 方',
  player_b text not null default 'B 方',
  target_score int not null default 21 check (target_score between 1 and 100),
  best_of int not null default 3 check (best_of between 1 and 15 and best_of % 2 = 1),
  first_server text not null default 'A' check (first_server in ('A', 'B')),
  require_confirm boolean not null default true,
  rest_seconds int not null default 120 check (rest_seconds between 0 and 600),
  winner_reward text not null default '' check (char_length(winner_reward) <= 100),
  loser_penalty text not null default '' check (char_length(loser_penalty) <= 100),
  archived_at timestamptz,
  -- append-only 事件流：得分 / 红黄牌 / 确认本局 / 手动结束。比分、局分全部由它推导。
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 兼容旧库：删除改为归档，支持复盘与恢复
alter table public.boards
  add column if not exists archived_at timestamptz;

-- 创建者昵称快照（owner_id 记录的是账号 id，这里保存发布时的昵称用于展示）。
alter table public.boards
  add column if not exists creator_name text not null default '';

update public.boards b
set creator_name = coalesce(
  nullif(u.raw_user_meta_data->>'display_name', ''),
  split_part(u.email, '@', 1),
  ''
)
from auth.users u
where u.id = b.owner_id and b.creator_name = '';

-- 兼容旧库：放宽分数与赛制限制
alter table public.boards drop constraint if exists boards_target_score_check;
alter table public.boards add constraint boards_target_score_check
  check (target_score between 1 and 100);

alter table public.boards drop constraint if exists boards_best_of_check;
alter table public.boards add constraint boards_best_of_check
  check (best_of between 1 and 15 and best_of % 2 = 1);

-- 兼容旧库：旧记分牌保持自动记局，新记分牌默认需要确认
alter table public.boards
  add column if not exists require_confirm boolean not null default false;
alter table public.boards alter column require_confirm set default true;

-- 每局结束后的休息倒计时；0 表示不提示。旧记分牌默认 120 秒。
alter table public.boards
  add column if not exists rest_seconds int not null default 120 check (rest_seconds between 0 and 600);

-- 整场赛前约定：以下增量段可单独执行，旧记录保持空约定。
alter table public.boards
  add column if not exists winner_reward text not null default '' check (char_length(winner_reward) <= 100),
  add column if not exists loser_penalty text not null default '' check (char_length(loser_penalty) <= 100);

-- 防止绕过应用接口，在已开始的比赛里临时修改奖惩。
create or replace function public.guard_match_agreement()
returns trigger language plpgsql set search_path = public as $$
begin
  if jsonb_array_length(old.events) > 0 and (
    new.winner_reward is distinct from old.winner_reward or
    new.loser_penalty is distinct from old.loser_penalty
  ) then
    raise exception '比赛开始后不能修改赛前约定' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists boards_guard_match_agreement on public.boards;
create trigger boards_guard_match_agreement before update on public.boards
  for each row execute function public.guard_match_agreement();
-- 整场赛前约定增量段结束。

create index if not exists boards_owner_updated_idx
  on public.boards (owner_id, updated_at desc);

create index if not exists boards_owner_archived_idx
  on public.boards (owner_id, archived_at desc);

alter table public.boards enable row level security;

-- 记分牌允许任何人围观（大屏分享链接无需登录）
drop policy if exists "boards_public_read" on public.boards;
create policy "boards_public_read"
  on public.boards for select
  using (true);

-- 只有创建者能写入 / 修改 / 删除
drop policy if exists "boards_owner_insert" on public.boards;
create policy "boards_owner_insert"
  on public.boards for insert
  with check (auth.uid() = owner_id);

drop policy if exists "boards_owner_update" on public.boards;
create policy "boards_owner_update"
  on public.boards for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "boards_owner_delete" on public.boards;
create policy "boards_owner_delete"
  on public.boards for delete
  using (auth.uid() = owner_id);

-- 多机位辅助判分：所有访问都经服务端鉴权，客户端不能直接读取这些表。
create table if not exists public.vision_sessions (
  id uuid primary key,
  board_id uuid not null references public.boards(id) on delete cascade,
  owner_id uuid not null,
  invite_token text not null unique,
  status text not null check (status in ('active', 'closed')),
  created_at timestamptz not null default now()
);
create unique index if not exists vision_sessions_active_board_idx
  on public.vision_sessions(board_id) where status = 'active';
create table if not exists public.vision_cameras (
  id uuid primary key,
  session_id uuid not null references public.vision_sessions(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  token text not null unique,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists vision_cameras_session_idx on public.vision_cameras(session_id);
create table if not exists public.vision_reviews (
  id uuid primary key,
  session_id uuid not null references public.vision_sessions(id) on delete cascade,
  requested_at timestamptz not null default now(),
  status text not null check (status in ('collecting', 'ready', 'decided')),
  decision text check (decision in ('A', 'B', 'unknown')),
  deciding_at timestamptz
);
alter table public.vision_reviews add column if not exists deciding_at timestamptz;
create index if not exists vision_reviews_session_idx on public.vision_reviews(session_id, requested_at desc);
create table if not exists public.vision_clips (
  id uuid primary key,
  review_id uuid not null references public.vision_reviews(id) on delete cascade,
  camera_id uuid not null references public.vision_cameras(id) on delete cascade,
  part integer not null check (part in (0, 1)),
  storage_key text not null unique,
  mime_type text not null check (mime_type in ('video/webm', 'video/mp4')),
  size_bytes integer not null check (size_bytes between 1 and 4194304),
  recorded_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (review_id, camera_id, part)
);
alter table public.vision_sessions enable row level security;
alter table public.vision_cameras enable row level security;
alter table public.vision_reviews enable row level security;
alter table public.vision_clips enable row level security;

-- ========== 论坛（帖子 + 评论楼中楼） ==========

-- 评论数不在表里存副本，读取时 count，避免各种删除路径下的计数漂移。
create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null default '球友',
  title text not null check (char_length(title) between 1 and 60),
  -- 正文可以为空（纯图片帖），上限保持不变。
  content text not null check (char_length(content) <= 2000),
  like_count int not null default 0,
  liked_by uuid[] not null default '{}',
  ip_location text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null default '球友',
  parent_id uuid,
  -- 正文可以为空（纯图片评论），上限保持不变。
  content text not null check (char_length(content) <= 500),
  like_count int not null default 0,
  liked_by uuid[] not null default '{}',
  ip_location text,
  created_at timestamptz not null default now()
);

-- 约球信息与报名：表名直接表达用途；发起人不占招募名额。
create table if not exists public.meetup_posts (
  thread_id uuid primary key references public.threads (id) on delete cascade,
  start_at timestamptz not null,
  venue text not null check (char_length(venue) between 1 and 100),
  game_type text not null check (game_type in ('singles', 'doubles')),
  skill_level text not null check (skill_level in ('不限', '入门', '中级', '进阶')),
  spots_total int not null check (spots_total between 1 and 30),
  joined_count int not null default 0 check (joined_count >= 0 and joined_count <= spots_total),
  fee_note text not null default '' check (char_length(fee_note) <= 100),
  is_closed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.meetup_signups (
  thread_id uuid not null references public.meetup_posts (thread_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);

-- 游客是一次性身份：退出后约球帖会消失、报名名额会释放，因此不能发起或参加约球。
create or replace function public.guard_meetup_post_author()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  anonymous_user boolean;
begin
  select author_id into owner_id from public.threads where id = new.thread_id;
  select is_anonymous into anonymous_user from auth.users where id = owner_id;
  if coalesce(anonymous_user, true) then
    raise exception '游客不能发布约球帖' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists meetup_posts_member_only on public.meetup_posts;
create trigger meetup_posts_member_only before insert on public.meetup_posts
  for each row execute function public.guard_meetup_post_author();
create index if not exists meetup_signups_user_idx on public.meetup_signups (user_id);

alter table public.meetup_posts enable row level security;
alter table public.meetup_signups enable row level security;

-- 公开约球信息；创建和编辑只能由已验证作者经服务端写入。
revoke all on public.meetup_posts from public, anon, authenticated;
grant select on public.meetup_posts to anon, authenticated;
grant all on public.meetup_posts to service_role;
drop policy if exists "meetup_posts_public_read" on public.meetup_posts;
create policy "meetup_posts_public_read" on public.meetup_posts for select using (true);

-- 报名名单只允许本人读取；数据库触发器负责原子校验名额。
revoke all on public.meetup_signups from public, anon, authenticated;
grant select, insert, delete on public.meetup_signups to authenticated;
grant all on public.meetup_signups to service_role;
drop policy if exists "meetup_signups_own_read" on public.meetup_signups;
create policy "meetup_signups_own_read" on public.meetup_signups for select
  using (auth.uid() = user_id);
drop policy if exists "meetup_signups_own_insert" on public.meetup_signups;
create policy "meetup_signups_own_insert" on public.meetup_signups for insert
  with check (auth.uid() = user_id);
drop policy if exists "meetup_signups_own_delete" on public.meetup_signups;
create policy "meetup_signups_own_delete" on public.meetup_signups for delete
  using (auth.uid() = user_id);

create or replace function public.guard_meetup_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meetup public.meetup_posts;
  owner_id uuid;
  anonymous_user boolean;
begin
  if auth.uid() is distinct from new.user_id then
    raise exception '只能为自己报名' using errcode = '42501';
  end if;
  select is_anonymous into anonymous_user from auth.users where id = new.user_id;
  if coalesce(anonymous_user, true) then
    raise exception '游客不能参加约球' using errcode = '42501';
  end if;
  select * into meetup from public.meetup_posts
   where thread_id = new.thread_id for update;
  if not found then
    raise exception '约球帖不存在' using errcode = 'P0002';
  end if;
  select author_id into owner_id from public.threads where id = new.thread_id;
  if owner_id = new.user_id then
    raise exception '发起人无需报名' using errcode = '23514';
  end if;
  if exists (select 1 from public.meetup_signups s
             where s.thread_id = new.thread_id and s.user_id = new.user_id) then
    return null;
  end if;
  if meetup.is_closed or meetup.start_at <= now() or meetup.joined_count >= meetup.spots_total then
    raise exception '约球已结束或名额已满' using errcode = '23514';
  end if;
  update public.meetup_posts set joined_count = joined_count + 1 where thread_id = new.thread_id;
  return new;
end;
$$;
drop trigger if exists meetup_signups_guard on public.meetup_signups;
create trigger meetup_signups_guard before insert on public.meetup_signups
  for each row execute function public.guard_meetup_signup();

create or replace function public.release_meetup_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.meetup_posts set joined_count = greatest(0, joined_count - 1)
   where thread_id = old.thread_id;
  return old;
end;
$$;
drop trigger if exists meetup_signups_release on public.meetup_signups;
create trigger meetup_signups_release after delete on public.meetup_signups
  for each row execute function public.release_meetup_signup();

-- 兼容旧库：公开内容只保存省级属地，原始 IP 另表存放。
alter table public.threads add column if not exists ip_location text;
alter table public.comments add column if not exists ip_location text;

-- 兼容旧库：放开正文的最小长度，允许纯图片帖/评论。
alter table public.threads drop constraint if exists threads_content_check;
alter table public.threads add constraint threads_content_check
  check (char_length(content) <= 2000);
alter table public.comments drop constraint if exists comments_content_check;
alter table public.comments add constraint comments_content_check
  check (char_length(content) <= 500);

-- 原始 IP 仅用于安全审计：RLS 开启且不创建 policy，anon/authenticated 不可读写。
create table if not exists public.thread_ip_records (
  thread_id uuid primary key references public.threads (id) on delete cascade,
  ip text not null,
  -- 详细归属地（国家+省+市，例如“中国四川省内江市”），仅后台可见。
  ip_text text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.comment_ip_records (
  comment_id uuid primary key references public.comments (id) on delete cascade,
  ip text not null,
  ip_text text not null default '',
  created_at timestamptz not null default now()
);

-- 兼容旧库：补充 ip_text（详细归属地，例如“中国四川省内江市”）。
-- 早期版本误把 IP 副本写进 ip_text，这里清掉等待重新解析。
alter table public.thread_ip_records
  add column if not exists ip_text text not null default '';
alter table public.comment_ip_records
  add column if not exists ip_text text not null default '';
update public.thread_ip_records set ip_text = '' where ip_text = ip;
update public.comment_ip_records set ip_text = '' where ip_text = ip;

create index if not exists thread_ip_records_created_idx
  on public.thread_ip_records (created_at);
create index if not exists comment_ip_records_created_idx
  on public.comment_ip_records (created_at);

alter table public.thread_ip_records enable row level security;
alter table public.comment_ip_records enable row level security;

revoke all on public.thread_ip_records from public;
revoke all on public.comment_ip_records from public;
revoke all on public.thread_ip_records from anon, authenticated;
revoke all on public.comment_ip_records from anon, authenticated;
grant select, insert, update, delete on public.thread_ip_records to service_role;
grant select, insert, update, delete on public.comment_ip_records to service_role;

-- ========== 论坛图片（暂存上传 + 挂载到帖子/评论） ==========
-- 图片先以暂存状态落库（thread_id / comment_id 均为空），发布内容时绑定；
-- 未发布超过 24 小时由应用清理。文件本体存在 Storage 的 forum-images 桶。
create table if not exists public.forum_attachments (
  id uuid primary key,
  author_id uuid not null references auth.users (id) on delete cascade,
  thread_id uuid references public.threads (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  storage_provider text not null check (storage_provider in ('local', 'supabase')),
  storage_key text not null,
  thumb_key text not null,
  mime_type text not null,
  size_bytes integer not null,
  width integer not null,
  height integer not null,
  thumb_width integer not null,
  thumb_height integer not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (not (thread_id is not null and comment_id is not null)),
  unique (storage_provider, storage_key)
);

create index if not exists forum_attachments_thread_idx
  on public.forum_attachments (thread_id, sort_order);
create index if not exists forum_attachments_comment_idx
  on public.forum_attachments (comment_id, sort_order);
create index if not exists forum_attachments_staged_idx
  on public.forum_attachments (author_id, created_at);

alter table public.forum_attachments enable row level security;

-- 图片元数据公开可读（帖子/评论公开可读，图片随内容展示）
drop policy if exists "forum_attachments_public_read" on public.forum_attachments;
create policy "forum_attachments_public_read"
  on public.forum_attachments for select
  using (true);

-- 上传、挂载、清理都走服务端 service role（详见 README），RLS 不开放写入。
revoke insert, update, delete on public.forum_attachments from authenticated, anon;
grant select on public.forum_attachments to authenticated, anon;
grant all on public.forum_attachments to service_role;

create index if not exists threads_created_idx
  on public.threads (created_at desc);

create index if not exists comments_thread_idx
  on public.comments (thread_id, created_at);

create index if not exists comments_parent_idx
  on public.comments (parent_id);

-- 楼中楼只允许两层：父评论本身不能再是子楼。
create or replace function public.guard_comment_depth()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.parent_id is not null then
    if exists (
      select 1 from public.comments c
      where c.id = new.parent_id and c.parent_id is not null
    ) then
      raise exception '楼中楼最多两层' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists comments_guard_comment_depth on public.comments;
create trigger comments_guard_comment_depth
  before insert on public.comments
  for each row execute function public.guard_comment_depth();

-- 点赞：RLS 只允许本人更新，点赞是改别人的行，用 SECURITY DEFINER 函数
-- 只切换调用者自己的点赞，不开放通用的 update 权限。
create or replace function public.toggle_thread_like(thread_id uuid)
returns public.threads language plpgsql security definer set search_path = public as $$
declare
  row public.threads;
  liked_now boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = 'P0001';
  end if;
  select * into row from public.threads where id = thread_id for update;
  if not found then
    raise exception '帖子不存在' using errcode = 'P0002';
  end if;
  liked_now := not (auth.uid() = any(row.liked_by));
  row.liked_by := case
    when liked_now then array_append(row.liked_by, auth.uid())
    else array_remove(row.liked_by, auth.uid())
  end;
  row.like_count := greatest(0, row.like_count + case when liked_now then 1 else -1 end);
  row.updated_at := now();
  update public.threads
     set liked_by = row.liked_by, like_count = row.like_count, updated_at = row.updated_at
   where id = thread_id
   returning * into row;
  return row;
end;
$$;
revoke execute on function public.toggle_thread_like(uuid) from public;
grant execute on function public.toggle_thread_like(uuid) to authenticated;

-- ========== 评论增强：回复对象 / 编辑标记 / 评论点赞 / 举报 ==========
-- 增量段，可单独在旧库执行。
alter table public.comments
  add column if not exists reply_to_id uuid,
  add column if not exists reply_to_author_name text,
  add column if not exists edited_at timestamptz;

create index if not exists comments_thread_hot_idx
  on public.comments (thread_id, like_count desc, created_at asc);

-- 评论点赞：与帖子点赞同样的 SECURITY DEFINER 原子切换，只允许切自己的赞。
create or replace function public.toggle_comment_like(comment_id uuid)
returns public.comments language plpgsql security definer set search_path = public as $$
declare
  row public.comments;
  liked_now boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = 'P0001';
  end if;
  select * into row from public.comments where id = comment_id for update;
  if not found then
    return null;
  end if;
  liked_now := not (auth.uid() = any(row.liked_by));
  row.liked_by := case
    when liked_now then array_append(row.liked_by, auth.uid())
    else array_remove(row.liked_by, auth.uid())
  end;
  row.like_count := greatest(0, row.like_count + case when liked_now then 1 else -1 end);
  update public.comments
     set liked_by = row.liked_by, like_count = row.like_count
   where id = comment_id
   returning * into row;
  return row;
end;
$$;
revoke execute on function public.toggle_comment_like(uuid) from public;
grant execute on function public.toggle_comment_like(uuid) to authenticated;

-- 举报不挂评论外键：评论删除后仍留下处理记录，后台显示「评论已删除」。
create table if not exists public.comment_reports (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null,
  thread_id uuid not null,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reporter_name text not null default '',
  reason text not null check (reason in ('spam', 'abuse', 'porn', 'illegal', 'other')),
  detail text not null default '' check (char_length(detail) <= 200),
  status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid,
  unique (comment_id, reporter_id)
);
create index if not exists comment_reports_status_idx
  on public.comment_reports (status, created_at desc);

alter table public.comment_reports enable row level security;
-- 客户端不可直接读写，全部经服务端鉴权后用 service role 操作。
revoke all on public.comment_reports from public, anon, authenticated;
grant all on public.comment_reports to service_role;
-- 评论增强增量段结束。

-- 删除父评论时连带子楼（子楼作者可能不是当前用户），同样走 SECURITY DEFINER。
create or replace function public.delete_comment_with_replies(comment_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  row public.comments;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = 'P0001';
  end if;
  select * into row from public.comments where id = comment_id;
  if not found then
    raise exception '评论不存在' using errcode = 'P0002';
  end if;
  if row.author_id is distinct from auth.uid() then
    raise exception '只有评论作者可以删除评论' using errcode = '42501';
  end if;
  delete from public.comments where id = comment_id or parent_id = comment_id;
end;
$$;
revoke execute on function public.delete_comment_with_replies(uuid) from public;
grant execute on function public.delete_comment_with_replies(uuid) to authenticated;

alter table public.threads enable row level security;
alter table public.comments enable row level security;

-- 帖子与评论公开可读（社区氛围）；写入仅限登录用户本人
drop policy if exists "threads_public_read" on public.threads;
create policy "threads_public_read"
  on public.threads for select
  using (true);

drop policy if exists "threads_member_insert" on public.threads;
create policy "threads_member_insert"
  on public.threads for insert
  with check (auth.uid() = author_id);

drop policy if exists "threads_author_update" on public.threads;
create policy "threads_author_update"
  on public.threads for update
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

drop policy if exists "threads_author_delete" on public.threads;
create policy "threads_author_delete"
  on public.threads for delete
  using (auth.uid() = author_id);

drop policy if exists "comments_public_read" on public.comments;
create policy "comments_public_read"
  on public.comments for select
  using (true);

drop policy if exists "comments_member_insert" on public.comments;
create policy "comments_member_insert"
  on public.comments for insert
  with check (auth.uid() = author_id);

drop policy if exists "comments_author_delete" on public.comments;
create policy "comments_author_delete"
  on public.comments for delete
  using (auth.uid() = author_id);

-- 作者可以编辑自己的评论（图片的增删走服务端 service role）。
drop policy if exists "comments_author_update" on public.comments;
create policy "comments_author_update"
  on public.comments for update
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

-- 个人打球日历：每个账号每天一条，仅本人可见和维护。
create table if not exists public.play_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  played_on date not null,
  duration_minutes int not null check (duration_minutes between 1 and 480),
  mood text not null check (mood in ('great', 'good', 'okay', 'tired')),
  note text not null default '' check (char_length(note) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, played_on)
);
create index if not exists play_sessions_owner_date_idx
  on public.play_sessions (owner_id, played_on desc);

alter table public.play_sessions enable row level security;
drop policy if exists "play_sessions_owner_read" on public.play_sessions;
create policy "play_sessions_owner_read" on public.play_sessions for select
  using (auth.uid() = owner_id);
drop policy if exists "play_sessions_owner_insert" on public.play_sessions;
create policy "play_sessions_owner_insert" on public.play_sessions for insert
  with check (auth.uid() = owner_id);
drop policy if exists "play_sessions_owner_update" on public.play_sessions;
create policy "play_sessions_owner_update" on public.play_sessions for update
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "play_sessions_owner_delete" on public.play_sessions;
create policy "play_sessions_owner_delete" on public.play_sessions for delete
  using (auth.uid() = owner_id);
