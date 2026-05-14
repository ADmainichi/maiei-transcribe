import { NextRequest, NextResponse } from 'next/server'
import { releaseLock, queueLeave } from '@/lib/redis'

export async function POST(req: NextRequest) {
  const { jobId } = await req.json() as { jobId: string }
  if (!jobId) return NextResponse.json({ error: 'jobId required' }, { status: 400 })

  // ロック保持中なら解放、待機列にいれば削除
  await Promise.all([releaseLock(jobId), queueLeave(jobId)])
  return NextResponse.json({ ok: true })
}