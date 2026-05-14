'use client'

export type WordStamp  = { word: string; start: number; end: number }
export type DiarSegment = { start: number; end: number; speaker: string } // ④
export type Segment    = { start: number; end: number; speaker: string; text: string }

// ────────────────────────────────────────────────
// ④ pyannote 結果とのマージ（メイン話者分離）
// ────────────────────────────────────────────────

export function mergeWithDiarization(
  words:    WordStamp[],
  diarSegs: DiarSegment[],
): Segment[] {
  if (words.length === 0) return []

  const labeled = words.map(w => {
    const mid = (w.start + w.end) / 2
    const seg = diarSegs.find(s => s.start <= mid && mid <= s.end)
    const speaker = seg?.speaker ?? findNearest(mid, diarSegs)
    return { ...w, speaker }
  })

  return buildSegments(labeled)
}

function findNearest(mid: number, segs: DiarSegment[]): string {
  if (segs.length === 0) return 'Speaker_1'
  let best = segs[0], minDist = Infinity
  for (const s of segs) {
    const dist = Math.min(Math.abs(mid - s.start), Math.abs(mid - s.end))
    if (dist < minDist) { minDist = dist; best = s }
  }
  return best.speaker
}

// ────────────────────────────────────────────────
// フォールバック: ブラウザ内 VAD（HF API 失敗時）
// ────────────────────────────────────────────────

function extractFeatures(
  data: Float32Array, sr: number, startS: number, endS: number,
): { rms: number; zcr: number; f0: number } {
  const s = Math.max(0, Math.floor(startS * sr))
  const e = Math.min(data.length, Math.ceil(endS * sr))
  if (e <= s) return { rms: 0, zcr: 0, f0: 0 }
  const slice = data.slice(s, e)
  const len   = slice.length
  let sumSq = 0
  for (let i = 0; i < len; i++) sumSq += slice[i] * slice[i]
  const rms = Math.sqrt(sumSq / len)
  let zcr = 0
  for (let i = 1; i < len; i++) {
    if ((slice[i - 1] >= 0) !== (slice[i] >= 0)) zcr++
  }
  zcr /= len
  let f0 = 0
  if (rms > 0.005) {
    const minLag = Math.floor(sr / 400)
    const maxLag = Math.floor(sr / 60)
    let bestR = -1, bestLag = minLag
    for (let lag = minLag; lag <= Math.min(maxLag, len / 2); lag++) {
      let r = 0
      for (let i = 0; i < len - lag; i++) r += slice[i] * slice[i + lag]
      if (r > bestR) { bestR = r; bestLag = lag }
    }
    f0 = sr / bestLag
  }
  return { rms, zcr, f0 }
}

function kMeans1D(values: number[], k: number, iters = 20): number[] {
  if (k <= 1) return new Array(values.length).fill(0)
  const sorted  = [...values].sort((a, b) => a - b)
  let centroids = Array.from({ length: k }, (_, i) =>
    sorted[Math.floor((i * sorted.length) / k)],
  )
  let assignments = new Array(values.length).fill(0)
  for (let it = 0; it < iters; it++) {
    assignments = values.map(v => {
      let best = 0, bestDist = Infinity
      centroids.forEach((c, ci) => {
        const d = Math.abs(v - c)
        if (d < bestDist) { bestDist = d; best = ci }
      })
      return best
    })
    const newC = centroids.map((_, ci) => {
      const m = values.filter((_, i) => assignments[i] === ci)
      return m.length > 0 ? m.reduce((a, b) => a + b, 0) / m.length : centroids[ci]
    })
    if (newC.every((v, i) => Math.abs(v - centroids[i]) < 0.001)) break
    centroids = newC
  }
  const order = centroids.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v).map(x => x.i)
  const remap: Record<number, number> = {}
  order.forEach((orig, rank) => { remap[orig] = rank })
  return assignments.map(a => remap[a])
}

export async function diarize(
  words:       WordStamp[],
  buffer:      AudioBuffer,
  numSpeakers: number = 2,
): Promise<Segment[]> {
  const data  = buffer.getChannelData(0)
  const sr    = buffer.sampleRate
  const feats = words.map(w => extractFeatures(data, sr, w.start, w.end))
  const f0s   = feats.map(f => f.f0)
  const voiced  = f0s.filter(v => v > 0)
  const meanF0  = voiced.length > 0 ? voiced.reduce((a, b) => a + b, 0) / voiced.length : 150
  const normF0  = f0s.map(v => (v > 0 ? v : meanF0))
  const clusters = kMeans1D(normF0, Math.min(numSpeakers, 4))
  const labeled  = words.map((w, i) => ({ ...w, speaker: `Speaker_${clusters[i] + 1}` }))
  return buildSegments(labeled)
}

// ────────────────────────────────────────────────
// 共通: 単語列 → セグメント統合
// ────────────────────────────────────────────────

function buildSegments(
  words: (WordStamp & { speaker: string })[],
): Segment[] {
  if (words.length === 0) return []
  const segments: Segment[] = []
  let cur: Segment = {
    start: words[0].start, end: words[0].end,
    speaker: words[0].speaker, text: words[0].word,
  }
  for (let i = 1; i < words.length; i++) {
    const w = words[i]
    if (w.speaker === cur.speaker && w.start - cur.end < 2.0) {
      cur.text += w.word; cur.end = w.end
    } else {
      segments.push(cur)
      cur = { start: w.start, end: w.end, speaker: w.speaker, text: w.word }
    }
  }
  segments.push(cur)
  return segments
}