import { scrypt, randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function check(ok, message = 'Data belum lengkap atau tidak valid.', code = 400) {
  if (!ok) throw new Problem(code, message)
}
export const random = () => randomBytes(32).toString('base64url')
export const hash = (x) => createHash('sha256').update(x).digest('hex')
const derive = promisify(scrypt)
const SCRYPT_V2 = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const SCRYPT_LEGACY = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const MAX_ACTIVE = 2
const MAX_QUEUE = 16
let active = 0
const queue = []

async function digest(password, salt, params = SCRYPT_V2) {
  if (active >= MAX_ACTIVE) {
    check(queue.length < MAX_QUEUE, 'Server sedang sibuk. Coba lagi sebentar.', 429)
    await new Promise((resolve) => queue.push(resolve))
  }
  active++
  try {
    return await derive(password, salt, 64, params)
  } finally {
    active--
    const next = queue.shift()
    if (next) next()
  }
}
export async function credentials(password) {
  check(
    typeof password === 'string' && password.trim().length >= 12 && password.length <= 128,
    'Gunakan 12–128 karakter untuk kata sandi.',
  )
  const salt = random()
  const key = await digest(password, salt, SCRYPT_V2)
  const code = randomBytes(20).toString('hex').match(/.{8}/g).join('-')
  return { password: 'v2:' + salt + ':' + key.toString('hex'), code, recovery: hash(code) }
}
export async function verify(user, password) {
  const parts = (user?.password || '').split(':')
  const isV2 = parts.length === 3 && parts[0] === 'v2'
  const isLegacy = parts.length === 2 && parts[0] && parts[1]
  const salt = isV2 ? parts[1] : isLegacy ? parts[0] : 'invalid'
  const storedHex = isV2 ? parts[2] : isLegacy ? parts[1] : '00'.repeat(64)
  const params = isLegacy ? SCRYPT_LEGACY : SCRYPT_V2
  const candidate = await digest(password, salt, params)
  const stored = Buffer.from(storedHex, 'hex')
  if (stored.length !== candidate.length) return false
  return timingSafeEqual(candidate, stored) && !!user
}
export async function throttle(db, bucket, count, seconds = 900) {
  const hits = await db.throttle(hash(bucket), seconds)
  check(hits <= count, 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429)
}
export function username(input) {
  check(typeof input === 'string', 'Masukkan ID pengguna.')
  const name = input.trim().toLowerCase()
  check(
    /^[a-z0-9][a-z0-9._-]{3,39}$/.test(name),
    'ID terdiri dari 4–40 huruf, angka, titik, garis bawah, atau tanda hubung.',
  )
  return name
}
export function clean(str, min, max) {
  check(
    typeof str === 'string' &&
      str.trim().length >= min &&
      str.trim().length <= max &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(str),
    'Periksa panjang dan isi isian.',
  )
  return str.trim()
}
export async function createAccount(db, data, role = 'mahasiswa') {
  const id = username(data.username)
  const name = clean(data.name, 2, 60)
  check(
    role === 'teknisi' ? id.startsWith('tek-') : !id.startsWith('tek-'),
    'Awalan tek- khusus untuk ID teknisi.',
  )
  const c = await credentials(data.password)
  const created = await db.insertUser({ username: id, name, role, password: c.password, recovery: c.recovery })
  check(created, 'ID tidak tersedia. Gunakan ID lain.', 409)
  return c.code
}
export async function changeCredentials(db, user, field, secret, password) {
  const correct =
    field === 'password'
      ? await verify(user, secret)
      : user && timingSafeEqual(Buffer.from(hash(secret)), Buffer.from(user.recovery))
  check(correct, 'Kata sandi atau kode pemulihan tidak sesuai.', 403)
  const c = await credentials(password)
  const changed = await db.changeCredentials(user.id, user.password, user.recovery, c.password, c.recovery)
  check(changed, 'Data akun sudah berubah. Ulangi proses.', 409)
  return c.code
}
export async function session(db, token) {
  if (!token) return null
  return db.sessionUser(hash(token), Date.now())
}
