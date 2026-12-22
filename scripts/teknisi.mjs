import { openLab } from '../server/database.mjs'
import { createAccount, random } from '../server/auth.mjs'

import { existsSync } from 'node:fs'
if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const [, , username, name] = process.argv
if (!username || !name) {
  console.error('Contoh: npm run teknisi -- tek-budi "Budi Santoso"')
  process.exit(1)
}
const db = openLab()
try {
  const password = random().slice(0, 22)
  const code = await createAccount(db, { username, name, password }, 'teknisi')
  console.log('Akun teknisi dibuat. Simpan data ini secara privat. Ganti kata sandi setelah masuk.')
  console.log('ID', username, '\nKata sandi', password, '\nKode pemulihan', code)
} catch (error) {
  console.error(error.status ? error.message : 'Gagal membuat akun. Periksa SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.')
  process.exitCode = 1
} finally {
  db.close()
}
