import { useState } from 'react'
import {
  Eye,
  EyeOff,
  UserRound,
  LockKeyhole,
  KeyRound,
  MapPin,
  Copy,
  Check,
  AtSign,
  GraduationCap,
  Wrench,
  Monitor,
} from 'lucide-react'
export const preview = process.env.NEXT_PUBLIC_LAB_PREVIEW === '1'
export function Logo() {
  return (
    <div className="brand">
      <span>
        LC
        <i />
      </span>
      LabCare
    </div>
  )
}
export function Secret({ name = 'password', title = 'Kata sandi', fresh = false }) {
  const [show, set] = useState(false)
  return (
    <label>
      {title}
      <span className="input">
        <LockKeyhole />
        <input
          name={name}
          type={show ? 'text' : 'password'}
          placeholder={fresh ? 'Minimal 12 karakter' : 'Masukkan kata sandi'}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          minLength={fresh ? 12 : 1}
          maxLength={128}
          required
        />
        <button
          type="button"
          className="icon"
          onClick={() => set(!show)}
          aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  )
}
export function Auth({ request, busy, error, clear, code, onDone }) {
  const [mode, change] = useState('login')
  const [copied, copy] = useState(false)
  const login = mode === 'login',
    signup = mode === 'register'
  const go = (m) => {
    clear()
    change(m)
  }
  function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    request(mode, data)
  }
  const title = login ? 'Selamat datang' : signup ? 'Daftar mahasiswa' : 'Pulihkan akun'
  return (
    <main className="auth">
      <section className="authLeft">
        <Logo />
        <div className="authContent">
          {code ? (
            <>
              <h1>Simpan kode pemulihan</h1>
              <p>
                Catat di tempat pribadi. Kode ini hanya muncul sekali dan bisa dipakai untuk
                mengganti kata sandi.
              </p>
              <div className="secret">{code}</div>
              <button
                className="wide"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(code)
                    copy(true)
                  } catch {
                    window.getSelection()?.selectAllChildren(document.querySelector('.secret'))
                  }
                }}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? 'Tersalin' : 'Salin kode'}
              </button>
              <button
                className="primary wide"
                onClick={() => {
                  go('login')
                  copy(false)
                  onDone()
                }}
              >
                Sudah disimpan, lanjut masuk
              </button>
            </>
          ) : preview ? (
            <>
              <h1>Selamat datang</h1>
              <p>
                Pilih peran untuk mencoba LabCare. Data simulasi hanya tersimpan di browser ini.
              </p>
              <div className="stack">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => request('login', { role: 'mahasiswa' })}
                >
                  <GraduationCap />
                  Masuk sebagai mahasiswa
                </button>
                <button disabled={busy} onClick={() => request('login', { role: 'teknisi' })}>
                  <Wrench />
                  Masuk sebagai teknisi
                </button>
              </div>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <p className="demoHint">
                Demo privat · Gunakan proyek Next.js untuk pendaftaran dan login dengan kata sandi.
              </p>
            </>
          ) : (
            <>
              <h1>{title}</h1>
              <p>
                {login
                  ? 'Masuk untuk mengakses layanan lab.'
                  : signup
                    ? 'Buat akun untuk melaporkan kendala dan memantau perbaikan.'
                    : 'Masukkan ID dan kode pemulihan yang kamu simpan.'}
              </p>
              <form key={mode} onSubmit={submit} className="stack">
                {signup && (
                  <label>
                    Nama lengkap
                    <span className="input">
                      <UserRound />
                      <input
                        autoComplete="name"
                        name="name"
                        placeholder="Nama kamu"
                        required
                        minLength={2}
                        maxLength={60}
                      />
                    </span>
                  </label>
                )}
                <label>
                  ID pengguna
                  <span className="input">
                    <AtSign />
                    <input
                      name="username"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck="false"
                      placeholder={signup ? 'Misalnya, zikri24' : 'Masukkan ID pengguna'}
                      required
                      minLength={4}
                      maxLength={40}
                    />
                  </span>
                </label>
                {mode === 'recover' && (
                  <label>
                    Kode pemulihan
                    <span className="input">
                      <KeyRound />
                      <input
                        name="code"
                        type="password"
                        placeholder="Kode sekali pakai"
                        required
                        maxLength={100}
                        autoComplete="off"
                      />
                    </span>
                  </label>
                )}
                <div className="pass">
                  <Secret
                    fresh={!login}
                    title={mode === 'recover' ? 'Kata sandi baru' : 'Kata sandi'}
                  />
                  {login && (
                    <button type="button" className="text forgot" onClick={() => go('recover')}>
                      Lupa kata sandi?
                    </button>
                  )}
                </div>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <button className="primary wide" disabled={busy}>
                  {busy
                    ? 'Memproses…'
                    : login
                      ? 'Masuk'
                      : signup
                        ? 'Buat akun'
                        : 'Atur ulang kata sandi'}
                </button>
              </form>
              <div className="switch">
                {login ? 'Belum punya akun? ' : 'Sudah punya akun? '}
                <button className="text" onClick={() => go(login ? 'register' : 'login')}>
                  {login ? 'Daftar mahasiswa' : 'Masuk'}
                </button>
              </div>
            </>
          )}
        </div>
        <div className="campus">
          <MapPin />
          Polimedia PSDKU Medan
        </div>
      </section>
      <section className="poster" aria-label="Lab Desain Grafis">
        <div className="posterHead">
          <Monitor /> Polimedia Medan
          <span className="checks" />
        </div>
        <img
          src="/studio.svg"
          width={680}
          height={564}
          decoding="async"
          fetchPriority="high"
          alt="Ilustrasi komputer retro tersenyum dengan stiker pertolongan, papan ketik dan secangkir kopi"
        />
        <div className="posterBase">
          <strong>Lab Desain Grafis</strong>
          <span>LabCare</span>
        </div>
      </section>
    </main>
  )
}
