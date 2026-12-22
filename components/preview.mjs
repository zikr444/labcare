// Simulasi privat untuk presentasi. Tidak digunakan oleh API Next.js.
import { units } from './domain.mjs'
const key = 'lc.next.simulation.1'
export function simulate(action, data) {
  let role = sessionStorage.getItem(key)
  if (action === 'login') {
    role = data.role
    sessionStorage.setItem(key, role)
  }
  if (action === 'logout') {
    sessionStorage.removeItem(key)
    return {}
  }
  if (!role) throw Object.assign(new Error('Masuk kembali.'), { status: 401 })
  const tech = role === 'teknisi'
  const profile = {
    name: tech ? 'Dimas Pratama' : 'Rani Putri',
    username: tech ? 'tek-dimas' : 'rani',
    role,
  }
  const items =
    JSON.parse(localStorage.getItem(key) || 'null') ||
    [
      [4, 0, 0, 'Komputer tidak menyala saat tombol daya ditekan.'],
      [7, 1, 1, 'Warna layar tampak kuning saat membuka gambar.'],
      [14, 0, 1, 'Lampu indikator daya mati dan kipas tidak berputar.'],
      [11, 3, 0, 'Kursor lambat meski tidak ada aplikasi terbuka.'],
      [16, 2, 0, 'Photoshop tersendat saat menyimpan gambar.'],
      [3, 2, 2, 'Aplikasi berhenti saat mengekspor PDF.'],
      [18, 1, 0, 'Sisi kiri monitor terlihat buram.'],
    ].map(([n, kind, stage, description], i) => ({
      id: 107 - i,
      pc: units[n - 1],
      kind,
      stage,
      description,
      login: i % 2 ? 'rani' : 'andi',
      reporter: i % 2 ? 'Rani Putri' : 'Andi',
      handler: stage ? 'Dimas Pratama' : '',
      note:
        stage === 2
          ? 'Penyimpanan dibersihkan dan ekspor berhasil.'
          : stage === 1
            ? 'Sedang diperiksa.'
            : '',
      version: 0,
      created: Date.now() - (i + 1) * 3600000,
      updated: Date.now() - (i + 1) * 3000000,
    }))
  if (action === 'report' && !tech) {
    if (
      items.some(
        (t) => t.pc === data.pc && t.kind === data.kind && t.stage !== 2 && t.login === 'rani',
      )
    )
      throw new Error('Laporan serupa masih aktif.')
    items.unshift({
      ...data,
      reporter: profile.name,
      login: profile.username,
      id: items[0].id + 1,
      version: 0,
      stage: 0,
      created: Date.now(),
      updated: Date.now(),
      note: '',
    })
  }
  if (action === 'service' && tech) {
    const t = items.find((t) => t.id === data.id)
    if (t.version !== data.version) throw new Error('Muat ulang antrean.')
    t.log ??= []
    t.log.push({
      ticket: data.id,
      stage: data.stage,
      note: data.note,
      time: Date.now(),
      actor: profile.name,
    })
    Object.assign(t, data, { version: t.version + 1, updated: Date.now(), handler: profile.name })
  }
  localStorage.setItem(key, JSON.stringify(items))
  const tickets = items.filter((t) => tech || t.login === profile.username)
  const events = tickets.flatMap((t) => t.log || [])
  return { tickets, events, profile, active: items.filter((t) => t.stage !== 2) }
}
