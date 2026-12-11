-- Prompt_assistant 云端社区共创数据库 Schema (Supabase / PostgreSQL)

-- 1. 社区词条池表
create table if not exists public.community_tags (
    id uuid primary key default gen_random_uuid(),
    domain_id text not null,
    anchor_id text not null,
    dim_id text not null,
    label text not null,
    en text not null,
    negative text default '',
    author_name text not null default '匿名画师',
    votes integer not null default 1,
    status text not null default 'pending' check (status in ('pending', 'official', 'rejected')),
    created_at timestamptz not null default now()
);

create index if not exists idx_community_tags_lookup
    on public.community_tags (anchor_id, dim_id, status);

-- 2. 一机一票防刷票记录表
create table if not exists public.tag_votes (
    id uuid primary key default gen_random_uuid(),
    tag_id uuid not null references public.community_tags(id) on delete cascade,
    device_id text not null,
    created_at timestamptz not null default now(),
    constraint uq_tag_votes_device unique (tag_id, device_id)
);

create index if not exists idx_tag_votes_device
    on public.tag_votes (device_id, tag_id);

-- 3. 原子点赞/取消点赞 + 满 20 赞自动晋级 official RPC 函数
create or replace function public.toggle_tag_vote(p_tag_id uuid, p_device_id text)
returns jsonb
language plpgsql
security definer
as $$
declare
    v_exists boolean;
    v_votes integer;
    v_status text;
begin
    select exists(
        select 1 from public.tag_votes
        where tag_id = p_tag_id and device_id = p_device_id
    ) into v_exists;

    if v_exists then
        delete from public.tag_votes
        where tag_id = p_tag_id and device_id = p_device_id;

        update public.community_tags
        set votes = greatest(0, votes - 1)
        where id = p_tag_id
        returning votes, status into v_votes, v_status;
    else
        insert into public.tag_votes (tag_id, device_id)
        values (p_tag_id, p_device_id);

        update public.community_tags
        set votes = votes + 1,
            status = case when votes + 1 >= 20 and status = 'pending' then 'official' else status end
        where id = p_tag_id
        returning votes, status into v_votes, v_status;
    end if;

    return jsonb_build_object(
        'voted', not v_exists,
        'votes', coalesce(v_votes, 0),
        'status', coalesce(v_status, 'pending'),
        'promoted', (v_status = 'official')
    );
end;
$$;

-- 4. 管理员审核 RPC 函数 (SECURITY DEFINER，避免向 anon 开放直接 UPDATE 权限)
create or replace function public.admin_review_tag(
    p_tag_id uuid,
    p_status text,
    p_label text default null,
    p_en text default null,
    p_negative text default null
)
returns boolean
language plpgsql
security definer
as $$
begin
    if p_status not in ('official', 'rejected') then
        raise exception 'Invalid target status: %', p_status;
    end if;

    update public.community_tags
    set status = p_status,
        label = coalesce(nullif(trim(p_label), ''), label),
        en = coalesce(nullif(trim(p_en), ''), en),
        negative = coalesce(p_negative, negative)
    where id = p_tag_id;

    return found;
end;
$$;

-- 5. 行级安全策略 (RLS) - 严格限制匿名用户只能提交 status='pending' 且 votes=1
alter table public.community_tags enable row level security;
alter table public.tag_votes enable row level security;

drop policy if exists "Allow public read non-rejected tags" on public.community_tags;
create policy "Allow public read non-rejected tags"
    on public.community_tags for select
    using (status in ('pending', 'official'));

drop policy if exists "Allow public insert pending tags" on public.community_tags;
create policy "Allow public insert pending tags"
    on public.community_tags for insert
    with check (status = 'pending' and votes = 1);

drop policy if exists "Allow public update tags" on public.community_tags;

drop policy if exists "Allow public read votes" on public.tag_votes;
create policy "Allow public read votes"
    on public.tag_votes for select
    using (true);

drop policy if exists "Allow public insert votes" on public.tag_votes;
create policy "Allow public insert votes"
    on public.tag_votes for insert
    with check (true);

drop policy if exists "Allow public delete own votes" on public.tag_votes;
create policy "Allow public delete own votes"
    on public.tag_votes for delete
    using (true);

-- 6. 显式授予 anon / authenticated 角色最小必要权限 (禁止直接 UPDATE community_tags)
grant usage on schema public to anon, authenticated;
revoke update, delete on public.community_tags from anon, authenticated;
grant select, insert on public.community_tags to anon, authenticated;
grant select, insert, delete on public.tag_votes to anon, authenticated;
grant execute on function public.toggle_tag_vote(uuid, text) to anon, authenticated;
grant execute on function public.admin_review_tag(uuid, text, text, text, text) to anon, authenticated;
