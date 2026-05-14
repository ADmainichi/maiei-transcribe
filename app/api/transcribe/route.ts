import { NextRequest, NextResponse } from 'next/server'
import { holdsLock, tryAcquireLock, releaseLock, queueStatus } from '@/lib/redis'

export const maxDuration = 60
const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'

export async function POST(req: NextRequest) {
  const formData    = await req.formData()
  const jobId       = formData.get('jobId')       as string
  const isLastChunk = formData.get('isLastChunk') === 'true'
  const offsetSec   = parseFloat(formData.get('offsetSeconds') as string ?? '0')
  const audioBlob   = formData.get('audio')       as Blob | null

  if (!jobId || !audioBlob) {
    return NextResponse.json({ error: 'Missing jobId or audio' }, { status: 400 })
  }

  // ロック確認・取得
  let hasLock = await holdsLock(jobId)
  if (!hasLock) {
    const status = await queueStatus(jobId)
    if (!status.canStart) {
      return NextResponse.json(
        { error: 'Not your turn', position: status.position },
        { status: 423 },
      )
    }
    hasLock = await tryAcquireLock(jobId)
    if (!hasLock) {
      return NextResponse.json({ error: 'Lock contention' }, { status: 423 })
    }
  }

  try {
    const groqForm = new FormData()
    groqForm.append('file', audioBlob, 'chunk.mp3')
    groqForm.append('model', 'whisper-large-v3-turbo')
    groqForm.append('response_format', 'verbose_json')
    groqForm.append('timestamp_granularities[]', 'word')
    groqForm.append('timestamp_granularities[]', 'segment')

    const groqRes = await fetch(GROQ_URL, {
      method:  'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body:    groqForm,
    })

    if (!groqRes.ok) {
      if (isLastChunk) await releaseLock(jobId)
      const err = await groqRes.text()
      return NextResponse.json({ error: `Groq: ${err}` }, { status: 502 })
    }

    const data = await groqRes.json() as {
      words?: { word: string; start: number; end: number }[]
    }
    const words = (data.words ?? []).map(w => ({
      word: w.word, start: w.start + offsetSec, end: w.end + offsetSec,
    }))

    if (isLastChunk) await releaseLock(jobId)
    return NextResponse.json({ words })

  } catch (err) {
    if (isLastChunk) await releaseLock(jobId)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}