'use client';

import Image from 'next/image';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { ApiError, ENDPOINT, api, toErrorMessage } from '@/lib/api';
import { releaseFocus } from '@/lib/focus';
import { ButtonLabel } from './button-label';
import { PhotoTooLargeError, resizePhoto } from '@/lib/resize-photo';
import {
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
  // 있으면 수정 모드: 기존 내용으로 채우고, 등록 코드 대신 비밀번호로 확인한다
  review?: Review;
  onSaved: (review: Review) => void;
  onCancel: () => void;
};

// 리뷰를 올리면 등록 코드와 이름을 이 기기에 기억해, 다음에 쓸 때 다시 입력하지 않게 한다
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

// 글자 칸. 값과 오류 문구의 키, 화면 id 끝부분으로 쓴다 (순서 = 화면 순서)
const FIELD = {
  NAME: 'name',
  BODY: 'body',
  CODE: 'code',
  PASSWORD: 'password',
} as const;
type Field = (typeof FIELD)[keyof typeof FIELD];
type FieldValues = Record<Field, string>;
type FieldErrors = Partial<Record<Field, string>>;

// 보내기 전 확인. 공백만 넣은 것도 빈 칸으로 본다 (서버도 거절한다)
const validate = (values: FieldValues, isEditing: boolean): FieldErrors => {
  const errors: FieldErrors = {};
  if (!values.name.trim()) errors.name = '이름을 입력해 주세요.';
  if (!values.body.trim()) errors.body = '내용을 입력해 주세요.';
  if (!isEditing && !values.code.trim()) {
    errors.code = '등록 코드를 입력해 주세요.';
  }
  if (!values.password) {
    errors.password = '비밀번호를 입력해 주세요.';
  } else if (
    !isEditing &&
    values.password.length < REVIEW_LIMITS.PASSWORD_MIN_LENGTH
  ) {
    errors.password = `비밀번호는 ${REVIEW_LIMITS.PASSWORD_MIN_LENGTH}자 이상이에요.`;
  }
  return errors;
};

// 칸 아래 오류 문구. 브라우저 기본 말풍선은 모바일에서 키보드에 가려서 직접 보여 준다
const FieldError = ({ id, message }: { id: string; message?: string }) =>
  message ? (
    <p id={id} className="pl-1 text-xs font-medium text-red-600">
      {message}
    </p>
  ) : null;

