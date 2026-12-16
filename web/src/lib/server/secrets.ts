import 'server-only';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const SCHEME = 'scrypt';
const SALT_BYTES = 16;
const KEY_BYTES = 64;

const scryptAsync = (password: string, salt: Buffer, keyLength: number) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

// 삭제 비밀번호는 원문 대신 "scrypt$소금$해시" 형태로 저장한다.
// 소금(salt)을 비밀번호마다 새로 만들어서, 같은 비밀번호도 저장값이 매번 달라진다.
export const hashPassword = async (password: string) => {
  const salt = randomBytes(SALT_BYTES);
  const key = await scryptAsync(password, salt, KEY_BYTES);
  return `${SCHEME}$${salt.toString('base64')}$${key.toString('base64')}`;
};

export const verifyPassword = async (password: string, stored: string) => {
  const [scheme, salt, key] = stored.split('$');
  if (scheme !== SCHEME || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await scryptAsync(
    password,
    Buffer.from(salt, 'base64'),
    expected.length,
  );
  // 비교 시간이 내용과 상관없이 같아서, 응답 시간으로 정답을 추측할 수 없다
  return timingSafeEqual(actual, expected);
};

const sha256 = (value: string) => createHash('sha256').update(value).digest();

// 입장 코드처럼 길이가 다를 수 있는 두 값을 시간 차 없이 비교한다
export const isSameSecret = (input: string, secret: string) =>
  timingSafeEqual(sha256(input), sha256(secret));
