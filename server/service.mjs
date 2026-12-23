import {
  check,
  clean,
  username,
  random,
  hash,
  throttle,
  verify,
  session,
  createAccount,
  changeCredentials,
  Problem,
} from './auth.mjs'
import { units, kinds } from '../components/domain.mjs'

const lifetime = 8 * 3600
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000
let lastCleanup = 0

function send(payload, status = 200, cookie) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Cookie',
  }
  if (cookie) headers['Set-Cookie'] = cookie
  return Response.json(payload, { status, headers })
}
async function dashboard(db, viewer) {
  const { name, username, role } = viewer
  const { tickets, events, active } = await db.dashboard(viewer)
  return { profile: { name, username, role }, tickets, events, active }
}
export async function loadSessionDashboard(db, token) {
  if (!token) return null
  const viewer = await session(db, token)
  if (!viewer) return null
  return dashboard(db, viewer)
}
async function parse(request) {
  check(
    request.headers.get('content-type')?.split(';')[0] === 'application/json' &&
      request.headers.get('x-labcare') === '1',
    'Format permintaan tidak sesuai.',
    415,
  )
  const reader = request.body?.getReader()
  check(reader)
  const chunks = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > 8192) {
      await reader.cancel()
      throw new Problem(413, 'Permintaan terlalu besar.')
    }
    chunks.push(value)
  }
  let data
  try {
    data = JSON.parse(Buffer.concat(chunks).toString())
  } catch {}
  check(data && typeof data === 'object' && !Array.isArray(data))
  return data
}
export async function handle(db, request, site = process.env.LABCARE_ORIGIN) {
  try {
    const origin = request.headers.get('origin')
    if (site) check(origin === new URL(site).origin, 'Alamat situs tidak cocok.', 403)
    else
      check(
        /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(origin || '') &&
          request.headers.get('host') === new URL(origin).host,
        'Atur LABCARE_ORIGIN dengan alamat situs.',
        403,
      )
    check(
      !request.headers.get('sec-fetch-site') ||
        request.headers.get('sec-fetch-site') === 'same-origin',
      'Permintaan lintas situs ditolak.',
      403,
    )
    const secure = origin.startsWith('https://')
    check(
      secure || ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname),
      'Gunakan HTTPS.',
      403,
    )
    const key = secure ? '__Host-labcare' : 'labcare'
    const token = request.headers
      .get('cookie')
      ?.split(/;\s*/)
      .find((s) => s.startsWith(key + '='))
      ?.slice(key.length + 1)
    const cookie = (value) =>
      key +
      '=' +
      value +
      '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' +
      (value ? lifetime : 0) +
      (secure ? '; Secure' : '')
    const data = await parse(request)
    const { action } = data
    const now = Date.now()
    if (action === 'logout') {
      if (token) await db.deleteSession(hash(token))
      return send({ ok: true }, 200, cookie(''))
    }
    if (['register', 'login', 'recover'].includes(action)) {
      const id = username(data.username)
      const shouldCleanup = now - lastCleanup >= CLEANUP_INTERVAL_MS
      if (shouldCleanup) lastCleanup = now
      const tasks = [
        throttle(db, 'total:' + action, action === 'register' ? 25 : 120, 60),
        throttle(db, action + ':' + id, action === 'login' ? 8 : 5),
      ]
      if (action !== 'register') tasks.push(db.getUser(id))
      if (shouldCleanup) tasks.push(db.cleanup(now))
      const results = await Promise.all(tasks)
      if (action === 'register') {
        check(!('role' in data), 'Pendaftaran hanya untuk mahasiswa.', 403)
        return send({ code: await createAccount(db, data) }, 201)
      }
      const u = results[2]
      if (action === 'recover') {
        const code = await changeCredentials(
          db,
          u,
          'recovery',
          clean(data.code, 1, 100).toLowerCase(),
          data.password,
        )
        return send({ code })
      }
      check(typeof data.password === 'string' && data.password.length <= 128)
      check(await verify(u, data.password), 'ID atau kata sandi tidak cocok.', 401)
      const fresh = random()
      const started = await db.loginSession({
        user: u.id,
        password: u.password,
        digest: hash(fresh),
        expires: now + lifetime * 1000,
        now,
        oldDigest: token ? hash(token) : null,
        bucket: hash('login:' + id),
      })
      check(started, 'Masuk kembali.', 401)
      return send(await dashboard(db, u), 200, cookie(fresh))
    }
    const viewer = await session(db, token)
    check(viewer, 'Sesi berakhir. Silakan masuk lagi.', 401)
    const tokenDigest = hash(token)
    if (action === 'password') {
      check(typeof data.current === 'string' && data.current.length <= 128)
      await Promise.all([
        db.touchSession(tokenDigest, now),
        throttle(db, 'password:' + viewer.id, 6),
      ])
      const code = await changeCredentials(
        db,
        viewer,
        'password',
        data.current || '',
        data.password,
      )
      return send({ code }, 200, cookie(''))
    }
    if (action === 'report') {
      check(viewer.role === 'mahasiswa', 'Hanya mahasiswa yang bisa melapor.', 403)
      const { pc, kind } = data
      check(units.includes(pc) && Number.isInteger(kind) && kinds[kind])
      const text = clean(data.description, 5, 600)
      await Promise.all([
        db.touchSession(tokenDigest, now),
        throttle(db, 'report:' + viewer.id, 8, 60),
      ])
      const saved = await db.report({ owner: viewer.id, pc, kind, description: text, now })
      check(saved, 'Laporan yang sama masih aktif. Cek Laporan saya.', 409)
      return send(await dashboard(db, viewer))
    }
    if (action === 'service') {
      check(viewer.role === 'teknisi', 'Akses khusus teknisi.', 403)
      const { id, stage, version } = data
      check(Number.isSafeInteger(id) && Number.isSafeInteger(version) && [1, 2].includes(stage))
      const note = clean(data.note, stage === 2 ? 5 : 0, 900)
      const [, done] = await Promise.all([
        db.touchSession(tokenDigest, now),
        db.service({ id, version, stage, note, handler: viewer.id, now }),
      ])
      check(done, 'Tiket sudah berubah. Muat ulang antrean.', 409)
      return send(await dashboard(db, viewer))
    }
    check(['poll', 'state'].includes(action), 'Tindakan tidak dikenal.', 400)
    if (action === 'state') {
      const [, view] = await Promise.all([
        db.touchSession(tokenDigest, now),
        dashboard(db, viewer),
      ])
      return send(view)
    }
    return send(await dashboard(db, viewer))
  } catch (error) {
    if (error instanceof Problem) return send({ error: error.message }, error.status)
    return send({ error: 'Layanan belum tersedia. Silakan coba lagi.' }, 500)
  }
}
