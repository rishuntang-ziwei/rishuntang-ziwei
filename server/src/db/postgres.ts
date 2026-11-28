import bcrypt from 'bcryptjs'
import pg from 'pg'
import type { AdminAuditAction, AdminAuditLogInput, PublicAdminAuditLog } from '../adminAuditLog.js'
import { LIFETIME_MEMBERSHIP_EXPIRY } from '../paymentPlans.js'
import type {
  ChartGroupShareRow,
  PublicUser,
  SavedChartDetail,
  SavedChartPayload,
  SavedChartRow,
  SavedChartSummary,
  ShareRecipientGroupDetail,
  ShareRecipientGroupSummary,
  UserRow,
  PaymentOrderRow,
} from '../types.js'
import { mapPaymentOrderRow, mapSavedChartRow, mapUserRow, parseSavedChartPayload, toIsoString, toPublicUser, toSavedChartDetail, toSavedChartSummary } from './shared.js'
import { resolveMembershipGrant } from '../membershipGrant.js'
import { canGenerateChartToday, dailyChartQuotaForUser, taipeiDateString } from '../chartQuota.js'
import { GUEST_DAILY_AI_LIMIT } from '../guestQuota.js'

const { Pool } = pg

let pool: pg.Pool

function useSsl() {
  if (process.env.PGSSLMODE === 'require') return { rejectUnauthorized: false }
  const url = process.env.DATABASE_URL ?? ''
  if (
    url.includes('render.com') ||
    url.includes('neon.tech') ||
    url.includes('supabase.co') ||
    url.includes('sslmode=require')
  ) {
    return { rejectUnauthorized: false }
  }
  return undefined
}

