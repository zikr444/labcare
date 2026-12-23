'use client'
import { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react'
import dynamic from 'next/dynamic'
import {
  Grid2X2,
  ClipboardList,
  Monitor,
  Activity,
  ScanLine,
  History,
  LogOut,
  RotateCw,
  Plus,
  X,
  Check,
  TriangleAlert,
  Wrench,
  Search,
} from 'lucide-react'
import {
  units,
  kinds,
  conditions,
  condition,
  stages,
  stamp,
  number,
  levels,
  priorities,
  csv,
} from './domain.mjs'
import { Auth, Secret, Logo, preview } from './Auth'

const ToolsFallback = () => <div className="panel empty">Memuat fitur…</div>
const Guide = dynamic(() => import('./Tools').then((m) => m.Guide), {
  loading: ToolsFallback,
})
const Screen = dynamic(() => import('./Tools').then((m) => m.Screen), {
  loading: ToolsFallback,
})
const Stickers = dynamic(() => import('./Tools').then((m) => m.Stickers), {
  loading: ToolsFallback,
})
const QR = dynamic(() => import('./Tools').then((m) => m.QR), {
  loading: () => <p className="muted">Menyiapkan QR…</p>,
})

const navStudent = [
  ['denah', 'Denah lab', Grid2X2],
  ['laporan', 'Laporan saya', ClipboardList],
  ['monitor', 'Tes monitor', Monitor],
  ['p3k', 'PC lambat', Activity],
]
const navStaff = [
  ['antrean', 'Antrean', ClipboardList],
  ['perangkat', 'Perangkat', Grid2X2],
  ['stiker', 'Stiker QR', ScanLine],
  ['audit', 'Audit', History],
]

async function api(action, data = {}) {
  if (preview) return (await import('./preview.mjs')).simulate(action, data)
  const res = await fetch('/api/lab', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-LabCare': '1' },
    body: JSON.stringify({ ...data, action }),
    cache: 'no-store',
  })
  const value = await res.json()
  if (!res.ok)
    throw Object.assign(new Error(value.error || 'Permintaan gagal.'), { status: res.status })
  return value
}
function route(staff) {
  const list = staff ? navStaff : navStudent
  if (typeof location === 'undefined') return list[0][0]
  return list.find((x) => x[0] === location.hash.slice(1))?.[0] || list[0][0]
}
function Modal({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-labelledby="modalTitle">
      <div className="row">
        <h2 id="modalTitle">{title}</h2>
        <button aria-label="Tutup" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function LabCareClient({ initialData = null }) {
  const [data, set] = useState(initialData),
    [busy, wait] = useState(false)
  const [error, fail] = useState(''),
    [code, save] = useState(''),
    [popup, show] = useState(null),
    [tab, open] = useState(() =>
      initialData?.profile?.role === 'teknisi' ? 'antrean' : 'denah',
    )
  const [notice, say] = useState(''),
    [selected, select] = useState(units[0]),
    seq = useRef(0),
    busyRef = useRef(false),
    popupRef = useRef(null),
    dataRef = useRef(initialData),
    lastSyncRef = useRef(Date.now())

  busyRef.current = busy
  popupRef.current = popup
  dataRef.current = data

  const profile = data?.profile,
    tech = profile?.role === 'teknisi'
  const nav = tech ? navStaff : navStudent

  function modal(next) {
    fail('')
    show(next)
  }
  function jump(id) {
    modal(null)
    open(id)
    location.hash = id
    window.scrollTo(0, 0)
  }
  function reset() {
    set(null)
    show(null)
    save('')
    open('denah')
    say('')
    select(units[0])
  }
  function enter(d) {
    const isTech = d.profile.role === 'teknisi'
    open(route(isTech))
    const pc = new URLSearchParams(location.hash.slice(1)).get('pc')
    if (!isTech && units.includes(pc)) {
      select(pc)
      show({ type: 'report', pc })
      history.replaceState(null, '', '#denah')
    }
  }
  async function request(action, input = {}) {
    const background = ['poll', 'init'].includes(action)
    if (busyRef.current && action !== 'init') return
    const id = ++seq.current
    if (!background) {
      fail('')
      wait(true)
    }
    try {
      const d = await api(action === 'init' ? 'state' : action, input)
      if (seq.current !== id) return
      lastSyncRef.current = Date.now()
      if (
        !preview &&
        ['login', 'logout', 'password', 'recover'].includes(action) &&
        window.BroadcastChannel
      ) {
        const channel = new BroadcastChannel('labcare-auth')
        channel.postMessage('changed')
        channel.close()
      }
      if (d.code) {
        reset()
        save(d.code)
        return
      }
      if (action === 'logout') {
        reset()
        history.replaceState(null, '', location.pathname)
        return
      }
      set(d)
      if (action === 'init' || action === 'login') enter(d)
      if (action === 'report') {
        jump('laporan')
        say(number(d.tickets[0].id) + ' berhasil dikirim.')
      }
      if (action === 'service') {
        modal(null)
        say('Tiket berhasil diperbarui.')
      }
      if (action === 'state') say('Data sudah diperbarui.')
    } catch (e) {
      if (id !== seq.current) return
      if (e.status === 401 && action !== 'login') {
        if (dataRef.current) reset()
        if (action !== 'init') fail(e.message)
      } else if (action === 'poll') say('Sinkronisasi gagal. Periksa jaringan.')
      else if (action !== 'init')
        fail(e instanceof TypeError ? 'Tidak dapat menghubungi server. Coba lagi.' : e.message)
    } finally {
      if (seq.current === id) {
        wait(false)
      }
    }
  }
  useEffect(() => {
    if (initialData) enter(initialData)
    else request('init')
    if (preview || !window.BroadcastChannel) return
    const channel = new BroadcastChannel('labcare-auth')
    channel.onmessage = () => location.reload()
    return () => channel.close()
  }, [])
  useEffect(() => {
    if (!profile || preview) return
    // Periodic reads must not extend a session left unattended in the lab.
    const timer = setTimeout(() => request('state'), 30 * 60 * 1000 + 1000)
    return () => clearTimeout(timer)
  }, [profile?.username, busy])

  useEffect(() => {
    if (!profile) return
    function change() {
      modal(null)
      if (dataRef.current) enter(dataRef.current)
    }
    function syncIfVisible() {
      if (!document.hidden && !busyRef.current && !popupRef.current) {
        if (Date.now() - lastSyncRef.current >= 25000) request('poll')
      }
    }
    window.addEventListener('hashchange', change)
    document.addEventListener('visibilitychange', syncIfVisible)
    const id = setInterval(() => {
      if (!document.hidden && !busyRef.current && !popupRef.current) request('poll')
    }, 30000)
    return () => {
      clearInterval(id)
      window.removeEventListener('hashchange', change)
      document.removeEventListener('visibilitychange', syncIfVisible)
    }
  }, [profile?.username])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => say(''), 3600)
    return () => clearTimeout(t)
  }, [notice])
  if (!profile)
    return (
      <Auth {...{ request, busy, error, code }} clear={() => fail('')} onDone={() => save('')} />
    )
  const report = (pc = selected, kind = null) => modal({ type: 'report', pc, kind })
  const title = {
    denah: 'Lab Desain Grafis',
    perangkat: 'Kondisi perangkat',
    laporan: 'Laporan saya',
    antrean: 'Antrean perbaikan',
    audit: 'Audit perangkat',
    stiker: 'Stiker QR',
    monitor: 'Tes monitor',
    p3k: 'Panduan PC lambat',
  }[tab]
  const common = { ...data, selected, select, tech, report, modal }
  const err = error && (
    <div className="error" role="alert">
      {error}
    </div>
  )
  return (
    <div className={tech ? 'app staff' : 'app'}>
      <header>
        <div className="wrap top">
          <Logo />
          <nav>
            {nav.map(([id, name, Icon]) => (
              <a key={id} href={'#' + id} aria-current={id === tab ? 'page' : undefined}>
                <Icon />
                {name}
              </a>
            ))}
          </nav>
          <button className="account" onClick={() => modal({ type: 'account' })}>
            <span>{profile.name.slice(0, 1).toUpperCase()}</span>
            {tech ? 'Teknisi' : 'Mahasiswa'}
          </button>
        </div>
      </header>
      <main className="wrap main">
        <div className="intro row">
          <div>
            <h1>{title}</h1>
            <p>
              Polimedia PSDKU Medan {preview ? '· Demo lokal' : tech ? '· Teknisi' : '· Mahasiswa'}
            </p>
          </div>
          {['denah', 'laporan'].includes(tab) ? (
            <button className="primary" onClick={() => report()}>
              <Plus />
              Lapor gangguan
            </button>
          ) : (
            ['perangkat', 'antrean', 'audit'].includes(tab) && (
              <button disabled={busy} onClick={() => request('state')}>
                <RotateCw />
                Perbarui
              </button>
            )
          )}
        </div>
        {!popup && err}
        {['denah', 'perangkat'].includes(tab) && <Floor {...common} />}
        {['laporan', 'antrean', 'audit'].includes(tab) && (
          <Tickets key={tab} {...common} audit={tab === 'audit'} />
        )}
        {tab === 'stiker' && tech && <Stickers />}
        {tab === 'monitor' && <Screen report={() => report(selected, 1)} />}
        {tab === 'p3k' && <Guide {...common} />}
      </main>
      <footer className="wrap row">
        <span>LabCare · Lab Desain Grafis</span>
        <button className="text" disabled={busy} onClick={() => request('logout')}>
          <LogOut />
          Keluar
        </button>
      </footer>
      {popup && (
        <Modal
          title={
            {
              account: 'Akun saya',
              report: 'Lapor gangguan',
              ticket: popup.ticket ? number(popup.ticket.id) + ' · ' + popup.ticket.pc : 'Tiket',
              qr: 'Kode QR · ' + selected,
            }[popup.type]
          }
          close={() => !busy && modal(null)}
        >
          {popup.type === 'account' && (
            <div className="stack">
              <div>
                <strong>{profile.name}</strong>
                <p>
                  @{profile.username} · {profile.role}
                </p>
              </div>
              {!preview && (
                <details>
                  <summary>Ubah kata sandi</summary>
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault()
                      request('password', Object.fromEntries(new FormData(e.currentTarget)))
                    }}
                  >
                    <Secret name="current" title="Kata sandi lama" />
                    <Secret fresh title="Kata sandi baru" />
                    <p className="muted">
                      Semua sesi akan berakhir dan kode pemulihan baru akan ditampilkan.
                    </p>
                    <button disabled={busy}>Simpan kata sandi</button>
                  </form>
                </details>
              )}
              <button className="primary" disabled={busy} onClick={() => request('logout')}>
                <LogOut />
                Keluar
              </button>
            </div>
          )}
          {popup.type === 'report' && !tech && <Report {...{ popup, request, busy }} />}
          {popup.type === 'qr' && <QR pc={selected} />}
          {popup.type === 'ticket' && (
            <Ticket t={popup.ticket} events={data.events} {...{ tech, busy, request }} />
          )}
          {err}
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  )
}
function Report({ popup, request, busy }) {
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const d = Object.fromEntries(new FormData(e.currentTarget))
        request('report', { ...d, kind: Number(d.kind) })
      }}
    >
      <label>
        Komputer
        <select name="pc" defaultValue={popup.pc}>
          {units.map((pc) => (
            <option key={pc}>{pc}</option>
          ))}
        </select>
      </label>
      <label>
        Kategori
        <select name="kind" defaultValue={popup.kind ?? ''} required>
          <option value="" disabled>
            Pilih kendala
          </option>
          {kinds.map((k, i) => (
            <option key={k} value={i}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <label>
        Keterangan
        <textarea
          required
          name="description"
          rows="4"
          minLength={5}
          maxLength={600}
          placeholder="Apa yang terjadi saat kamu memakai komputer ini?"
        />
      </label>
      <button className="primary" disabled={busy}>
        Kirim laporan
      </button>
    </form>
  )
}
function Floor({ active, tickets, selected, select, tech, report, modal }) {
  const [filter, choose] = useState(-1),
    [query, search] = useState('')
  const { pcs, counts } = useMemo(() => {
    const byPc = new Map()
    for (const item of active) {
      let bucket = byPc.get(item.pc)
      if (!bucket) {
        bucket = []
        byPc.set(item.pc, bucket)
      }
      bucket.push(item)
    }
    const tally = [0, 0, 0, 0]
    const list = units.map((pc) => {
      const state = condition(byPc.get(pc) || [])
      tally[state]++
      return { pc, state }
    })
    return { pcs: list, counts: tally }
  }, [active])

  const { matches, matchedSet } = useMemo(() => {
    const needle = query.toLowerCase().trim()
    const list = pcs.filter(
      (p) => (filter === -1 || p.state === filter) && p.pc.toLowerCase().includes(needle),
    )
    return { matches: list, matchedSet: new Set(list.map((p) => p.pc)) }
  }, [pcs, filter, query])

  const current = matches.find((p) => p.pc === selected) || matches[0]
  const problems = useMemo(
    () => (current ? tickets.filter((t) => t.pc === current.pc && t.stage !== 2) : []),
    [tickets, current?.pc],
  )
  const ref = useRef(null)
  useEffect(() => {
    if (current && selected !== current.pc) select(current.pc)
  }, [current?.pc, selected])
  return (
    <div className="split">
      <section className="panel floor">
        <div className="row">
          <h2>
            Denah lab <small>20 PC</small>
          </h2>
          <span className="input compact">
            <Search />
            <input
              type="search"
              placeholder="Cari PC"
              aria-label="Cari PC"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </span>
        </div>
        <div className="tabs">
          {['Semua', ...conditions].map((label, i) => (
            <button key={label} aria-pressed={filter === i - 1} onClick={() => choose(i - 1)}>
              {i > 0 && <i className={'dot c' + (i - 1)} />}
              {label} <b>{i ? counts[i - 1] : 20}</b>
            </button>
          ))}
        </div>
        <div className="lecturer">
          <Monitor />
          Meja dosen
        </div>
        <div className="map">
          {pcs.map((p) => {
            const Icon = [Check, TriangleAlert, X, Wrench][p.state]
            return (
              <button
                className={'desk c' + p.state}
                key={p.pc}
                disabled={!matchedSet.has(p.pc)}
                aria-label={p.pc + ' ' + conditions[p.state]}
                aria-pressed={p === current}
                onClick={() => {
                  select(p.pc)
                  if (window.innerWidth <= 840)
                    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                }}
              >
                <span>
                  <Icon />
                </span>
                {p.pc}
              </button>
            )
          })}
        </div>
        <p className="center muted">Pintu masuk</p>
      </section>
      <aside ref={ref} className="panel stack">
        {current ? (
          <>
            <div className="row">
              <h2>{current.pc}</h2>
              <span className={'tag c' + current.state}>{conditions[current.state]}</span>
            </div>
            <div className="unitArt">
              <img src="/studio.svg" width={680} height={564} decoding="async" alt="" />
            </div>
            <div>
              <strong>
                Baris {Math.floor(units.indexOf(current.pc) / 5) + 1} · Meja{' '}
                {(units.indexOf(current.pc) % 5) + 1}
              </strong>
              <p className="muted">Intel Core i5 · RAM 16 GB · SSD 512 GB · IPS 24″ FHD</p>
            </div>
            {problems.map((t) => (
              <button
                key={t.id}
                className="issue"
                onClick={() => modal({ type: 'ticket', ticket: t })}
              >
                {number(t.id)} · {kinds[t.kind]}
              </button>
            ))}
            {!tech && (
              <button className="primary" onClick={() => report(current.pc)}>
                <Plus />
                Lapor {current.pc}
              </button>
            )}
            <button onClick={() => modal({ type: 'qr' })}>
              <ScanLine />
              Kode QR
            </button>
          </>
        ) : (
          <p>Tidak ada PC yang cocok.</p>
        )}
      </aside>
    </div>
  )
}
function Ticket({ t, events, tech, busy, request }) {
  const [stage, set] = useState(1)
  const history = useMemo(() => events.filter((e) => e.ticket === t.id), [events, t.id])
  return (
    <div className="stack">
      <div>
        <h3>{kinds[t.kind]}</h3>
        <p className="muted">
          {t.reporter} · {stamp(t.created)}
        </p>
        <p className="fulltext">{t.description}</p>
      </div>
      <div className="progress">
        {stages.map((s, i) => (
          <span key={s} className={i <= t.stage ? 'done' : ''}>
            {s}
          </span>
        ))}
      </div>
      {history
        .filter((e) => e.stage !== 0)
        .map((e, i) => (
          <div className="note" key={i}>
            <strong>
              {e.actor} · {stages[e.stage]}
            </strong>
            <p className="fulltext">{e.note}</p>
            <small>{stamp(e.time)}</small>
          </div>
        ))}
      {t.note && !history.length && <div className="note">{t.note}</div>}
      {tech && t.stage !== 2 && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            request('service', {
              id: t.id,
              version: t.version,
              stage,
              note: e.currentTarget.elements.note.value,
            })
          }}
        >
          <label>
            Status
            <select value={stage} onChange={(e) => set(+e.target.value)}>
              <option value={1}>Diproses</option>
              <option value={2}>Selesai</option>
            </select>
          </label>
          <label>
            Catatan servis
            <textarea
              name="note"
              rows="3"
              placeholder="Tindakan dan hasil pemeriksaan"
              required={stage === 2}
              minLength={stage === 2 ? 5 : 0}
              maxLength={900}
              defaultValue={t.note}
            />
          </label>
          <small>Catatan ini dapat dibaca oleh pelapor.</small>
          <button disabled={busy} className="primary">
            Simpan perubahan
          </button>
        </form>
      )}
    </div>
  )
}
function Tickets({ tickets, tech, audit, modal }) {
  const [filter, set] = useState(audit || !tech ? -1 : -2),
    [q, search] = useState(''),
    [unit, pc] = useState(''),
    [level, priority] = useState(-1)
  const deferredQ = useDeferredValue(q)

  const statusCounts = useMemo(() => {
    const counts = { '-2': 0, '-1': tickets.length, 0: 0, 1: 0, 2: 0 }
    for (const t of tickets) {
      if (t.stage !== 2) counts['-2']++
      if (counts[t.stage] !== undefined) counts[t.stage]++
    }
    return counts
  }, [tickets])

  const result = useMemo(() => {
    const needle = deferredQ.toLowerCase().trim()
    const filtered = tickets.filter(
      (t) =>
        (filter === -1 || filter === t.stage || (filter === -2 && t.stage !== 2)) &&
        (!unit || unit === t.pc) &&
        (level === -1 || priorities[t.kind] === level) &&
        (!needle ||
          [number(t.id), t.pc, t.reporter, t.login, t.description, kinds[t.kind]]
            .join(' ')
            .toLowerCase()
            .includes(needle)),
    )
    if (tech && !audit) {
      filtered.sort((a, b) => priorities[a.kind] - priorities[b.kind] || a.created - b.created)
    }
    return filtered
  }, [tickets, filter, unit, level, deferredQ, tech, audit])

  const top = useMemo(() => {
    if (!audit) return []
    const counts = new Map()
    for (const t of result) counts.set(t.pc, (counts.get(t.pc) || 0) + 1)
    return [...counts.entries()]
      .map(([u, n]) => ({ pc: u, n }))
      .sort((a, b) => b.n - a.n || a.pc.localeCompare(b.pc))
      .slice(0, 6)
  }, [audit, result])

  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv(result)], { type: 'text/csv;charset=utf-8' }))
    a.download = 'Audit-LabCare.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  return (
    <div className={audit ? 'split' : ''}>
      <section className="panel list">
        <div className="tools">
          <div className="tabs">
            {['Aktif', 'Semua', ...stages].map((s, i) => (
              <button key={s} onClick={() => set(i - 2)} aria-pressed={filter === i - 2}>
                {s} <b>{statusCounts[i - 2]}</b>
              </button>
            ))}
          </div>
          <div className="row">
            <span className="input">
              <Search />
              <input
                type="search"
                placeholder={tech ? 'Cari PC, tiket, atau pelapor' : 'Cari PC atau nomor tiket'}
                value={q}
                onChange={(e) => search(e.target.value)}
                aria-label="Cari tiket"
              />
            </span>
            {tech && (
              <select
                aria-label="Prioritas"
                value={level}
                onChange={(e) => priority(+e.target.value)}
              >
                <option value={-1}>Semua prioritas</option>
                {levels.map((l, i) => (
                  <option key={l} value={i}>
                    {l}
                  </option>
                ))}
              </select>
            )}
            {audit && (
              <select aria-label="Komputer" value={unit} onChange={(e) => pc(e.target.value)}>
                <option value="">Semua PC</option>
                {units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            )}
          </div>
        </div>
        {!result.length && (
          <p className="empty">
            {tickets.length ? 'Tidak ada laporan yang cocok.' : 'Belum ada laporan.'}
          </p>
        )}
        {result.map((t) => (
          <article key={t.id} className="ticket">
            <div>
              <h3>{t.pc}</h3>
              <small>{number(t.id)}</small>
            </div>
            <div>
              <strong>{kinds[t.kind]}</strong>
              <p>{t.description}</p>
              <small>
                {tech ? t.reporter + ' · ' : ''}
                {stamp(t.created)}
              </small>
            </div>
            <div>
              <span className={'tag c' + [1, 3, 0][t.stage]}>{stages[t.stage]}</span>
              {tech && <small>Prioritas {levels[priorities[t.kind]].toLowerCase()}</small>}
            </div>
            <button onClick={() => modal({ type: 'ticket', ticket: t })}>
              {tech && t.stage !== 2 ? 'Tangani' : 'Detail'}
            </button>
          </article>
        ))}
      </section>
      {audit && (
        <aside className="panel stack">
          <h2>Frekuensi gangguan</h2>
          <small>{result.length} tiket sesuai filter</small>
          {top.map((p) => (
            <div key={p.pc} className="row">
              {p.pc}
              <meter value={p.n} max={top[0].n} />
              {p.n}
            </div>
          ))}
          <button className="primary" disabled={!result.length} onClick={download}>
            Ekspor CSV
          </button>
        </aside>
      )}
    </div>
  )
}
