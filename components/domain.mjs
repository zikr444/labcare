export const units = Array.from({ length: 20 }, (_, n) => 'PC-' + String(n + 1).padStart(2, '0'))
export const kinds = [
  'PC mati total',
  'Monitor buram atau warna meleset',
  'PC lambat saat desain',
  'PC lambat saat diam',
  'Aksesori atau kabel',
]
export const levels = ['Tinggi', 'Sedang', 'Rendah']
export const priorities = [0, 1, 1, 2, 2]
export const stages = ['Baru', 'Diproses', 'Selesai']
export const conditions = ['Siap pakai', 'Perlu cek', 'Rusak', 'Diperbaiki']
export function condition(list) {
  const open = list.filter((t) => t.stage !== 2)
  if (open.some((t) => t.stage === 0 && t.kind === 0)) return 2
  if (open.some((t) => t.stage === 1)) return 3
  return open.length ? 1 : 0
}
export const number = (id) => 'TK-' + String(id).padStart(4, '0')
export const stamp = (ms) =>
  new Date(ms).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' WIB'
export function csv(list) {
  const field = (x) => {
    const s = String(x ?? '')
    return '"' + (/^[\s\u0000]*[=+@\-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  }
  return (
    '\uFEFF' +
    [
      [
        'Tiket',
        'Unit',
        'Kategori',
        'Prioritas',
        'Pelapor',
        'Masalah',
        'Status',
        'Teknisi',
        'Catatan',
        'Masuk',
        'Pembaruan',
      ],
      ...list.map((t) => [
        number(t.id),
        t.pc,
        kinds[t.kind],
        levels[priorities[t.kind]],
        t.reporter,
        t.description,
        stages[t.stage],
        t.handler,
        t.note,
        stamp(t.created),
        stamp(t.updated),
      ]),
    ]
      .map((row) => row.map(field).join(','))
      .join('\r\n')
  )
}
