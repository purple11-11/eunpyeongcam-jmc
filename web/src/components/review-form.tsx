'use client';

import Image from 'next/image';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, ENDPOINT, api, toErrorMessage } from '@/lib/api';
import { PhotoTooLargeError, resizePhoto } from '@/lib/resize-photo';
import {
  API_ERROR_CODE,
  IDEMPOTENCY_KEY_HEADER,
  REVIEW_FORM_FIELD,
  REVIEW_LIMITS,
  type Review,
  type ReviewResponse,
} from '@/lib/reviews';

// 필수 칸 표시. 입력 칸에 required가 있어서 화면 낭독기는 따로 "필수"라고 읽어 주므로 별표는 숨긴다
const RequiredMark = () => (
  <span aria-hidden="true" className="ml-0.5 text-red-500">
    *
  </span>
);

type ReviewFormProps = {
  storeId: string;
  // 있으면 수정 모드: 기존 내용으로 채우고, 입장 코드 대신 비밀번호로 확인한다
  review?: Review;
  onSaved: (review: Review) => void;
  // 저장은 됐는데 저장된 리뷰를 받지 못했을 때. 폼을 닫고 목록을 다시 불러온다 (다시 올리면 중복이 된다)
  onSavedWithoutReview: () => void;
  onCancel: () => void;
};

// 리뷰를 올리면 입장 코드와 이름을 이 기기에 기억해, 다음에 쓸 때 다시 입력하지 않게 한다
const STORAGE_KEY = {
  ENTRY_CODE: 'eunpyeongcam-jmc:review-entry-code',
  AUTHOR_NAME: 'eunpyeongcam-jmc:review-author-name',
} as const;

const readSaved = (key: string) => {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
};

const saveForNextTime = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장 공간을 못 쓰는 브라우저면 다음에 다시 입력하면 된다
  }
};

const forgetSaved = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch {
    // 저장 공간을 못 쓰는 브라우저면 지울 것도 없다
  }
};

// 폼의 사진: 이미 올린 사진(수정 모드)과 새로 고른 사진
const PHOTO_SOURCE = { SAVED: 'saved', NEW: 'new' } as const;
type Photo =
  | { source: typeof PHOTO_SOURCE.SAVED; id: string; previewUrl: string }
  | {
      source: typeof PHOTO_SOURCE.NEW;
      id: string;
      previewUrl: string;
      file: File;
    };

// 고른 파일 중 일부를 뺐을 때 사진 칸 아래에 보여 주는 안내
const PHOTO_NOTICE = {
  NOT_IMAGE: '사진 파일만 올릴 수 있어요. 사진이 아닌 파일은 뺐어요.',
  TOO_MANY: `사진은 ${REVIEW_LIMITS.PHOTOS_MAX}장까지 올릴 수 있어요. 넘는 사진은 뺐어요.`,
} as const;

const PHOTO_READ_ERROR = '사진을 읽을 수 없어요. 다른 사진으로 시도해 주세요.';
const PHOTO_TOO_LARGE_ERROR =
  '사진이 너무 커서 올릴 수 없어요. 다른 사진으로 시도해 주세요.';

