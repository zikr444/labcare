import { openLab } from '../../../server/database.mjs'
import { handle } from '../../../server/service.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export function POST(request) {
  globalThis.labcareDB ??= openLab()
  return handle(globalThis.labcareDB, request)
}
