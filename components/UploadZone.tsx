'use client'

import { useRef, useState, DragEvent, ChangeEvent } from 'react'
import { UploadCloud, FileAudio, X } from 'lucide-react'

const ACCEPT_EXT = new Set(['m4a','mp3','aac','wav','mp4','avi','mov','avchd'])
const ACCEPTED   = '.m4a,.mp3,.aac,.wav,.mp4,.avi,.mov,.avchd'

function getExt(name: string)  { return name.split('.').pop()?.toLowerCase() ?? '' }
function fmtBytes(b: number)   { return b < 1_048_576 ? `${(b/1024).toFixed(1)} KB` : `${(b/1_048_576).toFixed(1)} MB` }

interface Props { onFile: (file: File) => void; disabled?: boolean }

export default function UploadZone({ onFile, disabled = false }: Props) {
  const inputRef               = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [selected, setSelected] = useState<File | null>(null)
  const [err,      setErr]      = useState('')

  function validate(f: File) {
    setErr('')
    if (!ACCEPT_EXT.has(getExt(f.name))) { setErr(`非対応の形式です（.${getExt(f.name)}）`); return false }
    if (f.size > 500 * 1024 * 1024)      { setErr('500MB 以下のファイルを選択してください');   return false }
    return true
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault(); setDragging(false)
    if (disabled) return
    const f = e.dataTransfer.files[0]
    if (f && validate(f)) setSelected(f)
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f && validate(f)) setSelected(f)
  }

  return (
    <div className="w-full max-w-2xl mx-auto">
      <div
        role="button" tabIndex={0}
        onDragOver={e => { e.preventDefault(); if (!disabled) setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !disabled && !selected && inputRef.current?.click()}
        onKeyDown={e => e.key === 'Enter' && !selected && inputRef.current?.click()}
        className={[
          'min-h-[220px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-3',
          'p-8 transition-all duration-200 cursor-pointer select-none',
          disabled  ? 'opacity-40 cursor-not-allowed border-slate-200 bg-white' :
          dragging  ? 'border-brand bg-brand-light scale-[1.01]' :
          selected  ? 'border-brand bg-brand-light cursor-default' :
                      'border-slate-300 bg-white hover:border-brand hover:bg-brand-light',
        ].join(' ')}
      >
        <input ref={inputRef} type="file" accept={ACCEPTED} className="hidden" onChange={handleChange} />
        {selected ? (
          <div className="w-full">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-blue-200 flex items-center justify-center flex-shrink-0">
                <FileAudio className="w-5 h-5 text-brand" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-800 truncate text-sm">{selected.name}</p>
                <p className="text-xs text-slate-500">{fmtBytes(selected.size)}</p>
              </div>
              <button onClick={e => { e.stopPropagation(); setSelected(null); setErr('') }}
                className="p-1.5 rounded-lg hover:bg-slate-200 transition-colors">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
          </div>
        ) : (
          <>
            <UploadCloud className={`w-10 h-10 transition-colors ${dragging ? 'text-brand' : 'text-slate-400'}`} />
            <div className="text-center">
              <p className="font-semibold text-slate-700">ここにファイルをドロップ</p>
              <p className="text-sm text-slate-500 mt-1">または <span className="text-brand underline">クリックして選択</span></p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 mt-1">
              {[...ACCEPT_EXT].map(ext => (
                <span key={ext} className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-500">.{ext}</span>
              ))}
            </div>
          </>
        )}
      </div>
      {err && <p className="mt-2 text-sm text-red-600 text-center">⚠ {err}</p>}
      {selected && !disabled && (
        <button onClick={() => onFile(selected)}
          className="mt-4 w-full py-3 rounded-xl bg-brand hover:bg-brand-dark text-white font-semibold text-base transition-all shadow-md shadow-blue-200">
          文字起こしを開始 →
        </button>
      )}
    </div>
  )
}