export async function initDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL 未設定')
  }

  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: useSsl(),
  })

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      approved_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS saved_charts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_name TEXT NOT NULL,
      gender TEXT NOT NULL CHECK(gender IN ('男', '女')),
      bazi TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_saved_charts_user_name ON saved_charts(user_id, subject_name);
    CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS star_draw_enabled BOOLEAN NOT NULL DEFAULT FALSE
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS star_draw_requested_at TIMESTAMPTZ
  `)

  await pool.query(`
    ALTER TABLE saved_charts
    ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS chart_groups (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(user_id, name)
    )
  `)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_chart_groups_user ON chart_groups(user_id)`)
  await pool.query(`
    ALTER TABLE saved_charts
    ADD COLUMN IF NOT EXISTS group_id INTEGER REFERENCES chart_groups(id) ON DELETE SET NULL
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS chart_group_shares (
      id SERIAL PRIMARY KEY,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_group_id INTEGER NOT NULL REFERENCES chart_groups(id) ON DELETE CASCADE,
      recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mirror_group_id INTEGER REFERENCES chart_groups(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(owner_user_id, source_group_id, recipient_user_id)
    )
  `)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_chart_group_shares_recipient ON chart_group_shares(recipient_user_id)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_chart_group_shares_mirror ON chart_group_shares(mirror_group_id)`)
  await pool.query(`
    ALTER TABLE saved_charts
    ADD COLUMN IF NOT EXISTS share_id INTEGER REFERENCES chart_group_shares(id) ON DELETE CASCADE
  `)
  await pool.query(`
    ALTER TABLE saved_charts
    ADD COLUMN IF NOT EXISTS shared_from_chart_id INTEGER
  `)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_saved_charts_share ON saved_charts(share_id)`)
  await pool.query(`
    ALTER TABLE chart_group_shares
    ADD COLUMN IF NOT EXISTS source_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  `)
  await pool.query(`
    ALTER TABLE chart_group_shares
    ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS share_recipient_groups (
      id SERIAL PRIMARY KEY,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(owner_user_id, name)
    )
  `)
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_share_recipient_groups_owner ON share_recipient_groups(owner_user_id)`,
  )
  await pool.query(`
    CREATE TABLE IF NOT EXISTS share_recipient_group_members (
      group_id INTEGER NOT NULL REFERENCES share_recipient_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (group_id, user_id)
    )
  `)
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_share_recipient_group_members_user ON share_recipient_group_members(user_id)`,
  )

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS membership_plan TEXT
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS membership_expires_at TIMESTAMPTZ
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS birth_payload TEXT
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS daily_chart_gen_date TEXT
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS daily_chart_gen_count INTEGER NOT NULL DEFAULT 0
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS daily_chart_limit INTEGER NOT NULL DEFAULT 3
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS saved_chart_limit INTEGER NOT NULL DEFAULT 0
  `)

  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT FALSE
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS guest_ai_usage (
      ip TEXT NOT NULL,
      usage_date TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (ip, usage_date)
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_orders (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      merchant_order_no TEXT NOT NULL UNIQUE,
      plan_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed')),
      newebpay_trade_no TEXT,
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      admin_name TEXT NOT NULL,
      target_user_id INTEGER,
      target_user_name TEXT,
      action TEXT NOT NULL,
      details TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON admin_audit_logs(created_at DESC)
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trusted_devices (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      label TEXT,
      user_agent TEXT,
      last_used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMPTZ,
      UNIQUE(user_id, device_id)
    )
  `)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON trusted_devices(user_id)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_trusted_devices_device ON trusted_devices(device_id)`)

  console.log('[db] PostgreSQL 就緒')
}

export async function getDbInfo() {
  const result = await pool.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users')
  return {
    driver: 'postgres' as const,
    userCount: Number(result.rows[0]?.count ?? 0),
    persistent: true,
  }
}

export async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  const result = await pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [email])
  const row = result.rows[0]
  return row ? mapUserRow(row) : undefined
}

export async function findUserById(id: number): Promise<UserRow | undefined> {
  const result = await pool.query('SELECT * FROM users WHERE id = $1', [id])
  const row = result.rows[0]
  return row ? mapUserRow(row) : undefined
}

export async function createUser(input: {
  name: string
  phone: string
  email: string
  passwordHash: string
  birthPayload: SavedChartPayload
}): Promise<PublicUser> {
  const result = await pool.query(
    `INSERT INTO users (name, phone, email, password_hash, status, role, approved_at, birth_payload)
     VALUES ($1, $2, LOWER($3), $4, 'approved', 'user', NOW(), $5)
     RETURNING id`,
    [
      input.name.trim(),
      input.phone.trim(),
      input.email.trim(),
      input.passwordHash,
      JSON.stringify(input.birthPayload),
    ],
  )
  const row = await findUserById(Number(result.rows[0].id))
  if (!row) throw new Error('建立使用者失敗')
  return toPublicUser(row)
}

export async function listUsers(): Promise<PublicUser[]> {
  const result = await pool.query('SELECT * FROM users ORDER BY created_at DESC')
  return result.rows.map((row) => toPublicUser(mapUserRow(row)))
}

export async function updateUserStatus(
  id: number,
  status: 'approved' | 'rejected',
): Promise<PublicUser | undefined> {
  const approvedAt = status === 'approved' ? new Date().toISOString() : null
  await pool.query(`UPDATE users SET status = $1, approved_at = $2 WHERE id = $3 AND role = 'user'`, [
    status,
    approvedAt,
    id,
  ])
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function updateUserPassword(id: number, passwordHash: string): Promise<PublicUser | undefined> {
  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, id])
  await revokeAllTrustedDevicesForUser(id)
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function updateUserName(id: number, name: string): Promise<PublicUser | undefined> {
  const trimmed = name.trim()
  if (!trimmed) return undefined
  const existing = await findUserById(id)
  if (!existing) return undefined
  let birthPayload = existing.birth_payload
  if (birthPayload) {
    try {
      const payload = parseSavedChartPayload(birthPayload)
      payload.name = trimmed
      birthPayload = JSON.stringify(payload)
    } catch {
      // keep original birth_payload if malformed
    }
  }
  await pool.query('UPDATE users SET name = $1, birth_payload = $2 WHERE id = $3', [
    trimmed,
    birthPayload,
    id,
  ])
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function countAdmins(): Promise<number> {
  const result = await pool.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users WHERE role = 'admin'")
  return Number(result.rows[0]?.count ?? 0)
}

export async function updateUserRole(id: number, role: 'user' | 'admin'): Promise<PublicUser | undefined> {
  if (role === 'admin') {
    await pool.query(
      `UPDATE users
       SET role = 'admin', status = 'approved', approved_at = COALESCE(approved_at, NOW())
       WHERE id = $1`,
      [id],
    )
  } else {
    await pool.query(`UPDATE users SET role = 'user', is_super_admin = FALSE WHERE id = $1`, [id])
    await revokeAllTrustedDevicesForUser(id)
  }
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function setUserSuperAdmin(id: number, enabled: boolean): Promise<PublicUser | undefined> {
  await pool.query(
    `UPDATE users
     SET role = 'admin', is_super_admin = $1, status = 'approved',
         approved_at = COALESCE(approved_at, NOW())
     WHERE id = $2`,
    [enabled, id],
  )
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function countActiveTrustedDevices(userId: number): Promise<number> {
  const result = await pool.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM trusted_devices WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  )
  return Number(result.rows[0]?.count ?? 0)
}

export async function upsertTrustedDevice(input: {
  userId: number
  deviceId: string
  tokenHash: string
  label?: string | null
  userAgent?: string | null
}): Promise<number> {
  const now = new Date().toISOString()
  const existing = await pool.query<{ id: number }>(
    'SELECT id FROM trusted_devices WHERE user_id = $1 AND device_id = $2',
    [input.userId, input.deviceId],
  )
  if (existing.rows[0]) {
    await pool.query(
      `UPDATE trusted_devices
       SET token_hash = $1, label = COALESCE($2, label), user_agent = $3, last_used_at = $4, revoked_at = NULL
       WHERE id = $5`,
      [input.tokenHash, input.label ?? null, input.userAgent ?? null, now, existing.rows[0].id],
    )
    return existing.rows[0].id
  }
  const result = await pool.query<{ id: number }>(
    `INSERT INTO trusted_devices (user_id, device_id, token_hash, label, user_agent, last_used_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [input.userId, input.deviceId, input.tokenHash, input.label ?? null, input.userAgent ?? null, now],
  )
  return Number(result.rows[0].id)
}

export async function findActiveTrustedDevice(deviceId: string) {
  const result = await pool.query(
    `SELECT td.*, u.name AS user_name, u.email AS user_email, u.role AS user_role, u.is_super_admin
     FROM trusted_devices td
     JOIN users u ON u.id = td.user_id
     WHERE td.device_id = $1 AND td.revoked_at IS NULL`,
    [deviceId],
  )
  return result.rows[0] as Record<string, unknown> | undefined
}

