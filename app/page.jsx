import LabCareClient from '../components/LabCareClient'

async function getInitialData() {
  if (process.env.NEXT_PUBLIC_LAB_PREVIEW === '1') return null
  try {
    const [{ cookies }, { hasLabConfig, openLab }, { loadSessionDashboard }] = await Promise.all([
      import('next/headers'),
      import('../server/database.mjs'),
      import('../server/service.mjs'),
    ])
    if (!hasLabConfig()) return null
    const jar = await cookies()
    const token = jar.get('__Host-labcare')?.value || jar.get('labcare')?.value
    if (!token) return null
    globalThis.labcareDB ??= openLab()
    return await loadSessionDashboard(globalThis.labcareDB, token)
  } catch {
    return null
  }
}

export default async function Page() {
  const initialData = await getInitialData()
  return <LabCareClient initialData={initialData} />
}
