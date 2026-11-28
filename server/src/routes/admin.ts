import { Router } from 'express'
import bcrypt from 'bcryptjs'
import type { Request } from 'express'
import {
  EXPIRING_SOON_DAYS,
  memberSummary,
  parseMemberSegment,
  parseMembershipExpiryInput,
  segmentMembers,
  toAdminMemberRow,
} from '../adminMembers.js'
import { auditActionLabel, verifyAdminOperationPin, type AdminAuditAction } from '../adminAuditLog.js'
import { formatBirthDateTime } from '../chartFormat.js'
import {
  countAdmins,
  createAdminAuditLog,
  createMemberGroup,
  deleteMemberGroup,
  deleteUser,
  findMemberGroup,
  findUserById,
  getSavedChartDetailForUser,
  grantUserMembership,
  listAdminAuditLogs,
  listMemberGroups,
  listSavedChartsByUser,
  listTrustedDevices,
  listUsers,
  renameMemberGroup,
  replaceMemberGroupMembers,
  revokeTrustedDevice,
  revokeUserMembership,
  setUserMembershipExpiry,
  updateUserDailyChartLimit,
  updateUserSavedChartLimit,
  updateUserPassword,
  updateUserName,
  updateUserRole,
  updateUserStarDraw,
  updateUserStatus,
} from '../db.js'
import { isMembershipActive, parseSavedChartPayload } from '../db/shared.js'
import { isAdminUser, isSuperAdminUser } from '../adminRoles.js'
import {
  FREE_DAILY_CHART_LIMIT,
  FREE_DAILY_CHART_LIMIT_BOOSTED,
  normalizeFreeDailyChartLimit,
} from '../chartQuota.js'
import {
  DESIGNATED_FREE_SAVED_CHART_LIMIT,
  FREE_SAVED_CHART_LIMIT,
  normalizeFreeSavedChartLimit,
} from '../savedChartQuota.js'
import { requireAdmin, requireAuth, requireSuperAdmin } from '../middleware.js'
import { maxTrustedDevicesPerAdmin, type PublicTrustedDevice } from '../trustedDevices.js'
import { getPaymentPlan, getPlanLabel } from '../paymentPlans.js'

const router = Router()

router.use(requireAuth, requireAdmin)

async function recordAudit(
  req: Request,
  action: AdminAuditAction,
  targetUserId: number | null,
  targetUserName: string | null,
  details?: Record<string, unknown>,
) {
  if (!req.authUser) return
  await createAdminAuditLog({
    adminId: req.authUser.id,
    adminName: req.authUser.name,
    targetUserId,
    targetUserName,
    action,
    details,
  })
}

function rejectInvalidPin(req: Request, res: { status: (code: number) => { json: (body: unknown) => void } }) {
  const pinError = verifyAdminOperationPin(req.body)
  if (pinError) {
    res.status(403).json({ error: pinError })
    return true
  }
  return false
}

router.get('/users', async (_req, res) => {
  res.json({ users: await listUsers() })
})

router.get('/members/summary', async (_req, res) => {
  const users = await listUsers()
  res.json({ summary: memberSummary(users) })
})

function mapTrustedDeviceRow(row: Record<string, unknown>): PublicTrustedDevice {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    userName: String(row.user_name),
    userEmail: String(row.user_email),
    deviceId: String(row.device_id),
    label: row.label != null ? String(row.label) : null,
    userAgent: row.user_agent != null ? String(row.user_agent) : null,
    lastUsedAt: row.last_used_at != null ? String(row.last_used_at) : null,
    createdAt: String(row.created_at),
  }
}

router.get('/trusted-devices', async (req, res) => {
  const viewer = req.authUser!
  const rows = isSuperAdminUser(viewer)
    ? await listTrustedDevices()
    : await listTrustedDevices(viewer.id)
  res.json({
    devices: rows.map(mapTrustedDeviceRow),
    maxPerAdmin: maxTrustedDevicesPerAdmin(),
    canManageAll: isSuperAdminUser(viewer),
  })
})

