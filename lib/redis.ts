import { Redis } from '@upstash/redis'

export const redis = new Redis({
  url:   process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
})

const K = {
  LOCK:       'q:lock',
  LOCK_START: 'q:lock:start',
  WAITLIST:   'q:waitlist',
  TIMINGS:    'q:timings',
  job: (id: string) => `q:job:${id}`,
} as const

const LOCK_TTL = 600

export type QueueInfo = {
  position:      number
  estimatedWait: number
  canStart:      boolean
}

export async function queueJoin(jobId: string, filename: string): Promise<number> {
  const score = Date.now()
  await Promise.all([
    redis.zadd(K.WAITLIST, { score, member: jobId }),
    redis.set(K.job(jobId), { filename, createdAt: score }, { ex: 86400 }),
  ])
  const rank = await redis.zrank(K.WAITLIST, jobId)
  return (rank ?? 0) + 1
}

export async function queueStatus(jobId: string): Promise<QueueInfo> {
  const [activeLock, rank, rawTimings] = await Promise.all([
    redis.get<string>(K.LOCK),
    redis.zrank(K.WAITLIST, jobId),
    redis.lrange(K.TIMINGS, 0, 9),
  ])
  const timings   = (rawTimings as number[]).map(Number).filter(n => !isNaN(n))
  const avgSec    = timings.length > 0
    ? timings.reduce((a, b) => a + b, 0) / timings.length
    : 120
  if (activeLock === jobId) return { position: 0, estimatedWait: 0, canStart: false }
  if (rank === null)        return { position: -1, estimatedWait: 0, canStart: false }
  const activeCount = activeLock !== null ? 1 : 0
  const jobsAhead   = rank + activeCount
  return {
    position:      jobsAhead + 1,
    estimatedWait: jobsAhead * avgSec,
    canStart:      rank === 0 && activeLock === null,
  }
}

export async function tryAcquireLock(jobId: string): Promise<boolean> {
  const result = await redis.set(K.LOCK, jobId, { nx: true, ex: LOCK_TTL })
  if (result !== 'OK') return false
  await Promise.all([
    redis.zrem(K.WAITLIST, jobId),
    redis.set(K.LOCK_START, Date.now(), { ex: LOCK_TTL }),
  ])
  return true
}

export async function holdsLock(jobId: string): Promise<boolean> {
  const active = await redis.get<string>(K.LOCK)
  return active === jobId
}

export async function releaseLock(jobId: string): Promise<void> {
  const [active, startMs] = await Promise.all([
    redis.get<string>(K.LOCK),
    redis.get<number>(K.LOCK_START),
  ])
  if (active !== jobId) return
  if (startMs) {
    const dur = (Date.now() - Number(startMs)) / 1000
    await redis.lpush(K.TIMINGS, dur)
    await redis.ltrim(K.TIMINGS, 0, 9)
  }
  await Promise.all([
    redis.del(K.LOCK),
    redis.del(K.LOCK_START),
    redis.del(K.job(jobId)),
  ])
}

// ⑥ キャンセル用: 待機列からも除去
export async function queueLeave(jobId: string): Promise<void> {
  await Promise.all([
    redis.zrem(K.WAITLIST, jobId),
    redis.del(K.job(jobId)),
  ])
}