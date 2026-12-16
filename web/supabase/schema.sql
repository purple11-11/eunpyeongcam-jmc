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
  hidden_at timestamptz,
  -- 작성자가 지운 시각 (소프트 딜리트). null이 아니면 어디에도 보이지 않고, 수정·삭제도 안 된다.
  -- 사진 행과 파일은 남겨 둔다. 되살리려면 Table Editor에서 null로 비운다
  deleted_at timestamptz,
  -- 작성 요청마다 브라우저가 만든 id (Idempotency-Key). 응답이 끊겨 다시 보내도 리뷰가 두 번 생기지 않게 한다
  idempotency_key uuid unique
);

-- 매장별 공개 리뷰 최신순 조회용 (숨기거나 지운 리뷰는 인덱스에 넣지 않는다)
create index reviews_store_id_created_at_idx
  on public.reviews (store_id, created_at desc)
  where hidden_at is null and deleted_at is null;

-- 리뷰 사진 (리뷰 1개에 최대 3장, 개수 제한은 API에서 확인한다) ---------

create table public.review_photos (
  id uuid primary key default gen_random_uuid(),
  -- 서비스에서는 리뷰를 실제로 지우지 않는다 (소프트 딜리트). 관리자가 리뷰 행을 직접 지우면 사진 행도 같이 지워진다
  review_id uuid not null references public.reviews (id) on delete cascade,
  -- 사진 저장소(review-photos) 안의 경로
  path text not null unique,
  -- 0부터 시작하는 보여 주는 순서. 지운 사진은 순서가 없다 (null)
  position smallint check (position between 0 and 2),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  created_at timestamptz not null default now(),
  -- 작성자가 리뷰를 고치다 뺀 시각 (소프트 딜리트). 행과 파일은 남겨 둔다
  deleted_at timestamptz,
  -- 보이는 사진은 순서가 있고, 지운 사진은 순서가 없다
  constraint review_photos_position_when_active
    check ((deleted_at is null) = (position is not null)),
  -- 순서를 바꿀 때 잠깐 겹칠 수 있어서, 확인은 저장(커밋) 때 한다
  constraint review_photos_review_id_position_key
    unique (review_id, position) deferrable initially deferred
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

-- 같은 idempotency_key로 이미 만든 리뷰가 있으면 새로 만들지 않고 그 리뷰 id를 돌려준다.
-- 돌려주는 값: { "id": 리뷰 id, "created": 이번에 만들었으면 true }
create function public.create_review(
  p_store_id text,
  p_author_name text,
  p_body text,
  p_password_hash text,
  p_photos jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_review_id uuid;
begin
  -- 동시에 같은 키로 두 요청이 와도 unique 제약 때문에 하나만 들어간다
  insert into public.reviews (store_id, author_name, body, password_hash, idempotency_key)
  values (p_store_id, p_author_name, p_body, p_password_hash, p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning id into v_review_id;

  if v_review_id is null then
    select id into v_review_id
    from public.reviews
    where idempotency_key = p_idempotency_key;
    return jsonb_build_object('id', v_review_id, 'created', false);
  end if;

  insert into public.review_photos (review_id, path, position, width, height)
  select
    v_review_id,
    photo ->> 'path',
    (idx - 1)::smallint,
    (photo ->> 'width')::integer,
    (photo ->> 'height')::integer
  from jsonb_array_elements(p_photos) with ordinality as t (photo, idx);

  return jsonb_build_object('id', v_review_id, 'created', true);
end;
$$;

-- 이름·내용을 바꾸고 사진 목록을 새 목록(남길 사진 + 새 사진)으로 맞춘다. 뺀 사진은 지우지 않고 지운 시각만 남긴다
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

  -- 새 목록에 없는 사진은 지운 시각만 남긴다 (소프트 딜리트)
  update public.review_photos
  set deleted_at = now(), position = null
  where review_id = p_review_id
    and deleted_at is null
    and id not in (
      select (photo ->> 'id')::uuid
      from jsonb_array_elements(p_photos) as t (photo)
      where photo ? 'id'
    );

  -- 남긴 사진은 새 순서로 옮긴다
  update public.review_photos as rp
  set position = (t.idx - 1)::smallint
  from jsonb_array_elements(p_photos) with ordinality as t (photo, idx)
  where t.photo ? 'id'
    and rp.id = (t.photo ->> 'id')::uuid
    and rp.review_id = p_review_id
    and rp.deleted_at is null;

  -- 새 사진은 새로 넣는다
  insert into public.review_photos (review_id, path, position, width, height)
  select
    p_review_id,
    t.photo ->> 'path',
    (t.idx - 1)::smallint,
    (t.photo ->> 'width')::integer,
    (t.photo ->> 'height')::integer
  from jsonb_array_elements(p_photos) with ordinality as t (photo, idx)
  where not (t.photo ? 'id');
end;
$$;

-- 수정·삭제 비밀번호를 확인하기 "전에" 시도 한 번을 센다. 비밀번호 확인은 서버가 하고, 맞으면 횟수를 0으로 되돌린다.
-- 행을 잠그고(for update) 세서, 요청 여러 개가 동시에 와도 15분에 5번까지만 비밀번호를 확인하게 된다.
-- 돌려주는 값: 'allowed'(확인해도 됨), 'last'(확인해도 되지만 이번이 5번째라 틀리면 잠김),
--             'locked'(잠김), 'not_found'(없거나 숨긴 리뷰)
-- 값은 web/src/lib/server/review-api.ts의 PASSWORD_ATTEMPT(돌려주는 값), PASSWORD_LOCK_MINUTES(안내 문구)와 같아야 한다.
create function public.begin_password_attempt(p_review_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_failures smallint;
  v_locked_until timestamptz;
begin
  select password_failures, password_locked_until
  into v_failures, v_locked_until
  from public.reviews
  where id = p_review_id and hidden_at is null and deleted_at is null
  for update;

  if not found then
    return 'not_found';
  end if;

  if v_locked_until is not null and v_locked_until > now() then
    return 'locked';
  end if;

  if v_failures + 1 >= 5 then
    update public.reviews
    set password_failures = 0,
        password_locked_until = now() + interval '15 minutes'
    where id = p_review_id;
    return 'last';
  end if;

  update public.reviews
  set password_failures = v_failures + 1
  where id = p_review_id;
  return 'allowed';
end;
$$;

-- 새 함수는 기본으로 모두(PUBLIC)가 실행할 수 있어서 회수하고 서버 역할에만 준다
revoke execute on function public.create_review (text, text, text, text, jsonb, uuid)
  from public, anon, authenticated;
revoke execute on function public.update_review (uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_review (text, text, text, text, jsonb, uuid)
  to service_role;
grant execute on function public.update_review (uuid, text, text, jsonb)
  to service_role;
revoke execute on function public.begin_password_attempt (uuid)
  from public, anon, authenticated;
grant execute on function public.begin_password_attempt (uuid)
  to service_role;

-- 사진 저장소 -----------------------------------------------------------
-- 공개 버킷이라 주소를 알면 누구나 사진을 볼 수 있다 (올리기·지우기는 서버만)

insert into storage.buckets (id, name, public)
values ('review-photos', 'review-photos', true);