export const ReviewForm = ({
  storeId,
  review,
  onSaved,
  onSavedWithoutReview,
  onCancel,
}: ReviewFormProps) => {
  const isEditing = review !== undefined;
  const formId = useId();
  // 작성 폼을 열 때 한 번 만든다. 응답이 끊겨 다시 눌러도 같은 값을 보내서 리뷰가 두 번 생기지 않는다
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [entryCode, setEntryCode] = useState(() =>
    readSaved(STORAGE_KEY.ENTRY_CODE),
  );
  const [authorName, setAuthorName] = useState(
    () => review?.authorName ?? readSaved(STORAGE_KEY.AUTHOR_NAME),
  );
  const [body, setBody] = useState(review?.body ?? '');
  const [password, setPassword] = useState('');
  const [photos, setPhotos] = useState<Photo[]>(
    () =>
      review?.photos.map((photo) => ({
        source: PHOTO_SOURCE.SAVED,
        id: photo.id,
        previewUrl: photo.url,
      })) ?? [],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // 폼이 닫힐 때 새로 고른 사진의 미리보기 주소를 정리한다
  useEffect(
    () => () =>
      photosRef.current.forEach((photo) => {
        if (photo.source === PHOTO_SOURCE.NEW) {
          URL.revokeObjectURL(photo.previewUrl);
        }
      }),
    [],
  );

  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const canAddPhoto = photos.length < REVIEW_LIMITS.PHOTOS_MAX;

  const handlePickPhotos = (files: FileList | null) => {
    if (!files) return;
    const room = REVIEW_LIMITS.PHOTOS_MAX - photos.length;
    const all = Array.from(files);
    const images = all.filter((file) => file.type.startsWith('image/'));
    // 뺀 파일이 있으면 이유를 알려 준다 (사진이 아닌 파일이 먼저)
    setPhotoNotice(
      images.length < all.length
        ? PHOTO_NOTICE.NOT_IMAGE
        : images.length > room
          ? PHOTO_NOTICE.TOO_MANY
          : null,
    );
    const picked = images.slice(0, room).map((file): Photo => ({
      source: PHOTO_SOURCE.NEW,
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPhotos((current) => [...current, ...picked]);
    // 같은 사진을 지웠다가 다시 고를 수 있게 비운다
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemovePhoto = (id: string) => {
    const target = photos.find((photo) => photo.id === id);
    if (target?.source === PHOTO_SOURCE.NEW) {
      URL.revokeObjectURL(target.previewUrl);
    }
    setPhotoNotice(null);
    setPhotos((current) => current.filter((photo) => photo.id !== id));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    // 공백만 넣으면 브라우저의 required는 통과하지만 서버는 거절한다. 보내기 전에 어느 칸인지 알려 준다
    const blankField = !authorName.trim()
      ? '이름'
      : !body.trim()
        ? '내용'
        : null;
    if (blankField) {
      setErrorMessage(`${blankField}을 입력해 주세요.`);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const fallbackError = isEditing
      ? '리뷰를 고치지 못했어요. 다시 시도해 주세요.'
      : '리뷰를 올리지 못했어요. 다시 시도해 주세요.';

    try {
      const form = new FormData();
      form.set(REVIEW_FORM_FIELD.AUTHOR_NAME, authorName);
      form.set(REVIEW_FORM_FIELD.BODY, body);
      form.set(REVIEW_FORM_FIELD.PASSWORD, password);
      if (!isEditing) form.set(REVIEW_FORM_FIELD.ENTRY_CODE, entryCode);

      // 남길 기존 사진은 id만 보내고, 새 사진은 줄여서 파일로 보낸다
      const newFiles: File[] = [];
      photos.forEach((photo) => {
        if (photo.source === PHOTO_SOURCE.SAVED) {
          form.append(REVIEW_FORM_FIELD.KEEP_PHOTO_IDS, photo.id);
        } else {
          newFiles.push(photo.file);
        }
      });
      let resized: Blob[];
      try {
        resized = await Promise.all(newFiles.map(resizePhoto));
      } catch (error) {
        setErrorMessage(
          error instanceof PhotoTooLargeError
            ? PHOTO_TOO_LARGE_ERROR
            : PHOTO_READ_ERROR,
        );
        return;
      }
      resized.forEach((blob, index) =>
        form.append(REVIEW_FORM_FIELD.PHOTOS, blob, `photo-${index + 1}.jpg`),
      );

      const rememberInputs = () => {
        if (!isEditing) {
          saveForNextTime(STORAGE_KEY.ENTRY_CODE, entryCode.trim());
        }
        saveForNextTime(STORAGE_KEY.AUTHOR_NAME, authorName.trim());
      };

      let saved: Review;
      try {
        ({ review: saved } = isEditing
          ? await api.patch<ReviewResponse>(ENDPOINT.REVIEW(review.id), form)
          : await api.post<ReviewResponse>(
              ENDPOINT.STORE_REVIEWS(storeId),
              form,
              { headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
            ));
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.code === API_ERROR_CODE.SAVED_BUT_NOT_LOADED
        ) {
          rememberInputs();
          onSavedWithoutReview();
          return;
        }
        throw error;
      }

      rememberInputs();
      onSaved(saved);
    } catch (error) {
      // 작성에서 403은 입장 코드가 틀렸다는 뜻이다. 코드가 바뀐 것일 수 있으니 기억해 둔 값을 지운다
      if (!isEditing && error instanceof ApiError && error.status === 403) {
        forgetSaved(STORAGE_KEY.ENTRY_CODE);
      }
      setErrorMessage(toErrorMessage(error, fallbackError));
    } finally {
      setIsSubmitting(false);
    }
  };

  const fieldClass =
    'focus:border-accent-600 focus:ring-accent-600/20 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-[15px] outline-none placeholder:text-[13px] placeholder:text-zinc-400 transition-colors focus:ring-2';
  const labelClass = 'block pl-1 text-sm font-semibold text-zinc-800';

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={isEditing ? '리뷰 고치기' : '리뷰 쓰기'}
      className="space-y-4 rounded-xl border border-zinc-200 p-4"
    >
      <div className="space-y-1.5">
        <label htmlFor={`${formId}-name`} className={labelClass}>
          이름
          <RequiredMark />
        </label>
        <input
          id={`${formId}-name`}
          required
          autoComplete="name"
          maxLength={REVIEW_LIMITS.AUTHOR_NAME_MAX_LENGTH}
          value={authorName}
          onChange={(event) => setAuthorName(event.target.value)}
          className={fieldClass}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`${formId}-body`} className={labelClass}>
          내용
          <RequiredMark />
        </label>
        <textarea
          id={`${formId}-body`}
          required
          rows={4}
          maxLength={REVIEW_LIMITS.BODY_MAX_LENGTH}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="뭘 먹었는지, 1만 원으로 어떻게 조합했는지 알려 주세요"
          aria-describedby={`${formId}-body-count`}
          className={`${fieldClass} resize-none`}
        />
        <p
          id={`${formId}-body-count`}
          className="pr-1 text-right text-xs text-zinc-500 tabular-nums"
        >
          {body.length}/{REVIEW_LIMITS.BODY_MAX_LENGTH}
        </p>
      </div>

      <div className="space-y-1.5">
        <p id={`${formId}-photos`} className={labelClass}>
          사진{' '}
          <span className="font-normal text-zinc-500 tabular-nums">
            ({photos.length}/{REVIEW_LIMITS.PHOTOS_MAX})
          </span>
        </p>
        <ul aria-labelledby={`${formId}-photos`} className="flex gap-2">
          {photos.map((photo, index) => (
            <li key={photo.id} className="relative size-20">
              <Image
                src={photo.previewUrl}
                alt={`고른 사진 ${index + 1}`}
                fill
                unoptimized
                className="rounded-lg object-cover"
              />
              <button
                type="button"
                onClick={() => handleRemovePhoto(photo.id)}
                aria-label={`사진 ${index + 1} 빼기`}
                className="absolute -top-1.5 -right-1.5 flex size-6 cursor-pointer items-center justify-center rounded-full bg-zinc-900 text-white"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="size-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
          {canAddPhoto && (
            <li>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="hover:border-accent-600 hover:text-accent-700 flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-zinc-300 text-xs text-zinc-500 transition-colors"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
                사진 추가
              </button>
            </li>
          )}
        </ul>
        {photoNotice && (
          <p role="alert" className="pl-1 text-xs font-medium text-red-600">
            {photoNotice}
          </p>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => handlePickPhotos(event.target.files)}
          className="hidden"
        />
      </div>

      <div className={isEditing ? undefined : 'grid grid-cols-2 gap-3'}>
        {!isEditing && (
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-code`} className={labelClass}>
              입장 코드
              <RequiredMark />
            </label>
            <input
              id={`${formId}-code`}
              required
              autoComplete="off"
              value={entryCode}
              onChange={(event) => setEntryCode(event.target.value)}
              className={fieldClass}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor={`${formId}-password`} className={labelClass}>
            비밀번호
            <RequiredMark />
          </label>
          <input
            id={`${formId}-password`}
            type="password"
            required
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            minLength={isEditing ? 1 : REVIEW_LIMITS.PASSWORD_MIN_LENGTH}
            maxLength={REVIEW_LIMITS.PASSWORD_MAX_LENGTH}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby={`${formId}-password-hint`}
            className={fieldClass}
          />
        </div>
      </div>
      <p
        id={`${formId}-password-hint`}
        className="-mt-2 pl-1 text-xs text-zinc-500"
      >
        {isEditing
          ? '리뷰를 쓸 때 정한 비밀번호를 입력해 주세요.'
          : `${REVIEW_LIMITS.PASSWORD_MIN_LENGTH}자 이상. 내 리뷰를 고치거나 지울 때 써요.`}
      </p>

      {errorMessage && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {errorMessage}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 cursor-pointer rounded-lg border border-zinc-200 py-3 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"
        >
          취소
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="bg-accent-700 hover:bg-accent-800 flex-[2] cursor-pointer rounded-lg py-3 text-sm font-semibold text-white transition-colors disabled:cursor-default disabled:opacity-60"
        >
          {isSubmitting
            ? '저장하는 중…'
            : isEditing
              ? '고친 내용 저장'
              : '리뷰 올리기'}
        </button>
      </div>
    </form>
  );
};
