import test from 'node:test'
import assert from 'node:assert/strict'
import { scryptSync } from 'node:crypto'
import { handle, loadSessionDashboard } from '../server/service.mjs'
import { createAccount, random, verify } from '../server/auth.mjs'
import { openLab } from '../server/database.mjs'
import { condition, csv } from '../components/domain.mjs'

const site = 'https://labcare.example'

// Database palsu di memori dengan antarmuka yang sama seperti klien
// Supabase di server/database.mjs, supaya test jalan tanpa Supabase asli.
function fakeLab() {
  const users = [], sessions = new Map(), limits = new Map(), tickets = [], events = []
  let userId = 0, ticketId = 0, eventId = 0
  return {
    users, sessions,
    async getUser(username) { return users.find(u => u.username === username) || null },
    async insertUser(row) {
      if (users.some(u => u.username === row.username)) return false
      users.push({ id: ++userId, ...row }); return true
    },
    async changeCredentials(id, oldPw, oldRec, pw, rec) {
      const u = users.find(u => u.id === id && u.password === oldPw && u.recovery === oldRec)
      if (!u) return false
      u.password = pw; u.recovery = rec
      for (const [d, s] of sessions) if (s.owner === id) sessions.delete(d)
      return true
    },
    async throttle(bucket, seconds) {
      const now = Date.now(), row = limits.get(bucket)
      if (!row || row.until <= now) { limits.set(bucket, { hits: 1, until: now + seconds * 1000 }); return 1 }
      return ++row.hits
    },
    async cleanup(now) {
      for (const [b, r] of limits) if (r.until <= now) limits.delete(b)
      for (const [d, s] of sessions) if (s.expires <= now || s.seen <= now - 1800000) sessions.delete(d)
    },
    async loginSession(a) {
      const u = users.find(u => u.id === a.user && u.password === a.password)
      if (!u) return false
      if (a.oldDigest) sessions.delete(a.oldDigest)
      limits.delete(a.bucket)
      sessions.set(a.digest, { owner: a.user, expires: a.expires, seen: a.now })
      return true
    },
    async sessionUser(digest, now) {
      const s = sessions.get(digest)
      if (!s || s.expires <= now || s.seen <= now - 1800000) return null
      return users.find(u => u.id === s.owner) || null
    },
    async touchSession(digest, now) { const s = sessions.get(digest); if (s) s.seen = now },
    async deleteSession(digest) { sessions.delete(digest) },
    async report(a) {
      if (tickets.some(t => t.owner === a.owner && t.pc === a.pc && t.kind === a.kind && t.stage !== 2)) return false
      const t = { id: ++ticketId, owner: a.owner, pc: a.pc, kind: a.kind, description: a.description,
        stage: 0, note: '', handler: null, version: 0, created: a.now, updated: a.now }
      tickets.push(t)
      events.push({ id: ++eventId, ticket: t.id, actor: a.owner, stage: 0, note: '', time: a.now })
      return true
    },
    async service(a) {
      const t = tickets.find(t => t.id === a.id && t.version === a.version && t.stage !== 2)
      if (!t) return false
      Object.assign(t, { stage: a.stage, note: a.note, handler: a.handler, updated: a.now, version: t.version + 1 })
      events.push({ id: ++eventId, ticket: t.id, actor: a.handler, stage: a.stage, note: a.note, time: a.now })
      return true
    },
    async dashboard(viewer) {
      const staff = viewer.role === 'teknisi'
      const mine = tickets.filter(t => staff || t.owner === viewer.id)
      const byId = id => users.find(u => u.id === id)
      return {
        tickets: mine.slice().sort((x, y) => y.created - x.created || y.id - x.id).map(t => ({
          id: t.id, pc: t.pc, kind: t.kind, description: t.description, stage: t.stage, note: t.note,
          created: t.created, updated: t.updated, version: t.version,
          reporter: byId(t.owner).name, login: byId(t.owner).username,
          handler: t.handler ? byId(t.handler).name : null })),
        events: events.filter(e => mine.some(t => t.id === e.ticket))
          .map(e => ({ ticket: e.ticket, time: e.time, stage: e.stage, note: e.note, actor: byId(e.actor).name })),
        active: [...new Map(tickets.filter(t => t.stage !== 2)
          .map(t => [t.pc + '|' + t.kind + '|' + t.stage, { pc: t.pc, kind: t.kind, stage: t.stage }])).values()],
      }
    },
    close() {},
  }
}