export const ReviewForm = ({
  storeId,
  review,
  onSaved,
  onCancel,
}: ReviewFormProps) => {
  const isEditing = review !== undefined;
  const formId = useId();
  // 작성 폼을 열 때 한 번 만든다. 응답이 끊겨 다시 눌러도 같은 값을 보내서 리뷰가 두 번 생기지 않는다
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState<FieldValues>(() => ({
    name: review?.authorName ?? readSaved(STORAGE_KEY.AUTHOR_NAME),
    body: review?.body ?? '',
    code: readSaved(STORAGE_KEY.ENTRY_CODE),
    password: '',
  }));
  const [errors, setErrors] = useState<FieldErrors>({});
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

    const nextErrors = validate(values, isEditing);
    setErrors(nextErrors);
    const firstInvalid = Object.values(FIELD).find(
      (field) => nextErrors[field],
    );
    if (firstInvalid) {
      // 첫 번째 잘못된 칸으로 커서를 옮긴다 (모바일에서는 바텀시트가 이때 펼쳐진다)
      document.getElementById(fieldId(firstInvalid))?.focus();
      return;
    }

    releaseFocus();
    setIsSubmitting(true);
    setErrorMessage(null);

    const fallbackError = isEditing
      ? '리뷰를 고치지 못했어요. 다시 시도해 주세요.'
      : '리뷰를 올리지 못했어요. 다시 시도해 주세요.';

    try {
      const form = new FormData();
      form.set(REVIEW_FORM_FIELD.AUTHOR_NAME, values.name);
      form.set(REVIEW_FORM_FIELD.BODY, values.body);
      form.set(REVIEW_FORM_FIELD.PASSWORD, values.password);
      if (!isEditing) form.set(REVIEW_FORM_FIELD.ENTRY_CODE, values.code);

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

      // 작성은 Idempotency-Key를 같이 보낸다. 응답이 끊겨 다시 눌러도 처음 만든 리뷰가 돌아온다
      const { review: saved } = isEditing
        ? await api.patch<ReviewResponse>(ENDPOINT.REVIEW(review.id), form)
        : await api.post<ReviewResponse>(
            ENDPOINT.STORE_REVIEWS(storeId),
            form,
            { headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
          );

      if (!isEditing) {
        saveForNextTime(STORAGE_KEY.ENTRY_CODE, values.code.trim());
      }
      saveForNextTime(STORAGE_KEY.AUTHOR_NAME, values.name.trim());
      onSaved(saved);
    } catch (error) {
      // 작성에서 403은 등록 코드가 틀렸다는 뜻이다. 코드가 바뀐 것일 수 있으니 기억해 둔 값을 지운다
      if (!isEditing && error instanceof ApiError && error.status === 403) {
        forgetSaved(STORAGE_KEY.ENTRY_CODE);
      }
      setErrorMessage(toErrorMessage(error, fallbackError));
    } finally {
      setIsSubmitting(false);
    }
  };

  const fieldId = (field: Field) => `${formId}-${field}`;
  const errorId = (field: Field) => `${formId}-${field}-error`;

  // 글자 칸 하나에 필요한 id·값·변경 처리·오류 연결을 묶는다 (describedBy: 오류 말고 더 읽어 줄 설명)
  const fieldProps = (field: Field, describedBy?: string) => ({
    id: fieldId(field),
    value: values[field],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { value } = event.target;
      setValues((current) => ({ ...current, [field]: value }));
      setErrors((current) => ({ ...current, [field]: undefined }));
    },
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby':
      [errors[field] && errorId(field), describedBy]
        .filter(Boolean)
        .join(' ') || undefined,
  });

  const fieldClass =
    'focus:border-accent-600 focus:ring-accent-600/20 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-[15px] outline-none placeholder:text-[13px] placeholder:text-zinc-400 transition-colors focus:ring-2 aria-invalid:border-red-500 aria-invalid:focus:ring-red-500/20';
  const labelClass = 'block pl-1 text-sm font-semibold text-zinc-800';

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label={isEditing ? '리뷰 고치기' : '리뷰 쓰기'}
      className="space-y-4 rounded-xl border border-zinc-200 p-4"
    >
      <div className="space-y-1.5">
        <label htmlFor={fieldId(FIELD.NAME)} className={labelClass}>
          이름
          <RequiredMark />
        </label>
        <input
          {...fieldProps(FIELD.NAME)}
          required
          autoComplete="name"
          maxLength={REVIEW_LIMITS.AUTHOR_NAME_MAX_LENGTH}
          className={fieldClass}
        />
        <FieldError id={errorId(FIELD.NAME)} message={errors.name} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor={fieldId(FIELD.BODY)} className={labelClass}>
          내용
          <RequiredMark />
        </label>
        <textarea
          {...fieldProps(FIELD.BODY, `${formId}-body-count`)}
          required
          rows={4}
          maxLength={REVIEW_LIMITS.BODY_MAX_LENGTH}
          placeholder="뭘 먹었는지, 1만 원 식권 어떻게 사용했는지 알려 주세요."
          className={`${fieldClass} resize-none`}
        />
        <div className="flex items-start justify-between gap-2">
          <FieldError id={errorId(FIELD.BODY)} message={errors.body} />
          <p
            id={`${formId}-body-count`}
            className="ml-auto pr-1 text-xs text-zinc-500 tabular-nums"
          >
            {values.body.length}/{REVIEW_LIMITS.BODY_MAX_LENGTH}
          </p>
        </div>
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
            <label htmlFor={fieldId(FIELD.CODE)} className={labelClass}>
              등록 코드
              <RequiredMark />
            </label>
            <input
              {...fieldProps(FIELD.CODE)}
              required
              autoComplete="off"
              className={fieldClass}
            />
            <FieldError id={errorId(FIELD.CODE)} message={errors.code} />
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor={fieldId(FIELD.PASSWORD)} className={labelClass}>
            비밀번호
            <RequiredMark />
          </label>
          <input
            {...fieldProps(FIELD.PASSWORD, `${formId}-password-hint`)}
            type="password"
            required
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            maxLength={REVIEW_LIMITS.PASSWORD_MAX_LENGTH}
            className={fieldClass}
          />
          <FieldError id={errorId(FIELD.PASSWORD)} message={errors.password} />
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
          className="bg-accent-700 hover:bg-accent-800 relative flex-2 cursor-pointer rounded-lg py-3 text-sm font-semibold text-white transition-colors disabled:cursor-default"
        >
          <ButtonLabel loading={isSubmitting}>
            {isEditing ? '저장' : '등록'}
          </ButtonLabel>
        </button>
      </div>
    </form>
  );
};
