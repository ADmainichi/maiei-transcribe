import { NextRequest, NextResponse } from 'next/server'
import { queueJoin } from '@/lib/redis'
import { randomUUID } from 'crypto'

export async function POST(req: NextRequest) {
  const { filename } = await req.json() as { filename: string }
  const jobId    = randomUUID()
  const position = await queueJoin(jobId, filename)
  return NextResponse.json({ jobId, position })
}