router.delete('/trusted-devices/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的裝置 ID' })
    return
  }

  const viewer = req.authUser!
  const rows = isSuperAdminUser(viewer) ? await listTrustedDevices() : await listTrustedDevices(viewer.id)
  const target = rows.find((row) => Number(row.id) === id)
  if (!target) {
    res.status(404).json({ error: '找不到信任裝置' })
    return
  }

  if (!(await revokeTrustedDevice(id))) {
    res.status(404).json({ error: '找不到信任裝置' })
    return
  }

  await recordAudit(req, 'revoke_trusted_device', Number(target.user_id), String(target.user_name), {
    deviceId: String(target.device_id),
    label: target.label != null ? String(target.label) : null,
  })

  res.json({ message: '已撤銷信任裝置' })
})

router.get('/audit-logs', async (req, res) => {
  const limit = Number(req.query.limit ?? 50)
  const logs = await listAdminAuditLogs(Number.isFinite(limit) ? limit : 50)
  res.json({
    logs: logs.map((log) => ({
      ...log,
      actionLabel: auditActionLabel(log.action),
    })),
  })
})

router.get('/members/:segment', async (req, res) => {
  const segment = parseMemberSegment(String(req.params.segment))
  if (!segment) {
    res.status(400).json({ error: '無效的會員分類' })
    return
  }

  const users = await listUsers()
  const members = segmentMembers(users, segment).map(toAdminMemberRow)
  res.json({
    segment,
    members,
    total: members.length,
    summary: memberSummary(users),
    expiringWithinDays: EXPIRING_SOON_DAYS,
  })
})

router.get('/users/:id/charts', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }

  const target = await findUserById(id)
  if (!target) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }

  const search = typeof req.query.q === 'string' ? req.query.q : undefined
  const charts = await listSavedChartsByUser(id, search)
  res.json({
    user: {
      id: target.id,
      name: target.name,
      email: target.email,
    },
    charts,
  })
})

router.get('/users/:id/charts/:chartId', async (req, res) => {
  const userId = Number(req.params.id)
  const chartId = Number(req.params.chartId)
  if (!Number.isFinite(userId) || !Number.isFinite(chartId)) {
    res.status(400).json({ error: '無效的 ID' })
    return
  }

  const target = await findUserById(userId)
  if (!target) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }

  const chart = await getSavedChartDetailForUser(chartId, userId)
  if (!chart) {
    res.status(404).json({ error: '找不到命盤' })
    return
  }

  res.json({ chart })
})

router.get('/users/:id/birth-chart', async (req, res) => {
  const userId = Number(req.params.id)
  if (!Number.isFinite(userId)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }

  const target = await findUserById(userId)
  if (!target) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  if (!target.birth_payload) {
    res.status(404).json({ error: '此會員尚未登記出生資料' })
    return
  }

  let payload
  try {
    payload = parseSavedChartPayload(target.birth_payload)
  } catch {
    res.status(500).json({ error: '出生資料格式錯誤' })
    return
  }

  res.json({
    chart: {
      subjectName: payload.name,
      gender: payload.gender,
      birthDateTime: formatBirthDateTime(payload),
      payload,
      source: 'registration' as const,
    },
  })
})

router.post('/users/:id/approve', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  const target = await findUserById(id)
  const user = await updateUserStatus(id, 'approved')
  if (!user) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  await recordAudit(req, 'approve_user', id, target?.name ?? user.name)
  res.json({ user })
})

router.post('/users/:id/reject', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  const target = await findUserById(id)
  const user = await updateUserStatus(id, 'rejected')
  if (!user) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  await recordAudit(req, 'reject_user', id, target?.name ?? user.name)
  res.json({ user })
})

router.post('/users/:id/reset-password', async (req, res) => {
  const id = Number(req.params.id)
  const password = String(req.body?.password ?? '')

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (password.length < 8) {
    res.status(400).json({ error: '密碼至少 8 個字元' })
    return
  }

  const target = await findUserById(id)
  if (!target) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  if (isAdminUser(target) && !isSuperAdminUser(req.authUser!)) {
    res.status(403).json({ error: '僅超級管理員可重設其他管理員密碼' })
    return
  }

  const passwordHash = await bcrypt.hash(password, 10)
  const user = await updateUserPassword(id, passwordHash)
  if (!user) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  res.json({ message: '密碼已重設', user })
})