function fixture(t) {
  const db = fakeLab()
  async function call(action, values = {}, cookie = '', expected = 200, extra = {}) {
    const request = new Request(site + '/api/lab', {
      method: 'POST',
      headers: {
        origin: site,
        'x-labcare': '1',
        'content-type': 'application/json',
        cookie,
        ...extra,
      },
      body: JSON.stringify({ action, ...values }),
    })
    const response = await handle(db, request, site)
    const body = await response.json()
    assert.equal(response.status, expected, action + ' ' + (body.error || ''))
    const header = response.headers.get('set-cookie')
    return { ...body, header, cookie: header?.split(';')[0] }
  }
  const student = { username: 'mhs01', name: 'Rani', password: random() }
  return { db, call, student }
}
test('Registrasi, pembatasan peran, isolasi tiket dan riwayat servis', async (t) => {
  const { db, call, student } = fixture(t)
  const staff = { username: 'tek-adi', name: 'Adi', password: random() }
  await call('state', {}, '', 401)
  await call('register', { ...student, role: 'teknisi' }, '', 403)
  await call('register', staff, '', 400)
  await call('register', { ...student, password: '1234' }, '', 400)
  await call('register', { ...student, username: 'mhs5c', password: '12345' }, '', 201)
  await call('register', student, '', 201)
  await call('login', { ...student, password: random() }, '', 401)
  const a = await call('login', student)
  assert.equal(a.profile.role, 'mahasiswa')
  assert.match(a.header, /HttpOnly.*SameSite=Strict.*Secure/)
  assert.ok(!JSON.stringify(db.users).includes(student.password))
  assert.notEqual([...db.sessions.keys()][0], a.cookie.split('=')[1])
  const input = { pc: 'PC-02', kind: 2, description: 'Lambat ketika ekspor dokumen.' }
  await call('report', { ...input, kind: -1 }, a.cookie, 400)
  const saved = await call('report', { ...input, stage: 2, owner: 44 }, a.cookie)
  assert.equal(saved.tickets[0].stage, 0)
  await call('report', input, a.cookie, 409)
  const other = { ...student, username: 'mhs02', name: 'Andi' }
  await call('register', other, '', 201)
  const b = await call('login', other)
  assert.equal(b.tickets.length, 0)
  assert.equal(b.events.length, 0)
  assert.deepEqual(Object.keys(b.active[0]).sort(), ['kind', 'pc', 'stage'])
  const change = { id: 1, stage: 1, note: 'Cek ruang penyimpanan.', version: 0 }
  await call('service', change, b.cookie, 403)
  await call('service', change, a.cookie, 403)
  await createAccount(db, staff, 'teknisi')
  const c = await call('login', staff)
  assert.equal(c.tickets.length, 1)
  await call('service', change, c.cookie)
  await call('service', change, c.cookie, 409)
  await call('service', { ...change, version: 1, stage: 2, note: '' }, c.cookie, 400)
  await call('service', { ...change, version: 1, stage: 2, note: 'Uji berhasil.' }, c.cookie)
  const updated = await call('state', {}, a.cookie)
  assert.equal(updated.tickets[0].note, 'Uji berhasil.')
  assert.equal(updated.events.length, 3)
  assert.equal(updated.active.length, 0)
  await call('logout', {}, a.cookie)
  await call('state', {}, a.cookie, 401)
})
test('Kode pemulihan satu kali, ganti sandi dan pencabutan sesi', async (t) => {
  const { db, call, student } = fixture(t)
  const { code } = await call('register', student, '', 201)
  const a = await call('login', student)
  const password = random()
  const input = { username: student.username, password, code }
  await call('recover', input)
  await call('state', {}, a.cookie, 401)
  await call('recover', input, '', 403)
  await call('login', student, '', 401)
  const b = await call('login', { ...student, password })
  const c = await call('login', { ...student, password })
  await call('password', { current: password, password: student.password }, b.cookie)
  await call('state', {}, c.cookie, 401)
  const d = await call('login', student)
  for (const s of db.sessions.values()) s.seen = 1
  await call('state', {}, d.cookie, 401)
})
test('Batas permintaan, ukuran masukan, dan origin', async (t) => {
  const { call, student } = fixture(t)
  await call('register', student, '', 403, { origin: 'https://example.org' })
  await call('register', student, '', 415, { 'x-labcare': '' })
  await call('report', { description: 'a'.repeat(8500) }, '', 413)
  for (let i = 0; i < 5; i++) await call('recover', { ...student, code: random() }, '', 403)
  await call('recover', { ...student, code: random() }, '', 429)
})
test('Status dengan dua gangguan dan sanitasi ekspor', () => {
  assert.equal(
    condition([
      { kind: 0, stage: 2 },
      { kind: 2, stage: 1 },
    ]),
    3,
  )
  assert.match(
    csv([{ id: 1, reporter: '=1+1', pc: 'PC-01', created: 1, updated: 1, stage: 0, kind: 1 }]),
    /"'=1\+1"/,
  )
})
test('Kompatibilitas hash scrypt lama, antrean login serentak, dan loader SSR', async (t) => {
  const { db, call, student } = fixture(t)
  const legacyPassword = 'sandi-lama-yang-aman-123'
  const salt = random()
  const legacyKey = scryptSync(legacyPassword, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  })
  const legacyUser = { id: 99, password: salt + ':' + legacyKey.toString('hex') }
  assert.equal(await verify(legacyUser, legacyPassword), true)
  assert.equal(await verify(legacyUser, 'sandi-salah-123456'), false)

  await call('register', student, '', 201)
  // 5 login serentak harus berhasil lewat antrean tanpa 429
  const results = await Promise.all(Array.from({ length: 5 }, () => call('login', student)))
  assert.equal(results.length, 5)
  const token = results[0].cookie.split('=')[1]
  assert.equal(await loadSessionDashboard(db, ''), null)
  const ssr = await loadSessionDashboard(db, token)
  assert.equal(ssr.profile.username, student.username)
})
test('Pagination PostgREST >1000 baris dan deduplikasi query teknisi', async () => {
  const calls = []
  const fakeTickets = Array.from({ length: 1050 }, (_, i) => ({
    id: i + 1,
    pc: 'PC-01',
    kind: 1,
    description: 'Uji ' + i,
    stage: i < 2 ? 0 : 2,
    note: '',
    created: 1000 + i,
    updated: 1000 + i,
    version: 0,
    reporter: { name: 'Rani', username: 'mhs01' },
    handler: null,
  }))
  const db = openLab({
    url: 'https://demo.supabase.co',
    key: 'secret-key',
    async fetch(url, init) {
      calls.push({ url, range: init.headers?.Range })
      if (url.includes('/lc_tickets?')) {
        const [start, end] = (init.headers?.Range || '0-999').split('-').map(Number)
        return new Response(JSON.stringify(fakeTickets.slice(start, end + 1)), { status: 200 })
      }
      return new Response(JSON.stringify([]), { status: 200 })
    },
  })
  const data = await db.dashboard({ id: 1, role: 'teknisi' })
  assert.equal(data.tickets.length, 1050)
  assert.equal(data.active.length, 1)
  // Hanya 2 page untuk lc_tickets + 1 page untuk lc_events (tidak ada query ke-3)
  assert.equal(calls.length, 3)
})

