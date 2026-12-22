import { connection } from 'next/server'
import '@fontsource-variable/plus-jakarta-sans'
import './style.css'
export const metadata = {
  title: 'LabCare · Polimedia Medan',
  description: 'Layanan perawatan komputer Lab Desain Grafis Polimedia PSDKU Medan.',
  robots: { index: false, follow: false },
}
export default async function Root({ children }) {
  if (process.env.NEXT_PUBLIC_LAB_PREVIEW !== '1') await connection()
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  )
}
