import type { ApiErrorCode, ApiErrorResponse } from './reviews';

// 브라우저에서 우리 API를 부르는 fetch 묶음. axios 인스턴스처럼 성공하면 데이터, 실패하면 ApiError를 던진다.
// (fetch는 4xx·5xx도 성공으로 돌려주기 때문에 response.ok를 여기서 한 번에 확인한다)

const API_BASE = '/api';

// 경로 조각에 들어가는 값은 인코딩해서 넣는다
const segment = (value: string) => encodeURIComponent(value);

export const ENDPOINT = {
  STORE_REVIEWS: (storeId: string) => `/stores/${segment(storeId)}/reviews`,
  REVIEW: (reviewId: string) => `/reviews/${segment(reviewId)}`,
} as const;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: ApiErrorCode,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const DEFAULT_ERROR_MESSAGE = '잠시 문제가 생겼어요. 다시 시도해 주세요.';

type RequestOptions = {
  params?: Record<string, string>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

const request = async <T>(
  method: string,
  path: string,
  { params, headers: optionHeaders, signal }: RequestOptions = {},
  body?: BodyInit,
  bodyHeaders?: Record<string, string>,
): Promise<T> => {
  const headers = { ...optionHeaders, ...bodyHeaders };
  const query = params ? `?${new URLSearchParams(params)}` : '';
  const response = await fetch(`${API_BASE}${path}${query}`, {
    method,
    body,
    headers,
    signal,
  });
  // 본문이 없는 응답(204)이나 JSON이 아닌 응답은 null로 본다
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data as ApiErrorResponse | null;
    throw new ApiError(
      response.status,
      error?.message ?? DEFAULT_ERROR_MESSAGE,
      error?.code,
    );
  }
  return data as T;
};

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>('GET', path, options),
  post: <T>(path: string, body: FormData, options?: RequestOptions) =>
    request<T>('POST', path, options, body),
  patch: <T>(path: string, body: FormData, options?: RequestOptions) =>
    request<T>('PATCH', path, options, body),
  delete: (path: string, json?: unknown, options?: RequestOptions) =>
    request<null>(
      'DELETE',
      path,
      options,
      json === undefined ? undefined : JSON.stringify(json),
      json === undefined ? undefined : { 'Content-Type': 'application/json' },
    ),
};

// 화면에 보여 줄 오류 문장. 서버가 준 문장이 있으면 그것을, 없으면(네트워크 오류 등) 기본 문장을 쓴다
export const toErrorMessage = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;
