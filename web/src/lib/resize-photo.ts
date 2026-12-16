import { REVIEW_LIMITS } from './reviews';

const OUTPUT_TYPE = 'image/jpeg';
// 서버 한도(PHOTO_MAX_BYTES)를 넘으면 화질을 조금씩 낮춰 다시 만든다
const OUTPUT_QUALITIES = [0.85, 0.75, 0.65, 0.55] as const;

// 화질을 낮춰도 한도를 넘는 사진
export class PhotoTooLargeError extends Error {
  constructor() {
    super('photo too large');
    this.name = 'PhotoTooLargeError';
  }
}

const encode = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, OUTPUT_TYPE, quality),
  );

// 올리기 전에 브라우저에서 사진을 줄인다.
// 휴대폰 원본(수 MB)을 그대로 보내면 서버 요청 한도를 넘고 느려서, 긴 변 1280px JPEG로 다시 그린다.
// 캔버스로 다시 그리면 EXIF(촬영 위치 등)도 따라오지 않는다. 서버에서 한 번 더 지운다.
export const resizePhoto = async (file: File): Promise<Blob> => {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  const scale = Math.min(
    1,
    REVIEW_LIMITS.PHOTO_MAX_EDGE / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  for (const quality of OUTPUT_QUALITIES) {
    const blob = await encode(canvas, quality);
    if (!blob) throw new Error('encode failed');
    if (blob.size <= REVIEW_LIMITS.PHOTO_MAX_BYTES) return blob;
  }
  throw new PhotoTooLargeError();
};
