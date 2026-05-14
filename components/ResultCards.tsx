'use client'

import { useState } from 'react'
import { Download, FileText, FileSpreadsheet, File, CheckCircle2, RotateCcw } from 'lucide-react'
import { downloadTxt, downloadDocx, downloadXlsx } from '@/lib/exporter'
import type { Segment } from '@/lib/diarize'

type Fmt = 'txt' | 'docx' | 'xlsx'

const CARDS = [
  { fmt: 'txt'  as Fmt, label: 'プレーンテキスト', ext: '.txt',  Icon: FileText,        color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  { fmt: 'docx' as Fmt, label: 'Word 文書',         ext: '.docx', Icon: File,            color: 'text-brand',       bg: 'bg-brand-light border-blue-200'  },
  { fmt: 'xlsx' as Fmt, label: 'Excel スプレッド',   ext: '.xlsx', Icon: FileSpreadsheet, color: 'text-violet-700',  bg: 'bg-violet-50 border-violet-200'  },
]

interface Props { segments: Segment[]; basename: string; onReset: () => void }

export default function ResultCards({ segments, basename, onReset }: Props) {
  const [loading, setLoading] = useState<Fmt | null>(null)
  const [done,    setDone]    = useState<Set<Fmt>>(new Set())

  async function handle(fmt: Fmt) {
    if (loading) return
    setLoading(fmt)
    try {
      if (fmt === 'txt')  downloadTxt(segments, basename)
      if (fmt === 'docx') await downloadDocx(segments, basename)
      if (fmt === 'xlsx') await downloadXlsx(segments, basename)
      setDone(p => new Set([...p, fmt]))
    } finally { setLoading(null) }
  }

  const speakers = [...new Set(segments.map(s => s.speaker))]

  return (
    <div className="w-full max-w-2xl mx-auto space-y-3">
      <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-2xl px-5 py-4">
        <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
        <div>
          <p className="font-semibold text-green-800 text-sm">文字起こし完成！</p>
          <p className="text-xs text-green-700">
            {segments.length} セグメント / {speakers.length} 人の話者を検出
            （{speakers.join('・')}）
          </p>
        </div>
      </div>

      {CARDS.map(({ fmt, label, ext, Icon, color, bg }) => (
        <div key={fmt} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-4">
          <div className={`w-12 h-12 rounded-xl border flex items-center justify-center flex-shrink-0 ${bg} ${color}`}>
            <Icon className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-800">
              {label} <span className="text-xs font-mono text-slate-400">{ext}</span>
            </p>
          </div>
          <button onClick={() => handle(fmt)} disabled={!!loading}
            className={[
              'flex-shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all',
              done.has(fmt)    ? 'bg-green-50 text-green-700 border border-green-200' :
              loading === fmt  ? 'bg-blue-50 text-brand border border-blue-200 cursor-wait' :
                                 'bg-brand text-white hover:bg-brand-dark shadow-sm shadow-blue-200 active:scale-95',
            ].join(' ')}>
            {done.has(fmt)   ? <><CheckCircle2 className="w-4 h-4" />完了</> :
             loading === fmt ? <>生成中...</> :
                               <><Download className="w-4 h-4" />DL</>}
          </button>
        </div>
      ))}

      <button onClick={onReset}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-slate-200
                   text-slate-500 hover:text-slate-800 hover:border-brand text-sm font-medium transition-all mt-2">
        <RotateCcw className="w-4 h-4" /> 新しいファイルを起こす
      </button>
    </div>
  )
}