router.post('/users/:id/set-name', async (req, res) => {
  const id = Number(req.params.id)
  const name = String(req.body?.name ?? '').trim()

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (!name || name.length > 40) {
    res.status(400).json({ error: '請輸入 1～40 字的姓名' })
    return
  }

  const target = await findUserById(id)
  if (!target) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  if (isAdminUser(target) && !isSuperAdminUser(req.authUser!)) {
    res.status(403).json({ error: '僅超級管理員可修改其他管理員姓名' })
    return
  }

  const user = await updateUserName(id, name)
  if (!user) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  await recordAudit(req, 'set_member_name', id, name, {
    previousName: target.name,
    newName: name,
  })
  res.json({ message: '姓名已更新', user })
})

router.post('/users/:id/make-admin', requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }

  const target = await findUserById(id)
  if (!target) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  if (target.role === 'admin') {
    res.status(400).json({ error: '此帳號已是管理員' })
    return
  }
  if (target.status === 'rejected') {
    res.status(400).json({ error: '已拒絕的帳號需先重新開通，才能設為管理員' })
    return
  }

  const user = await updateUserRole(id, 'admin')
  if (!user) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  res.json({ message: '已設為管理員', user })
})

router.post('/users/:id/revoke-admin', requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (req.authUser?.id === id) {
    res.status(400).json({ error: '無法取消自己的管理員權限' })
    return
  }

  const target = await findUserById(id)
  if (!target || !isAdminUser(target)) {
    res.status(404).json({ error: '找不到管理員帳號' })
    return
  }
  if (target.is_super_admin) {
    res.status(400).json({ error: '無法取消超級管理員權限' })
    return
  }
  if ((await countAdmins()) <= 1) {
    res.status(400).json({ error: '至少需要保留一位管理員' })
    return
  }

  const user = await updateUserRole(id, 'user')
  if (!user) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  res.json({ message: '已取消管理員權限', user })
})

