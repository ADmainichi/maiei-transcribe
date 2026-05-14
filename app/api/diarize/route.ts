import { NextRequest, NextResponse } from 'next/server'

export const maxDuration = 60

const HF_URL =
  'https://api-inference.huggingface.co/models/pyannote/speaker-diarization-3.1'

export async function POST(req: NextRequest) {
  if (!process.env.HF_TOKEN) {
    return NextResponse.json({ error: 'HF_TOKEN not configured' }, { status: 501 })
  }

  const formData = await req.formData()
  const audio    = formData.get('audio') as Blob | null
  if (!audio) return NextResponse.json({ error: 'No audio' }, { status: 400 })

  const hfRes = await fetch(HF_URL, {
    method:  'POST',
    headers: {
      Authorization:  `Bearer ${process.env.HF_TOKEN}`,
      'Content-Type': 'audio/mpeg',
    },
    body: audio,
  })

  // 503 = モデルがロード中（コールドスタート）
  if (hfRes.status === 503) {
    return NextResponse.json(
      { error: 'model_loading', retryAfter: 35 },
      { status: 503 },
    )
  }

  if (!hfRes.ok) {
    const err = await hfRes.text()
    return NextResponse.json({ error: `HF API: ${err}` }, { status: 502 })
  }

  const raw      = await hfRes.text()
  const segments = parseHFResponse(raw)
  return NextResponse.json({ segments })
}

// HuggingFace は JSON または RTTM テキストを返す
function parseHFResponse(raw: string): { start: number; end: number; speaker: string }[] {
  // JSON 形式を試みる
  try {
    const json = JSON.parse(raw) as Array<{
      timestamp: [number, number]; label: string
    }>
    return json.map(item => ({
      start:   item.timestamp[0],
      end:     item.timestamp[1],
      speaker: normalizeLabel(item.label),
    }))
  } catch {
    // RTTM 形式: "SPEAKER <file> 1 <start> <dur> <NA> <NA> <label> <NA> <NA>"
    return raw
      .split('\n')
      .filter(l => l.trimStart().startsWith('SPEAKER'))
      .map(l => {
        const p = l.trim().split(/\s+/)
        const start = parseFloat(p[3])
        const dur   = parseFloat(p[4])
        return { start, end: start + dur, speaker: normalizeLabel(p[7]) }
      })
      .filter(s => !isNaN(s.start) && !isNaN(s.end))
  }
}

function normalizeLabel(label: string): string {
  // "SPEAKER_00" → "Speaker_1"
  const m = label.match(/(\d+)$/)
  return m ? `Speaker_${parseInt(m[1]) + 1}` : label
}