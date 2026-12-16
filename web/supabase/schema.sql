-- 리뷰 기능 DB 설정. Supabase 대시보드 > SQL Editor에 붙여 넣고 한 번 실행한다.
-- 접근은 서버(Next.js Route Handler)에서 비밀 키(sb_secret_...)로만 한다.
-- 브라우저용 역할(anon, authenticated)에는 아무 권한도 주지 않는다.
--
-- 매장 정보는 DB에 두지 않는다. 원본은 web/src/data/stores.json이고,
-- API가 store_id가 실제 매장인지 확인한다.

-- 리뷰 ---------------------------------------------------------------

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  -- stores.json의 매장 id
  store_id text not null check (char_length(store_id) between 1 and 64),
  -- 화면에 보이는 작성자 이름 (로그인이 없어 본인 확인은 하지 않는다)
  author_name text not null check (char_length(author_name) between 1 and 20),
  body text not null check (char_length(body) between 1 and 500),
  -- 수정·삭제 비밀번호 해시 (scrypt, 원문은 저장하지 않는다)
  password_hash text not null,
  -- 비밀번호를 연달아 틀린 횟수와, 너무 많이 틀려서 잠긴 시각 (그 전까지 수정·삭제를 막는다)
  password_failures smallint not null default 0,
  password_locked_until timestamptz,
  created_at timestamptz not null default now(),
  -- 작성자가 수정한 시각. 수정한 적 없으면 null ("수정됨" 표시용)
  edited_at timestamptz,
  -- 관리자가 숨긴 시각. null이면 공개 (대시보드 Table Editor에서 now()로 채우면 숨겨진다)
  hidden_at timestamptz
);

-- 매장별 공개 리뷰 최신순 조회용 (숨긴 리뷰는 인덱스에 넣지 않는다)
create index reviews_store_id_created_at_idx
  on public.reviews (store_id, created_at desc)
  where hidden_at is null;

-- 리뷰 사진 (리뷰 1개에 최대 3장, 개수 제한은 API에서 확인한다) ---------

create table public.review_photos (
  id uuid primary key default gen_random_uuid(),
  -- 리뷰를 지우면 사진 행도 같이 지워진다 (저장소 파일은 API가 지운다)
  review_id uuid not null references public.reviews (id) on delete cascade,
  -- 사진 저장소(review-photos) 안의 경로
  path text not null unique,
  -- 0부터 시작하는 보여 주는 순서
  position smallint not null check (position between 0 and 2),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  created_at timestamptz not null default now(),
  unique (review_id, position)
);

create index review_photos_review_id_idx on public.review_photos (review_id);

-- 권한 ----------------------------------------------------------------
-- RLS를 켜고 정책은 만들지 않는다: 비밀 키(service_role)만 접근할 수 있다

alter table public.reviews enable row level security;
alter table public.review_photos enable row level security;

revoke all on table public.reviews, public.review_photos from anon, authenticated;
grant select, insert, update, delete
  on table public.reviews, public.review_photos to service_role;

-- 작성·수정 함수 ----------------------------------------------------------
-- 리뷰 행과 사진 행을 한 트랜잭션으로 바꾼다. 중간에 실패하면 전부 되돌아가서 반쯤 저장된 리뷰가 남지 않는다.
-- p_photos: [{"path": "...", "width": 1280, "height": 960}, ...] 보여 줄 순서대로
--   수정할 때 남기는 기존 사진은 "id"도 넣는다 → 같은 id로 다시 저장돼서 화면이 가진 id가 계속 맞는다
-- security invoker(부른 역할 권한으로 실행) + 실행 권한은 service_role에만 준다.

create function public.create_review(
  p_store_id text,
  p_author_name text,
  p_body text,
  p_password_hash text,
  p_photos jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_review_id uuid;
begin
  insert into public.reviews (store_id, author_name, body, password_hash)
  values (p_store_id, p_author_name, p_body, p_password_hash)
  returning id into v_review_id;

  insert into public.review_photos (review_id, path, position, width, height)
  select
    v_review_id,
    photo ->> 'path',
    (idx - 1)::smallint,
    (photo ->> 'width')::integer,
    (photo ->> 'height')::integer
  from jsonb_array_elements(p_photos) with ordinality as t (photo, idx);

  return v_review_id;
end;
$$;

-- 이름·내용을 바꾸고 사진 목록을 통째로 새 목록으로 바꾼다 (남길 사진 + 새 사진)
create function public.update_review(
  p_review_id uuid,
  p_author_name text,
  p_body text,
  p_photos jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.reviews
  set author_name = p_author_name, body = p_body, edited_at = now()
  where id = p_review_id;

  if not found then
    raise exception 'review % not found', p_review_id;
  end if;

  -- 순서(position)가 바뀔 수 있어서 지우고 다시 넣는다. 남긴 사진은 원래 id를 그대로 쓴다
  delete from public.review_photos where review_id = p_review_id;

  insert into public.review_photos (id, review_id, path, position, width, height)
  select
    coalesce((photo ->> 'id')::uuid, gen_random_uuid()),
    p_review_id,
    photo ->> 'path',
    (idx - 1)::smallint,
    (photo ->> 'width')::integer,
    (photo ->> 'height')::integer
  from jsonb_array_elements(p_photos) with ordinality as t (photo, idx);
end;
$$;

-- 비밀번호를 틀렸을 때 횟수를 하나 올리고, 5번째면 15분 동안 잠근 뒤 횟수를 0으로 되돌린다.
-- 여러 요청이 동시에 와도 횟수가 빠지지 않게 한 문장(update)으로 처리한다. 잠갔으면 true를 돌려준다.
-- 값은 web/src/lib/server/review-api.ts의 PASSWORD_LOCK과 같아야 한다.
create function public.record_password_failure(p_review_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  update public.reviews
  set
    password_failures = case
      when password_failures + 1 >= 5 then 0
      else password_failures + 1
    end,
    password_locked_until = case
      when password_failures + 1 >= 5 then now() + interval '15 minutes'
      else password_locked_until
    end
  where id = p_review_id
  returning password_locked_until is not null and password_locked_until > now();
$$;

-- 새 함수는 기본으로 모두(PUBLIC)가 실행할 수 있어서 회수하고 서버 역할에만 준다
revoke execute on function public.create_review (text, text, text, text, jsonb)
  from public, anon, authenticated;
revoke execute on function public.update_review (uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_review (text, text, text, text, jsonb)
  to service_role;
grant execute on function public.update_review (uuid, text, text, jsonb)
  to service_role;
revoke execute on function public.record_password_failure (uuid)
  from public, anon, authenticated;
grant execute on function public.record_password_failure (uuid)
  to service_role;

-- 사진 저장소 -----------------------------------------------------------
-- 공개 버킷이라 주소를 알면 누구나 사진을 볼 수 있다 (올리기·지우기는 서버만)

insert into storage.buckets (id, name, public)
values ('review-photos', 'review-photos', true);