router.post('/users/:id/set-daily-chart-limit', async (req, res) => {
  const id = Number(req.params.id)
  const limit = normalizeFreeDailyChartLimit(req.body?.limit)

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (limit !== FREE_DAILY_CHART_LIMIT && limit !== FREE_DAILY_CHART_LIMIT_BOOSTED) {
    res.status(400).json({ error: '每日排盤次數僅可設為 3 或 5' })
    return
  }

  const target = await findUserById(id)
  if (!target || target.role !== 'user') {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  if (target.status !== 'approved') {
    res.status(400).json({ error: '僅已開通的免費會員可調整每日排盤次數' })
    return
  }
  if (isMembershipActive(target)) {
    res.status(400).json({ error: '付費會員無每日排盤上限，無需調整' })
    return
  }

  const previousLimit = normalizeFreeDailyChartLimit(target.daily_chart_limit)
  const user = await updateUserDailyChartLimit(id, limit)
  if (!user) {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }

  await recordAudit(req, 'set_daily_chart_limit', id, target.name, {
    previousLimit,
    newLimit: limit,
  })

  res.json({
    message: limit === FREE_DAILY_CHART_LIMIT_BOOSTED ? '已設為每日排盤 5 次' : '已恢復每日排盤 3 次',
    user,
  })
})

router.post('/users/:id/set-saved-chart-limit', async (req, res) => {
  const id = Number(req.params.id)
  const limit = normalizeFreeSavedChartLimit(req.body?.limit)

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (limit !== FREE_SAVED_CHART_LIMIT && limit !== DESIGNATED_FREE_SAVED_CHART_LIMIT) {
    res.status(400).json({ error: '可存命盤筆數僅可設為 0 或 10' })
    return
  }

  const target = await findUserById(id)
  if (!target || target.role !== 'user') {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  if (target.status !== 'approved') {
    res.status(400).json({ error: '僅已開通的免費會員可調整可存命盤筆數' })
    return
  }
  if (isMembershipActive(target)) {
    res.status(400).json({ error: '付費會員無儲存筆數上限，無需調整' })
    return
  }

  const previousLimit = normalizeFreeSavedChartLimit(target.saved_chart_limit)
  const user = await updateUserSavedChartLimit(id, limit)
  if (!user) {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }

  await recordAudit(req, 'set_saved_chart_limit', id, target.name, {
    previousLimit,
    newLimit: limit,
  })

  res.json({
    message:
      limit === DESIGNATED_FREE_SAVED_CHART_LIMIT
        ? '已設為可存自己的命盤 10 筆（老師分享不計入）'
        : '已取消可存命盤資格',
    user,
  })
})

router.post('/users/:id/enable-star-draw', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }

  const target = await findUserById(id)
  if (!target || target.role !== 'user') {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  if (target.status !== 'approved') {
    res.status(400).json({ error: '請先開通會員帳號，再啟用神牌功能' })
    return
  }

  const user = await updateUserStarDraw(id, true)
  if (!user) {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  await recordAudit(req, 'enable_course', id, target.name)
  res.json({ message: '已開通神牌功能', user })
})

router.post('/users/:id/disable-star-draw', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }

  const target = await findUserById(id)
  if (!target || target.role !== 'user') {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }

  const user = await updateUserStarDraw(id, false)
  if (!user) {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  await recordAudit(req, 'disable_course', id, target.name)
  res.json({ message: '已取消神牌功能', user })
})

router.post('/users/:id/grant-membership', async (req, res) => {
  const id = Number(req.params.id)
  const planId = String(req.body?.planId ?? '').trim()
  const plan = planId ? getPaymentPlan(planId) : undefined

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (!planId || !plan) {
    res.status(400).json({ error: '請選擇有效的訂閱方案' })
    return
  }
  if (plan.lifetime && rejectInvalidPin(req, res)) return

  const target = await findUserById(id)
  if (!target || target.role !== 'user') {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  if (target.status === 'rejected') {
    res.status(400).json({ error: '已拒絕的帳號無法開通付費會員' })
    return
  }

  const previousExpiresAt = target.membership_expires_at
  const user = await grantUserMembership(id, planId)
  if (!user) {
    res.status(400).json({ error: '開通付費會員失敗' })
    return
  }

  await recordAudit(req, 'grant_membership', id, target.name, {
    planId,
    planLabel: getPlanLabel(planId),
    previousExpiresAt,
    newExpiresAt: user.membershipExpiresAt,
  })

  res.json({
    message: '已開通付費會員',
    planLabel: getPlanLabel(planId),
    user,
  })
})

router.post('/users/:id/revoke-membership', async (req, res) => {
  const id = Number(req.params.id)

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (rejectInvalidPin(req, res)) return

  const target = await findUserById(id)
  if (!target || target.role !== 'user') {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  if (!target.membership_expires_at || !isMembershipActive(target)) {
    res.status(400).json({ error: '此會員目前不是付費會員' })
    return
  }

  const previousExpiresAt = target.membership_expires_at
  const user = await revokeUserMembership(id)
  if (!user) {
    res.status(400).json({ error: '取消付費會員失敗' })
    return
  }

  await recordAudit(req, 'revoke_membership', id, target.name, { previousExpiresAt })
  res.json({ message: '已取消付費會員', user })
})

router.post('/users/:id/set-membership-expiry', async (req, res) => {
  const id = Number(req.params.id)
  const parsed = parseMembershipExpiryInput(req.body?.expiresAt)

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (parsed === undefined) {
    res.status(400).json({ error: '請提供有效的到期日（YYYY-MM-DD）、lifetime 或 revoke' })
    return
  }
  if (rejectInvalidPin(req, res)) return

  const target = await findUserById(id)
  if (!target || target.role !== 'user') {
    res.status(404).json({ error: '找不到會員帳號' })
    return
  }
  if (target.status === 'rejected') {
    res.status(400).json({ error: '已拒絕的帳號無法調整付費期限' })
    return
  }

  const previousExpiresAt = target.membership_expires_at
  const user = await setUserMembershipExpiry(id, parsed)
  if (!user) {
    res.status(400).json({ error: '調整到期日失敗' })
    return
  }

  await recordAudit(req, 'set_membership_expiry', id, target.name, {
    previousExpiresAt,
    newExpiresAt: user.membershipExpiresAt,
    input: req.body?.expiresAt ?? null,
  })

  res.json({
    message: parsed ? '已更新付費到期日' : '已取消付費會員',
    user,
  })
})

function normalizeMemberGroupName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.trim()
  if (!name || name.length > 40) return null
  return name
}

function normalizeMemberGroupUserIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  return [
    ...new Set(raw.map((v) => Number(v)).filter((id) => Number.isFinite(id) && id > 0)),
  ].slice(0, 500)
}

router.get('/member-groups', async (_req, res) => {
  res.json({ groups: await listMemberGroups() })
})

router.get('/member-groups/:groupId', async (req, res) => {
  const groupId = Number(req.params.groupId)
  if (!Number.isFinite(groupId)) {
    res.status(400).json({ error: '無效的群組 ID' })
    return
  }
  const group = await findMemberGroup(groupId)
  if (!group) {
    res.status(404).json({ error: '找不到會員群組' })
    return
  }
  res.json({ group })
})

router.post('/member-groups', async (req, res) => {
  if (rejectInvalidPin(req, res)) return
  const name = normalizeMemberGroupName(req.body?.name)
  if (!name) {
    res.status(400).json({ error: '請輸入群組名稱（最多 40 字）' })
    return
  }
  const memberUserIds = normalizeMemberGroupUserIds(req.body?.memberUserIds)
  try {
    const group = await createMemberGroup(req.authUser?.id ?? null, name, memberUserIds)
    await recordAudit(req, 'create_member_group', null, name, {
      groupId: group.id,
      name: group.name,
      memberCount: group.memberCount,
      memberUserIds: group.members.map((m) => m.userId),
    })
    res.status(201).json({ group })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (/unique|UNIQUE|duplicate/i.test(message)) {
      res.status(409).json({ error: '已有同名會員群組' })
      return
    }
    console.error('[admin/member-groups POST]', err)
    res.status(500).json({ error: '建立會員群組失敗' })
  }
})

router.patch('/member-groups/:groupId', async (req, res) => {
  if (rejectInvalidPin(req, res)) return
  const groupId = Number(req.params.groupId)
  if (!Number.isFinite(groupId)) {
    res.status(400).json({ error: '無效的群組 ID' })
    return
  }
  const name = normalizeMemberGroupName(req.body?.name)
  if (!name) {
    res.status(400).json({ error: '請輸入群組名稱（最多 40 字）' })
    return
  }
  const memberUserIds = normalizeMemberGroupUserIds(req.body?.memberUserIds)
  try {
    const renamed = await renameMemberGroup(groupId, name)
    if (!renamed) {
      res.status(404).json({ error: '找不到會員群組' })
      return
    }
    const group = await replaceMemberGroupMembers(groupId, memberUserIds)
    if (!group) {
      res.status(404).json({ error: '找不到會員群組' })
      return
    }
    await recordAudit(req, 'update_member_group', null, group.name, {
      groupId: group.id,
      name: group.name,
      memberCount: group.memberCount,
      memberUserIds: group.members.map((m) => m.userId),
    })
    res.json({ group })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (/unique|UNIQUE|duplicate/i.test(message)) {
      res.status(409).json({ error: '已有同名會員群組' })
      return
    }
    console.error('[admin/member-groups PATCH]', err)
    res.status(500).json({ error: '更新會員群組失敗' })
  }
})

router.delete('/member-groups/:groupId', async (req, res) => {
  if (rejectInvalidPin(req, res)) return
  const groupId = Number(req.params.groupId)
  if (!Number.isFinite(groupId)) {
    res.status(400).json({ error: '無效的群組 ID' })
    return
  }
  const existing = await findMemberGroup(groupId)
  if (!existing) {
    res.status(404).json({ error: '找不到會員群組' })
    return
  }
  if (!(await deleteMemberGroup(groupId))) {
    res.status(404).json({ error: '找不到會員群組' })
    return
  }
  await recordAudit(req, 'delete_member_group', null, existing.name, {
    groupId: existing.id,
    name: existing.name,
    memberCount: existing.memberCount,
  })
  res.json({ ok: true })
})

router.delete('/users/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: '無效的使用者 ID' })
    return
  }
  if (req.authUser?.id === id) {
    res.status(400).json({ error: '無法刪除自己的帳號' })
    return
  }

  const target = await findUserById(id)
  if (!target) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  if (isAdminUser(target)) {
    res.status(400).json({ error: '請先取消管理員權限，再刪除帳號' })
    return
  }

  if (!(await deleteUser(id))) {
    res.status(404).json({ error: '找不到使用者' })
    return
  }
  res.json({ message: '帳號已刪除' })
})

export default router
