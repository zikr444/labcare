import { useState, useEffect, useRef } from 'react'
import { units } from './domain.mjs'
import { Printer, Maximize2, X } from 'lucide-react'
let qrModulePromise
const qrCache = new Map()

function loadQR() {
  qrModulePromise ??= import('qrcode').then((m) => m.default)
  return qrModulePromise
}

export function QR({ pc }) {
  const [origin, setOrigin] = useState('')
  const href = origin ? origin + '/#pc=' + pc : '/#pc=' + pc
  const [src, set] = useState(() => (origin ? qrCache.get(origin + '/#pc=' + pc) || '' : ''))

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    if (!origin) return
    const target = origin + '/#pc=' + pc
    const cached = qrCache.get(target)
    if (cached) {
      set(cached)
      return
    }
    let live = true
    loadQR()
      .then((QRCode) => QRCode.toString(target, { type: 'svg', margin: 3, errorCorrectionLevel: 'M' }))
      .then((svg) => {
        const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
        qrCache.set(target, url)
        if (live) set(url)
      })
      .catch(() => {
        if (live) set('failed')
      })
    return () => {
      live = false
    }
  }, [origin, pc])
  return (
    <div className="qr">
      {src && src !== 'failed' ? (
        <img src={src} alt={'QR ' + pc} width={240} height={240} decoding="async" />
      ) : (
        <p>{src ? 'QR tidak tersedia' : 'Menyiapkan…'}</p>
      )}
      <a href={href}>{pc}</a>
      <small>LabCare · Polimedia Medan</small>
    </div>
  )
}
export function Stickers() {
  const [pc, set] = useState('')
  return (
    <section>
      <div className="row noPrint">
        <select value={pc} aria-label="Cetak unit" onChange={(e) => set(e.target.value)}>
          <option value="">Semua komputer</option>
          {units.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        <button className="primary" onClick={() => window.print()}>
          <Printer />
          Cetak stiker
        </button>
      </div>
      <div className="stickers">
        {(pc ? [pc] : units).map((u) => (
          <QR pc={u} key={u} />
        ))}
      </div>
    </section>
  )
}
const tips = [
  'Simpan salinan dokumen yang sedang dikerjakan.',
  'Buka Task Manager dengan Ctrl + Shift + Esc. Periksa pemakaian CPU dan memori.',
  'Tutup tab dan aplikasi milikmu yang tidak digunakan.',
  'Periksa ruang kosong drive C di File Explorer.',
  'Buka kembali aplikasi dan coba pekerjaan yang sama.',
]
export function Guide({ selected, select, report }) {
  const [record, set] = useState({})
  const done = record[selected] || []
  return (
    <div className="split">
      <section className="panel">
        {tips.map((tip, i) => (
          <label className="step" key={i}>
            <input
              type="checkbox"
              checked={done.includes(i)}
              onChange={(e) =>
                set({
                  ...record,
                  [selected]: e.target.checked ? [...done, i] : done.filter((n) => n !== i),
                })
              }
            />
            {tip}
          </label>
        ))}
      </section>
      <aside className="panel stack">
        <label>
          Komputer
          <select value={selected} onChange={(e) => select(e.target.value)}>
            {units.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
        <strong>{done.length} dari 5 langkah</strong>
        <progress max={5} value={done.length} />
        <button className="primary" onClick={() => report(selected, 2)}>
          Masih lambat, laporkan
        </button>
        <button onClick={() => (location.hash = 'denah')}>Kembali ke denah</button>
      </aside>
    </div>
  )
}
const colors = [
  '#ff0000',
  '#00ff00',
  '#0000ff',
  '#ffffff',
  '#000000',
  '#00ffff',
  '#ff00ff',
  '#ffff00',
]
const labels = ['Merah', 'Hijau', 'Biru', 'Putih', 'Hitam', 'Cyan', 'Magenta', 'Kuning']
export function Screen({ report }) {
  const [mode, set] = useState(0),
    [solid, choose] = useState(0),
    ref = useRef(null)
  const view = (
    <div className="testArea">
      {mode === 0 ? (
        <button
          aria-label="Ganti warna"
          style={{ background: colors[solid] }}
          onClick={() => choose((solid + 1) % 8)}
        />
      ) : mode === 2 ? (
        <div className="sharp">Lab Desain Grafis · 0123456789</div>
      ) : (
        (mode === 1
          ? Array.from(
              { length: 16 },
              (_, i) => 'rgb(' + i * 17 + ' ' + i * 17 + ' ' + i * 17 + ')',
            )
          : ['#00AEEF', '#EC008C', '#FFF200', '#1A1A1A']
        ).map((c) => (
          <div key={c} style={{ background: c }}>
            {mode === 3 && <b>{c}</b>}
          </div>
        ))
      )}
    </div>
  )
  return (
    <section className="panel stack">
      <div className="row">
        <div className="tabs">
          {['Warna solid', 'Gradasi', 'Ketajaman', 'Referensi cetak'].map((m, i) => (
            <button key={m} onClick={() => set(i)} aria-pressed={mode === i}>
              {m}
            </button>
          ))}
        </div>
        <button
          onClick={() => {
            ref.current.showModal()
            document.documentElement.requestFullscreen?.().catch(() => {})
          }}
        >
          <Maximize2 />
          Layar penuh
        </button>
      </div>
      {view}
      {mode === 0 && (
        <div className="tabs">
          {labels.map((l, i) => (
            <button key={l} onClick={() => choose(i)} aria-pressed={solid === i}>
              {l}
            </button>
          ))}
        </div>
      )}
      <div className="row">
        <p>
          {
            [
              'Ketuk bidang warna untuk memeriksa piksel mati.',
              'Periksa apakah 16 tingkat abu-abu terlihat terpisah.',
              'Periksa garis dan teks pada zoom 100%.',
              'Warna ini hanya referensi visual. Cetak memerlukan kalibrasi.',
            ][mode]
          }
        </p>
        <button onClick={report}>Laporkan masalah</button>
      </div>
      <dialog
        ref={ref}
        className="full"
        onClose={() => {
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
        }}
      >
        {view}
        <button className="exit" onClick={() => ref.current.close()} aria-label="Tutup">
          <X />
        </button>
      </dialog>
    </section>
  )
}
