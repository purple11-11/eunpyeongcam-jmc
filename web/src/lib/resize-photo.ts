import { REVIEW_LIMITS } from './reviews';

const OUTPUT_TYPE = 'image/jpeg';
const OUTPUT_QUALITY = 0.85;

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

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, OUTPUT_TYPE, OUTPUT_QUALITY),
  );
  if (!blob) throw new Error('encode failed');
  return blob;
};
