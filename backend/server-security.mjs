import {createHash, timingSafeEqual} from 'node:crypto';

export function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function teacherAuthorized(request, env) {
  const secret = env.BLOCKQUEST_TEACHER_ACCESS_CODE;
  const token = request.headers.get('authorization');
  return typeof secret === 'string' && secret.length >= 24 && token?.startsWith('Bearer ') &&
    timingSafeEqual(Buffer.from(hash(token.slice(7))), Buffer.from(hash(secret)));
}