export async function touchTrustedDevice(id: number) {
  await pool.query('UPDATE trusted_devices SET last_used_at = NOW() WHERE id = $1', [id])
}

export async function listTrustedDevices(userId?: number) {
  const result = userId
    ? await pool.query(
        `SELECT td.*, u.name AS user_name, u.email AS user_email
         FROM trusted_devices td
         JOIN users u ON u.id = td.user_id
         WHERE td.user_id = $1 AND td.revoked_at IS NULL
         ORDER BY td.last_used_at DESC NULLS LAST, td.created_at DESC`,
        [userId],
      )
    : await pool.query(
        `SELECT td.*, u.name AS user_name, u.email AS user_email
         FROM trusted_devices td
         JOIN users u ON u.id = td.user_id
         WHERE td.revoked_at IS NULL
         ORDER BY td.last_used_at DESC NULLS LAST, td.created_at DESC`,
      )
  return result.rows as Record<string, unknown>[]
}

export async function revokeTrustedDevice(id: number): Promise<boolean> {
  const result = await pool.query(
    'UPDATE trusted_devices SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL',
    [id],
  )
  return (result.rowCount ?? 0) > 0
}

export async function revokeAllTrustedDevicesForUser(userId: number) {
  await pool.query(
    'UPDATE trusted_devices SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  )
}

export async function updateUserStarDraw(id: number, enabled: boolean): Promise<PublicUser | undefined> {
  await pool.query(
    `UPDATE users
     SET star_draw_enabled = $1,
         star_draw_requested_at = CASE WHEN $1 THEN NULL ELSE star_draw_requested_at END
     WHERE id = $2 AND role = 'user'`,
    [enabled, id],
  )
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function updateUserDailyChartLimit(
  id: number,
  limit: number,
): Promise<PublicUser | undefined> {
  await pool.query(`UPDATE users SET daily_chart_limit = $1 WHERE id = $2 AND role = 'user'`, [
    limit,
    id,
  ])
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function updateUserSavedChartLimit(
  id: number,
  limit: number,
): Promise<PublicUser | undefined> {
  await pool.query(`UPDATE users SET saved_chart_limit = $1 WHERE id = $2 AND role = 'user'`, [
    limit,
    id,
  ])
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

/** Own charts only — shared teacher mirrors (share_id set) do not count */
export async function countOwnSavedCharts(userId: number): Promise<number> {
  const result = await pool.query<{ c: string }>(
    `SELECT COUNT(*)::text AS c FROM saved_charts WHERE user_id = $1 AND share_id IS NULL`,
    [userId],
  )
  return Number(result.rows[0]?.c ?? 0)
}

export async function requestUserStarDraw(id: number): Promise<PublicUser | undefined> {
  await pool.query(
    `UPDATE users
     SET star_draw_requested_at = COALESCE(star_draw_requested_at, NOW())
     WHERE id = $1 AND role = 'user' AND star_draw_enabled = FALSE`,
    [id],
  )
  const row = await findUserById(id)
  return row ? toPublicUser(row) : undefined
}

export async function deleteUser(id: number): Promise<boolean> {
  const result = await pool.query('DELETE FROM users WHERE id = $1', [id])
  return (result.rowCount ?? 0) > 0
}

function mapSavedChartListRow(row: Record<string, unknown>): SavedChartSummary {
  return toSavedChartSummary(mapSavedChartRow(row), {
    group_name: row.group_name != null ? String(row.group_name) : null,
  })
}

export async function listSavedChartsByUser(
  userId: number,
  search?: string,
  groupId?: number,
): Promise<SavedChartSummary[]> {
  const q = search?.trim()
  const like = q ? `%${q}%` : null
  const result = await pool.query(
    `SELECT sc.*, cg.name AS group_name
     FROM saved_charts sc
     LEFT JOIN chart_groups cg ON cg.id = sc.group_id
     WHERE sc.user_id = $1
       AND ($2::int IS NULL OR sc.group_id = $2)
       AND (
         $3::text IS NULL
         OR sc.subject_name ILIKE $3
         OR sc.phone ILIKE $3
         OR cg.name ILIKE $3
       )
     ORDER BY sc.updated_at DESC, sc.id DESC`,
    [userId, groupId ?? null, like],
  )
  return result.rows.map((row) => mapSavedChartListRow(row as Record<string, unknown>))
}

export async function listChartGroupsByUser(userId: number): Promise<import('../types.js').ChartGroupSummary[]> {
  const result = await pool.query(
    `SELECT g.id, g.name, g.created_at, g.updated_at,
            COUNT(sc.id)::int AS chart_count,
            cgs.id AS incoming_share_id,
            ou.name AS share_owner_name,
            cgs.source_updated_at AS share_source_updated_at,
            cgs.last_synced_at AS share_last_synced_at
     FROM chart_groups g
     LEFT JOIN saved_charts sc ON sc.group_id = g.id AND sc.user_id = g.user_id
     LEFT JOIN chart_group_shares cgs ON cgs.mirror_group_id = g.id AND cgs.recipient_user_id = g.user_id
     LEFT JOIN users ou ON ou.id = cgs.owner_user_id
     WHERE g.user_id = $1
     GROUP BY g.id, cgs.id, ou.name
     ORDER BY g.name ASC`,
    [userId],
  )
  return result.rows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    chartCount: Number(row.chart_count ?? 0),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    isSharedIncoming: row.incoming_share_id != null,
    incomingShareId: row.incoming_share_id != null ? Number(row.incoming_share_id) : null,
    shareOwnerName: row.share_owner_name != null ? String(row.share_owner_name) : null,
    shareSourceUpdatedAt:
      row.share_source_updated_at != null ? new Date(row.share_source_updated_at).toISOString() : null,
    shareLastSyncedAt:
      row.share_last_synced_at != null ? new Date(row.share_last_synced_at).toISOString() : null,
    shareNeedsSync: computeShareNeedsSync(row.share_source_updated_at, row.share_last_synced_at),
  }))
}

function computeShareNeedsSync(sourceUpdated: unknown, lastSynced: unknown): boolean {
  if (sourceUpdated == null) return false
  if (lastSynced == null) return true
  const sourceMs = new Date(String(sourceUpdated)).getTime()
  const syncedMs = new Date(String(lastSynced)).getTime()
  if (Number.isNaN(sourceMs)) return false
  if (Number.isNaN(syncedMs)) return true
  return sourceMs > syncedMs
}

export async function createChartGroup(userId: number, name: string): Promise<import('../types.js').ChartGroupSummary> {
  const trimmed = name.trim()
  const result = await pool.query(
    `INSERT INTO chart_groups (user_id, name) VALUES ($1, $2) RETURNING id, name, created_at, updated_at`,
    [userId, trimmed],
  )
  const row = result.rows[0]
  return {
    id: Number(row.id),
    name: String(row.name),
    chartCount: 0,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

export async function findChartGroupForUser(
  groupId: number,
  userId: number,
): Promise<{ id: number; name: string } | undefined> {
  const result = await pool.query('SELECT id, name FROM chart_groups WHERE id = $1 AND user_id = $2', [
    groupId,
    userId,
  ])
  const row = result.rows[0]
  if (!row) return undefined
  return { id: Number(row.id), name: String(row.name) }
}

export async function renameChartGroup(
  groupId: number,
  userId: number,
  name: string,
): Promise<import('../types.js').ChartGroupSummary | undefined> {
  const trimmed = name.trim()
  const result = await pool.query(
    `UPDATE chart_groups SET name = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3`,
    [trimmed, groupId, userId],
  )
  if ((result.rowCount ?? 0) === 0) return undefined
  const groups = await listChartGroupsByUser(userId)
  return groups.find((g) => g.id === groupId)
}

export async function deleteChartGroup(groupId: number, userId: number): Promise<boolean> {
  const incoming = await pool.query(
    'SELECT id FROM chart_group_shares WHERE mirror_group_id = $1 AND recipient_user_id = $2',
    [groupId, userId],
  )
  if ((incoming.rowCount ?? 0) > 0) return false
  const result = await pool.query('DELETE FROM chart_groups WHERE id = $1 AND user_id = $2', [groupId, userId])
  return (result.rowCount ?? 0) > 0
}

export async function assignChartsToGroup(
  userId: number,
  groupId: number,
  chartIds: number[],
): Promise<number> {
  const group = await findChartGroupForUser(groupId, userId)
  if (!group) return 0
  let updated = 0
  for (const chartId of chartIds) {
    const chart = await findSavedChartForUser(chartId, userId)
    if (!chart || chart.share_id != null) continue
    const result = await pool.query(
      `UPDATE saved_charts SET group_id = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3`,
      [groupId, chartId, userId],
    )
    updated += result.rowCount ?? 0
  }
  await pool.query(`UPDATE chart_groups SET updated_at = NOW() WHERE id = $1`, [groupId])
  await bumpChartGroupSharesSourceUpdated(groupId)
  return updated
}

export async function removeChartsFromGroup(userId: number, chartIds: number[]): Promise<number> {
  let updated = 0
  const touchedGroups = new Set<number>()
  for (const chartId of chartIds) {
    const chart = await findSavedChartForUser(chartId, userId)
    if (chart?.group_id != null) touchedGroups.add(chart.group_id)
    const result = await pool.query(
      `UPDATE saved_charts SET group_id = NULL, updated_at = NOW()
       WHERE id = $1 AND user_id = $2 AND share_id IS NULL`,
      [chartId, userId],
    )
    updated += result.rowCount ?? 0
  }
  for (const gid of touchedGroups) {
    await bumpChartGroupSharesSourceUpdated(gid)
  }
  return updated
}

export async function findSavedChartById(id: number): Promise<SavedChartRow | undefined> {
  const result = await pool.query('SELECT * FROM saved_charts WHERE id = $1', [id])
  const row = result.rows[0]
  return row ? mapSavedChartRow(row) : undefined
}

export async function findSavedChartForUser(id: number, userId: number): Promise<SavedChartRow | undefined> {
  const result = await pool.query('SELECT * FROM saved_charts WHERE id = $1 AND user_id = $2', [id, userId])
  const row = result.rows[0]
  return row ? mapSavedChartRow(row) : undefined
}

export async function createSavedChart(userId: number, payload: SavedChartPayload): Promise<SavedChartDetail> {
  const name = payload.name.trim()
  const bazi = payload.bazi.trim()
  const payloadJson = JSON.stringify(payload)
  const result = await pool.query(
    `INSERT INTO saved_charts (user_id, subject_name, gender, bazi, payload)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [userId, name, payload.gender, bazi, payloadJson],
  )
  const row = await findSavedChartById(Number(result.rows[0].id))
  if (!row) throw new Error('儲存命盤失敗')
  return toSavedChartDetail(row)
}

export async function deleteSavedChart(id: number, userId: number): Promise<boolean> {
  const existing = await findSavedChartForUser(id, userId)
  if (!existing) return false
  const result = await pool.query(
    'DELETE FROM saved_charts WHERE id = $1 AND user_id = $2 AND share_id IS NULL',
    [id, userId],
  )
  if ((result.rowCount ?? 0) > 0 && existing.group_id != null) {
    await bumpChartGroupSharesSourceUpdated(existing.group_id)
  }
  return (result.rowCount ?? 0) > 0
}

export async function updateSavedChart(
  id: number,
  userId: number,
  updates: { phone?: string; payload?: SavedChartPayload },
): Promise<SavedChartDetail | undefined> {
  const existing = await findSavedChartForUser(id, userId)
  if (!existing) return undefined
  if (existing.share_id != null) return undefined

  const phone = updates.phone !== undefined ? updates.phone.trim() : existing.phone ?? ''
  const payload = updates.payload ?? parseSavedChartPayload(existing.payload)
  const payloadJson = JSON.stringify(payload)

  const result = await pool.query(
    `UPDATE saved_charts
     SET subject_name = $1, gender = $2, bazi = $3, payload = $4, phone = $5, updated_at = NOW()
     WHERE id = $6 AND user_id = $7`,
    [payload.name.trim(), payload.gender, payload.bazi.trim(), payloadJson, phone, id, userId],
  )
  if ((result.rowCount ?? 0) === 0) return undefined
  if (existing.group_id != null) {
    await bumpChartGroupSharesSourceUpdated(existing.group_id)
  }
  const row = await findSavedChartForUser(id, userId)
  return row ? toSavedChartDetail(row) : undefined
}

export async function getSavedChartDetailForUser(
  chartId: number,
  userId: number,
): Promise<SavedChartDetail | undefined> {
  const row = await findSavedChartForUser(chartId, userId)
  return row ? toSavedChartDetail(row) : undefined
}

export async function createPaymentOrder(
  userId: number,
  merchantOrderNo: string,
  planId: string,
  amount: number,
): Promise<PaymentOrderRow> {
  const result = await pool.query(
    `INSERT INTO payment_orders (user_id, merchant_order_no, plan_id, amount, status)
     VALUES ($1, $2, $3, $4, 'pending')
     RETURNING *`,
    [userId, merchantOrderNo, planId, amount],
  )
  return mapPaymentOrderRow(result.rows[0])
}

export async function findPaymentOrderByMerchantOrderNo(
  merchantOrderNo: string,
): Promise<PaymentOrderRow | undefined> {
  const result = await pool.query('SELECT * FROM payment_orders WHERE merchant_order_no = $1', [merchantOrderNo])
  const row = result.rows[0]
  return row ? mapPaymentOrderRow(row) : undefined
}

export async function markPaymentOrderPaid(
  merchantOrderNo: string,
  newebpayTradeNo: string,
): Promise<PaymentOrderRow | undefined> {
  const result = await pool.query(
    `UPDATE payment_orders
     SET status = 'paid', newebpay_trade_no = $2, paid_at = NOW()
     WHERE merchant_order_no = $1 AND status = 'pending'
     RETURNING *`,
    [merchantOrderNo, newebpayTradeNo],
  )
  const row = result.rows[0]
  return row ? mapPaymentOrderRow(row) : undefined
}

export async function grantUserMembership(userId: number, planId: string): Promise<PublicUser | undefined> {
  const user = await findUserById(userId)
  if (!user || user.role !== 'user') return undefined

  const grant = resolveMembershipGrant(user, planId)
  if (!grant) return undefined

  const result = await pool.query(
    `UPDATE users
     SET status = 'approved',
         approved_at = COALESCE(approved_at, NOW()),
         membership_plan = $2,
         membership_expires_at = $3
     WHERE id = $1
     RETURNING *`,
    [userId, grant.planId, grant.expiresAt],
  )
  const row = result.rows[0]
  return row ? toPublicUser(mapUserRow(row)) : undefined
}

export async function revokeUserMembership(userId: number): Promise<PublicUser | undefined> {
  const user = await findUserById(userId)
  if (!user || user.role !== 'user') return undefined

  const result = await pool.query(
    `UPDATE users
     SET membership_plan = NULL,
         membership_expires_at = NULL
     WHERE id = $1
     RETURNING *`,
    [userId],
  )
  const row = result.rows[0]
  return row ? toPublicUser(mapUserRow(row)) : undefined
}

function mapAuditLogRow(row: Record<string, unknown>): PublicAdminAuditLog {
  let details: Record<string, unknown> | null = null
  if (row.details != null && String(row.details).trim()) {
    try {
      details = JSON.parse(String(row.details)) as Record<string, unknown>
    } catch {
      details = null
    }
  }
  return {
    id: Number(row.id),
    adminId: Number(row.admin_id),
    adminName: String(row.admin_name),
    targetUserId: row.target_user_id != null ? Number(row.target_user_id) : null,
    targetUserName: row.target_user_name != null ? String(row.target_user_name) : null,
    action: String(row.action) as AdminAuditAction,
    details,
    createdAt: toIsoString(row.created_at),
  }
}

export async function createAdminAuditLog(input: AdminAuditLogInput): Promise<PublicAdminAuditLog> {
  const details = input.details ? JSON.stringify(input.details) : null
  const result = await pool.query(
    `INSERT INTO admin_audit_logs (admin_id, admin_name, target_user_id, target_user_name, action, details)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      input.adminId,
      input.adminName,
      input.targetUserId ?? null,
      input.targetUserName ?? null,
      input.action,
      details,
    ],
  )
  return mapAuditLogRow(result.rows[0])
}

export async function listAdminAuditLogs(limit = 50): Promise<PublicAdminAuditLog[]> {
  const result = await pool.query(
    `SELECT * FROM admin_audit_logs ORDER BY created_at DESC, id DESC LIMIT $1`,
    [Math.min(Math.max(limit, 1), 200)],
  )
  return result.rows.map((row) => mapAuditLogRow(row))
}

export async function setUserMembershipExpiry(
  userId: number,
  expiresAt: string | null,
): Promise<PublicUser | undefined> {
  const user = await findUserById(userId)
  if (!user || user.role !== 'user') return undefined

  let planId = user.membership_plan
  if (!expiresAt) {
    planId = null
  } else if (expiresAt === LIFETIME_MEMBERSHIP_EXPIRY) {
    planId = 'member_lifetime'
  } else if (!planId) {
    planId = 'member_monthly'
  }

  const result = await pool.query(
    `UPDATE users
     SET status = 'approved',
         approved_at = COALESCE(approved_at, NOW()),
         membership_plan = $2,
         membership_expires_at = $3
     WHERE id = $1
     RETURNING *`,
    [userId, planId, expiresAt],
  )
  const row = result.rows[0]
  return row ? toPublicUser(mapUserRow(row)) : undefined
}

export async function fulfillPaymentOrder(order: PaymentOrderRow): Promise<PublicUser | undefined> {
  return grantUserMembership(order.user_id, order.plan_id)
}

export async function consumeDailyChartGeneration(userId: number) {
  const row = await findUserById(userId)
  if (!row) throw new Error('找不到使用者')

  const unlimited = dailyChartQuotaForUser(row) === null
  if (unlimited) {
    return { allowed: true as const, quota: null }
  }

  if (!canGenerateChartToday(row)) {
    return { allowed: false as const, quota: dailyChartQuotaForUser(row)! }
  }

  const today = taipeiDateString()
  const nextCount = row.daily_chart_gen_date === today ? row.daily_chart_gen_count + 1 : 1

  await pool.query(
    `UPDATE users SET daily_chart_gen_date = $1, daily_chart_gen_count = $2 WHERE id = $3`,
    [today, nextCount, userId],
  )

  const updated = await findUserById(userId)
  if (!updated) throw new Error('找不到使用者')
  return { allowed: true as const, quota: dailyChartQuotaForUser(updated)! }
}

export async function getGuestAiQuota(ip: string) {
  const today = taipeiDateString()
  const limit = GUEST_DAILY_AI_LIMIT
  const existing = await pool.query<{ count: number }>(
    'SELECT count FROM guest_ai_usage WHERE ip = $1 AND usage_date = $2',
    [ip, today],
  )
  const used = existing.rows[0]?.count ?? 0
  return {
    allowed: used < limit,
    quota: { used, limit, remaining: Math.max(0, limit - used) },
  }
}

export async function incrementGuestAiQuota(ip: string) {
  const today = taipeiDateString()
  const limit = GUEST_DAILY_AI_LIMIT
  const existing = await pool.query<{ count: number }>(
    'SELECT count FROM guest_ai_usage WHERE ip = $1 AND usage_date = $2',
    [ip, today],
  )
  const used = existing.rows[0]?.count ?? 0
  const next = used + 1
  await pool.query(
    `INSERT INTO guest_ai_usage (ip, usage_date, count) VALUES ($1, $2, $3)
     ON CONFLICT (ip, usage_date) DO UPDATE SET count = EXCLUDED.count`,
    [ip, today, next],
  )
  return { used: next, limit, remaining: Math.max(0, limit - next) }
}

function mapChartGroupShareRow(row: Record<string, unknown>): ChartGroupShareRow {
  return {
    id: Number(row.id),
    owner_user_id: Number(row.owner_user_id),
    source_group_id: Number(row.source_group_id),
    recipient_user_id: Number(row.recipient_user_id),
    mirror_group_id: row.mirror_group_id != null ? Number(row.mirror_group_id) : null,
    source_updated_at: toIsoString(row.source_updated_at ?? row.updated_at),
    last_synced_at: row.last_synced_at != null ? toIsoString(row.last_synced_at) : null,
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  }
}

export async function bumpChartGroupSharesSourceUpdated(sourceGroupId: number): Promise<void> {
  await pool.query(
    `UPDATE chart_group_shares SET source_updated_at = NOW(), updated_at = NOW() WHERE source_group_id = $1`,
    [sourceGroupId],
  )
}

export async function setChartGroupShareLastSynced(shareId: number): Promise<void> {
  await pool.query(
    `UPDATE chart_group_shares SET last_synced_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [shareId],
  )
}

export async function findChartGroupShareByTriple(
  ownerUserId: number,
  sourceGroupId: number,
  recipientUserId: number,
): Promise<ChartGroupShareRow | undefined> {
  const result = await pool.query(
    `SELECT * FROM chart_group_shares
     WHERE owner_user_id = $1 AND source_group_id = $2 AND recipient_user_id = $3`,
    [ownerUserId, sourceGroupId, recipientUserId],
  )
  const row = result.rows[0]
  return row ? mapChartGroupShareRow(row as Record<string, unknown>) : undefined
}

export async function findChartGroupShareById(shareId: number): Promise<ChartGroupShareRow | undefined> {
  const result = await pool.query('SELECT * FROM chart_group_shares WHERE id = $1', [shareId])
  const row = result.rows[0]
  return row ? mapChartGroupShareRow(row as Record<string, unknown>) : undefined
}

export async function createChartGroupShareRecord(
  ownerUserId: number,
  sourceGroupId: number,
  recipientUserId: number,
): Promise<ChartGroupShareRow> {
  const result = await pool.query(
    `INSERT INTO chart_group_shares (owner_user_id, source_group_id, recipient_user_id)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [ownerUserId, sourceGroupId, recipientUserId],
  )
  const row = result.rows[0]
  if (!row) throw new Error('建立分享關係失敗')
  return mapChartGroupShareRow(row as Record<string, unknown>)
}

export async function setChartGroupShareMirrorGroup(shareId: number, mirrorGroupId: number): Promise<void> {
  await pool.query(`UPDATE chart_group_shares SET mirror_group_id = $1, updated_at = NOW() WHERE id = $2`, [
    mirrorGroupId,
    shareId,
  ])
}

export async function touchChartGroupShareUpdatedAt(shareId: number): Promise<void> {
  await pool.query(`UPDATE chart_group_shares SET updated_at = NOW() WHERE id = $1`, [shareId])
}

export async function listMirroredChartsByShareId(shareId: number): Promise<SavedChartRow[]> {
  const result = await pool.query('SELECT * FROM saved_charts WHERE share_id = $1 ORDER BY id ASC', [shareId])
  return result.rows.map((row) => mapSavedChartRow(row as Record<string, unknown>))
}

export async function insertMirroredSavedChart(
  userId: number,
  payload: SavedChartPayload,
  phone: string,
  groupId: number,
  shareId: number,
  sharedFromChartId: number,
): Promise<SavedChartDetail> {
  const name = payload.name.trim()
  const bazi = payload.bazi.trim()
  const payloadJson = JSON.stringify(payload)
  const result = await pool.query(
    `INSERT INTO saved_charts (user_id, subject_name, gender, bazi, payload, phone, group_id, share_id, shared_from_chart_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [userId, name, payload.gender, bazi, payloadJson, phone.trim(), groupId, shareId, sharedFromChartId],
  )
  const row = await findSavedChartById(Number(result.rows[0].id))
  if (!row) throw new Error('建立分享命盤失敗')
  return toSavedChartDetail(row)
}

export async function updateMirroredSavedChart(
  mirrorChartId: number,
  userId: number,
  payload: SavedChartPayload,
  phone: string,
): Promise<void> {
  const payloadJson = JSON.stringify(payload)
  await pool.query(
    `UPDATE saved_charts
     SET subject_name = $1, gender = $2, bazi = $3, payload = $4, phone = $5, updated_at = NOW()
     WHERE id = $6 AND user_id = $7 AND share_id IS NOT NULL`,
    [payload.name.trim(), payload.gender, payload.bazi.trim(), payloadJson, phone.trim(), mirrorChartId, userId],
  )
}

export async function deleteMirroredChartsByShareNotInSources(
  shareId: number,
  userId: number,
  keepSourceChartIds: number[],
): Promise<number> {
  const mirrors = await listMirroredChartsByShareId(shareId)
  let removed = 0
  for (const m of mirrors) {
    if (m.user_id !== userId) continue
    const srcId = m.shared_from_chart_id
    if (srcId != null && keepSourceChartIds.includes(srcId)) continue
    const result = await pool.query('DELETE FROM saved_charts WHERE id = $1 AND user_id = $2 AND share_id = $3', [
      m.id,
      userId,
      shareId,
    ])
    removed += result.rowCount ?? 0
  }
  return removed
}

function mapShareRecipientGroupSummary(row: Record<string, unknown>): ShareRecipientGroupSummary {
  return {
    id: Number(row.id),
    name: String(row.name),
    memberCount: Number(row.member_count ?? 0),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export async function listShareRecipientGroups(ownerUserId: number): Promise<ShareRecipientGroupSummary[]> {
  const result = await pool.query(
    `SELECT g.id, g.name, g.created_at, g.updated_at,
            COALESCE(COUNT(m.user_id), 0)::int AS member_count
     FROM share_recipient_groups g
     LEFT JOIN share_recipient_group_members m ON m.group_id = g.id
     WHERE g.owner_user_id = $1
     GROUP BY g.id
     ORDER BY g.updated_at DESC, g.id DESC`,
    [ownerUserId],
  )
  return result.rows.map((row) => mapShareRecipientGroupSummary(row as Record<string, unknown>))
}

export async function findShareRecipientGroupForOwner(
  groupId: number,
  ownerUserId: number,
): Promise<ShareRecipientGroupDetail | undefined> {
  const result = await pool.query(
    `SELECT g.id, g.name, g.created_at, g.updated_at,
            COALESCE(COUNT(m.user_id), 0)::int AS member_count
     FROM share_recipient_groups g
     LEFT JOIN share_recipient_group_members m ON m.group_id = g.id
     WHERE g.id = $1 AND g.owner_user_id = $2
     GROUP BY g.id`,
    [groupId, ownerUserId],
  )
  const row = result.rows[0] as Record<string, unknown> | undefined
  if (!row) return undefined
  const membersResult = await pool.query(
    `SELECT u.id AS user_id, u.name, u.email
     FROM share_recipient_group_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.group_id = $1
     ORDER BY u.name ASC, u.id ASC`,
    [groupId],
  )
  const summary = mapShareRecipientGroupSummary(row)
  return {
    ...summary,
    members: membersResult.rows.map((m) => ({
      userId: Number((m as Record<string, unknown>).user_id),
      name: String((m as Record<string, unknown>).name),
      email: String((m as Record<string, unknown>).email),
    })),
  }
}

export async function createShareRecipientGroup(
  ownerUserId: number,
  name: string,
  memberUserIds: number[],
): Promise<ShareRecipientGroupDetail> {
  const client = await pool.connect()
  let groupId = 0
  try {
    await client.query('BEGIN')
    const inserted = await client.query(
      `INSERT INTO share_recipient_groups (owner_user_id, name)
       VALUES ($1, $2)
       RETURNING id`,
      [ownerUserId, name],
    )
    groupId = Number(inserted.rows[0].id)
    const uniqueIds = Array.from(
      new Set(
        memberUserIds
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0 && id !== ownerUserId),
      ),
    )
    for (const userId of uniqueIds) {
      await client.query(
        `INSERT INTO share_recipient_group_members (group_id, user_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [groupId, userId],
      )
    }
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
  const created = await findShareRecipientGroupForOwner(groupId, ownerUserId)
  if (!created) throw new Error('建立分享群組失敗')
  return created
}

export async function renameShareRecipientGroup(
  groupId: number,
  ownerUserId: number,
  name: string,
): Promise<ShareRecipientGroupDetail | undefined> {
  const result = await pool.query(
    `UPDATE share_recipient_groups SET name = $1, updated_at = NOW()
     WHERE id = $2 AND owner_user_id = $3`,
    [name, groupId, ownerUserId],
  )
  if (!result.rowCount) return undefined
  return findShareRecipientGroupForOwner(groupId, ownerUserId)
}

export async function replaceShareRecipientGroupMembers(
  groupId: number,
  ownerUserId: number,
  memberUserIds: number[],
): Promise<ShareRecipientGroupDetail | undefined> {
  const owned = await pool.query(
    `SELECT id FROM share_recipient_groups WHERE id = $1 AND owner_user_id = $2`,
    [groupId, ownerUserId],
  )
  if (!owned.rows[0]) return undefined
  const uniqueIds = Array.from(
    new Set(memberUserIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0 && id !== ownerUserId)),
  )
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(`DELETE FROM share_recipient_group_members WHERE group_id = $1`, [groupId])
    for (const userId of uniqueIds) {
      await client.query(
        `INSERT INTO share_recipient_group_members (group_id, user_id) VALUES ($1, $2)`,
        [groupId, userId],
      )
    }
    await client.query(`UPDATE share_recipient_groups SET updated_at = NOW() WHERE id = $1`, [groupId])
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
  return findShareRecipientGroupForOwner(groupId, ownerUserId)
}

export async function deleteShareRecipientGroup(groupId: number, ownerUserId: number): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM share_recipient_groups WHERE id = $1 AND owner_user_id = $2`,
    [groupId, ownerUserId],
  )
  return (result.rowCount ?? 0) > 0
}

export async function listShareRecipientGroupMemberIds(
  groupId: number,
  ownerUserId: number,
): Promise<number[] | undefined> {
  const owned = await pool.query(
    `SELECT id FROM share_recipient_groups WHERE id = $1 AND owner_user_id = $2`,
    [groupId, ownerUserId],
  )
  if (!owned.rows[0]) return undefined
  const result = await pool.query(
    `SELECT user_id FROM share_recipient_group_members WHERE group_id = $1 ORDER BY user_id ASC`,
    [groupId],
  )
  return result.rows.map((row) => Number((row as Record<string, unknown>).user_id))
}

export async function ensureAdminUser() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD
  const name = process.env.ADMIN_NAME?.trim() || '管理員'
  const phone = process.env.ADMIN_PHONE?.trim() || '0000000000'

  if (!email || !password) {
    console.warn('[auth] 未設定 ADMIN_EMAIL / ADMIN_PASSWORD，略過建立管理員帳號')
    return
  }

  if (await findUserByEmail(email)) return

  const passwordHash = await bcrypt.hash(password, 10)
  await pool.query(
    `INSERT INTO users (name, phone, email, password_hash, status, role, approved_at)
     VALUES ($1, $2, $3, $4, 'approved', 'admin', NOW())`,
    [name, phone, email, passwordHash],
  )
  console.log(`[auth] 已建立管理員帳號：${email}`)
}

export async function ensureSuperAdminUser() {
  const email = (process.env.SUPER_ADMIN_EMAIL || 'estinto0310@gmail.com').trim().toLowerCase()
  const user = await findUserByEmail(email)
  if (!user) {
    console.warn(`[auth] 超級管理員 Email「${email}」尚未註冊，請先建立帳號後再升級`)
    return
  }
  if (user.role === 'admin' && user.is_super_admin) return
  await pool.query(
    `UPDATE users
     SET role = 'admin', is_super_admin = TRUE, status = 'approved',
         approved_at = COALESCE(approved_at, NOW())
     WHERE id = $1`,
    [user.id],
  )
  console.log(`[auth] 已設定超級管理員：${email}`)
}
