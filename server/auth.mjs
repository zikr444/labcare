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
let pending = 0
async function digest(password, salt) {
  check(pending < 2, 'Server sedang sibuk. Coba lagi sebentar.', 429)
  pending++
  try {
    return await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
  } finally {
    pending--
  }
}
export async function credentials(password) {
  check(
    typeof password === 'string' && password.trim().length >= 12 && password.length <= 128,
    'Gunakan 12–128 karakter untuk kata sandi.',
  )
  const salt = random()
  const key = await digest(password, salt)
  const code = randomBytes(20).toString('hex').match(/.{8}/g).join('-')
  return { password: salt + ':' + key.toString('hex'), code, recovery: hash(code) }
}
export async function verify(user, password) {
  const [salt, stored] = (user?.password || 'invalid:' + '00'.repeat(64)).split(':')
  const candidate = await digest(password, salt)
  return timingSafeEqual(candidate, Buffer.from(stored, 'hex')) && !!user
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
