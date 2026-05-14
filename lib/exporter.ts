'use client'

import type { Segment } from './diarize'

function fmt(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
}

function trigger(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a   = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a); a.click()
  document.body.removeChild(a); URL.revokeObjectURL(url)
}

export function downloadTxt(segments: Segment[], base: string) {
  const lines = segments.map(
    s => `[${fmt(s.start)} → ${fmt(s.end)}] ${s.speaker}: ${s.text.trim()}`
  )
  trigger(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), `${base}.txt`)
}

export async function downloadDocx(segments: Segment[], base: string) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx')
  const COLORS: Record<string, string> = {
    Speaker_1: '2563EB', Speaker_2: 'DC2626', Speaker_3: '16A34A', Speaker_4: 'D97706',
  }
  let prevSpeaker = ''
  const children = segments.flatMap(s => {
    const color  = COLORS[s.speaker] ?? '374151'
    const blocks = []
    if (s.speaker !== prevSpeaker) {
      blocks.push(new Paragraph({
        heading: HeadingLevel.HEADING_3,
        children: [
          new TextRun({ text: `▌ ${s.speaker}`, bold: true, color }),
          new TextRun({ text: `  ${fmt(s.start)}`, color: '9CA3AF', size: 18 }),
        ],
      }))
      prevSpeaker = s.speaker
    }
    blocks.push(new Paragraph({
      children: [new TextRun({ text: s.text.trim(), size: 22 })],
      indent: { left: 360 },
      spacing: { after: 60 },
    }))
    return blocks
  })
  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({
          heading: HeadingLevel.TITLE,
          children: [new TextRun({ text: '毎映AD専用 文字起こし', bold: true, color: '2563EB' })],
        }),
        ...children,
      ],
    }],
  })
  trigger(await Packer.toBlob(doc), `${base}.docx`)
}

export async function downloadXlsx(segments: Segment[], base: string) {
  const XLSX = await import('xlsx')
  const rows = [
    ['開始時刻', '終了時刻', '話者', 'テキスト'],
    ...segments.map(s => [fmt(s.start), fmt(s.end), s.speaker, s.text.trim()]),
  ]
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = [{ wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 80 }]
  XLSX.utils.book_append_sheet(wb, ws, '文字起こし')
  XLSX.writeFile(wb, `${base}.xlsx`)
}