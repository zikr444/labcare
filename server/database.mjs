// Lapisan data LabCare di Supabase (PostgREST) memakai fetch bawaan.
// Hanya berjalan di server: SUPABASE_SERVICE_ROLE_KEY tidak boleh
// pernah dikirim ke browser atau diberi awalan NEXT_PUBLIC_.
// Operasi yang butuh atomik (throttle, lapor, servis, ganti kredensial,
// sesi login) memakai fungsi RPC di supabase-schema.sql.

export function hasLabConfig(options = {}) {
  const url = (options.url || process.env.SUPABASE_URL || '').replace(/\/$/, '')
  const key = options.key || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  return Boolean(url && key)
}

export function openLab(options = {}) {
  const url = (options.url || process.env.SUPABASE_URL || '').replace(/\/$/, '')
  const key = options.key || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  const doFetch = options.fetch || globalThis.fetch
  if (!url || !key) {
    throw new Error('Atur SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di environment server.')
  }

  async function request(path, { method = 'GET', body, prefer, headers: extraHeaders } = {}) {
    const response = await doFetch(url + '/rest/v1/' + path, {
      method,
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {}
    if (!response.ok) {
      const error = new Error(data?.message || 'Supabase menolak permintaan.')
      error.code = data?.code
      error.status = response.status
      throw error
    }
    return data
  }
  const rpc = (name, args) => request('rpc/' + name, { method: 'POST', body: args })
  const eq = (column, value) => column + '=eq.' + encodeURIComponent(value)

  // Ambil seluruh baris melampaui batas default 1000 baris PostgREST.
  // Bila data < 1000 baris, hanya 1 permintaan HTTP yang dikirim.
  async function fetchAll(path, pageSize = 1000) {
    const all = []
    for (let offset = 0; ; offset += pageSize) {
      const page = await request(path, {
        headers: {
          'Range-Unit': 'items',
          Range: offset + '-' + (offset + pageSize - 1),
        },
      })
      if (!Array.isArray(page) || page.length === 0) break
      all.push(...page)
      if (page.length < pageSize) break
    }
    return all
  }

  return {
    async getUser(username) {
      const rows = await request('lc_users?select=*&' + eq('username', username) + '&limit=1')
      return rows[0] || null
    },
    // false bila username sudah dipakai (konflik unik 23505).
    async insertUser(row) {
      try {
        await request('lc_users', { method: 'POST', body: row, prefer: 'return=minimal' })
        return true
      } catch (error) {
        if (error.code === '23505') return false
        throw error
      }
    },
    changeCredentials: (id, oldPassword, oldRecovery, password, recovery) =>
      rpc('lc_change_credentials', {
        p_id: id,
        p_old_password: oldPassword,
        p_old_recovery: oldRecovery,
        p_password: password,
        p_recovery: recovery,
      }),
    throttle: (bucket, seconds) => rpc('lc_throttle', { p_bucket: bucket, p_seconds: seconds }),
    async cleanup(now) {
      await Promise.all([
        request('lc_limits?until=lte.' + now, { method: 'DELETE', prefer: 'return=minimal' }),
        request(
          'lc_sessions?or=(expires.lte.' + now + ',seen.lte.' + (now - 1800000) + ')',
          { method: 'DELETE', prefer: 'return=minimal' },
        ),
      ])
    },
    loginSession: (args) =>
      rpc('lc_login_session', {
        p_user: args.user,
        p_password: args.password,
        p_digest: args.digest,
        p_expires: args.expires,
        p_now: args.now,
        p_old_digest: args.oldDigest || null,
        p_bucket: args.bucket,
      }),
    async sessionUser(digest, now) {
      const rows = await request(
        'lc_sessions?select=owner,lc_users(*)&' +
          eq('digest', digest) +
          '&expires=gt.' +
          now +
          '&seen=gt.' +
          (now - 1800000) +
          '&limit=1',
      )
      return rows[0]?.lc_users || null
    },
    async touchSession(digest, now) {
      await request('lc_sessions?' + eq('digest', digest), {
        method: 'PATCH',
        body: { seen: now },
        prefer: 'return=minimal',
      })
    },
    async deleteSession(digest) {
      await request('lc_sessions?' + eq('digest', digest), {
        method: 'DELETE',
        prefer: 'return=minimal',
      })
    },
    report: (args) =>
      rpc('lc_report', {
        p_owner: args.owner,
        p_pc: args.pc,
        p_kind: args.kind,
        p_description: args.description,
        p_now: args.now,
      }),
    service: (args) =>
      rpc('lc_service', {
        p_id: args.id,
        p_version: args.version,
        p_stage: args.stage,
        p_note: args.note,
        p_handler: args.handler,
        p_now: args.now,
      }),
    async dashboard(viewer) {
      const staff = viewer.role === 'teknisi'
      const filter = staff ? '' : '&' + eq('owner', viewer.id)
      const queries = [
        fetchAll(
          'lc_tickets?select=id,pc,kind,description,stage,note,created,updated,version,' +
            'reporter:lc_users!owner(name,username),handler:lc_users!handler(name)' +
            filter +
            '&order=created.desc,id.desc',
        ),
        fetchAll(
          'lc_events?select=ticket,time,stage,note,actor:lc_users!actor(name),' +
            'lc_tickets!inner(owner)' +
            (staff ? '' : '&' + eq('lc_tickets.owner', viewer.id)) +
            '&order=id.asc',
        ),
      ]
      // Teknisi sudah memuat seluruh tiket di query pertama, tidak perlu query ke-3.
      if (!staff) {
        queries.push(fetchAll('lc_tickets?select=pc,kind,stage&stage=neq.2'))
      }
      const [ticketRows, eventRows, fetchedActiveRows] = await Promise.all(queries)
      const tickets = ticketRows.map(({ reporter, handler, ...t }) => ({
        ...t,
        reporter: reporter?.name,
        login: reporter?.username,
        handler: handler?.name ?? null,
      }))
      const events = eventRows.map(({ actor, lc_tickets, ...e }) => ({
        ...e,
        actor: actor?.name,
      }))
      const activeSource = staff
        ? ticketRows.filter((t) => t.stage !== 2).map(({ pc, kind, stage }) => ({ pc, kind, stage }))
        : fetchedActiveRows
      const seen = new Set()
      const active = activeSource.filter((row) => {
        const k = row.pc + '|' + row.kind + '|' + row.stage
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      return { tickets, events, active }
    },
    close() {},
  }
}
