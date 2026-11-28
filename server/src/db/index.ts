import * as postgres from './postgres.js'
import * as sqlite from './sqlite.js'

export function getDbDriverName(): 'postgres' | 'sqlite' {
  return process.env.DATABASE_URL?.trim() ? 'postgres' : 'sqlite'
}

const driver = getDbDriverName() === 'postgres' ? postgres : sqlite

export const initDb = () => driver.initDb()
export const getDbInfo = () => driver.getDbInfo()
export const findUserByEmail = (email: string) => driver.findUserByEmail(email)
export const findUserById = (id: number) => driver.findUserById(id)
export const createUser = (input: Parameters<typeof sqlite.createUser>[0]) => driver.createUser(input)
export const listUsers = () => driver.listUsers()
export const updateUserStatus = (id: number, status: 'approved' | 'rejected') =>
  driver.updateUserStatus(id, status)
export const updateUserPassword = (id: number, passwordHash: string) =>
  driver.updateUserPassword(id, passwordHash)
export const updateUserName = (id: number, name: string) => driver.updateUserName(id, name)
export const countAdmins = () => driver.countAdmins()
export const updateUserRole = (id: number, role: 'user' | 'admin') => driver.updateUserRole(id, role)
export const updateUserStarDraw = (id: number, enabled: boolean) => driver.updateUserStarDraw(id, enabled)
export const updateUserDailyChartLimit = (id: number, limit: number) =>
  driver.updateUserDailyChartLimit(id, limit)
export const updateUserSavedChartLimit = (id: number, limit: number) =>
  driver.updateUserSavedChartLimit(id, limit)
export const countOwnSavedCharts = (userId: number) => driver.countOwnSavedCharts(userId)
export const requestUserStarDraw = (id: number) => driver.requestUserStarDraw(id)
export const deleteUser = (id: number) => driver.deleteUser(id)
export const listSavedChartsByUser = (userId: number, search?: string, groupId?: number) =>
  driver.listSavedChartsByUser(userId, search, groupId)
export const listChartGroupsByUser = (userId: number) => driver.listChartGroupsByUser(userId)
export const createChartGroup = (userId: number, name: string) => driver.createChartGroup(userId, name)
export const findChartGroupForUser = (groupId: number, userId: number) =>
  driver.findChartGroupForUser(groupId, userId)
export const findChartGroupShareByTriple = (
  ownerUserId: number,
  sourceGroupId: number,
  recipientUserId: number,
) => driver.findChartGroupShareByTriple(ownerUserId, sourceGroupId, recipientUserId)
export const findChartGroupShareById = (shareId: number) => driver.findChartGroupShareById(shareId)
export const createChartGroupShareRecord = (
  ownerUserId: number,
  sourceGroupId: number,
  recipientUserId: number,
) => driver.createChartGroupShareRecord(ownerUserId, sourceGroupId, recipientUserId)
export const setChartGroupShareMirrorGroup = (shareId: number, mirrorGroupId: number) =>
  driver.setChartGroupShareMirrorGroup(shareId, mirrorGroupId)
export const touchChartGroupShareUpdatedAt = (shareId: number) => driver.touchChartGroupShareUpdatedAt(shareId)
export const bumpChartGroupSharesSourceUpdated = (sourceGroupId: number) =>
  driver.bumpChartGroupSharesSourceUpdated(sourceGroupId)
export const setChartGroupShareLastSynced = (shareId: number) => driver.setChartGroupShareLastSynced(shareId)
export const listMirroredChartsByShareId = (shareId: number) => driver.listMirroredChartsByShareId(shareId)
export const insertMirroredSavedChart = (
  userId: number,
  payload: Parameters<typeof sqlite.insertMirroredSavedChart>[1],
  phone: string,
  groupId: number,
  shareId: number,
  sharedFromChartId: number,
) => driver.insertMirroredSavedChart(userId, payload, phone, groupId, shareId, sharedFromChartId)
export const updateMirroredSavedChart = (
  mirrorChartId: number,
  userId: number,
  payload: Parameters<typeof sqlite.insertMirroredSavedChart>[1],
  phone: string,
) => driver.updateMirroredSavedChart(mirrorChartId, userId, payload, phone)
export const deleteMirroredChartsByShareNotInSources = (
  shareId: number,
  userId: number,
  keepSourceChartIds: number[],
) => driver.deleteMirroredChartsByShareNotInSources(shareId, userId, keepSourceChartIds)
export const renameChartGroup = (groupId: number, userId: number, name: string) =>
  driver.renameChartGroup(groupId, userId, name)
export const deleteChartGroup = (groupId: number, userId: number) => driver.deleteChartGroup(groupId, userId)
export const assignChartsToGroup = (userId: number, groupId: number, chartIds: number[]) =>
  driver.assignChartsToGroup(userId, groupId, chartIds)
export const removeChartsFromGroup = (userId: number, chartIds: number[]) =>
  driver.removeChartsFromGroup(userId, chartIds)
export const findSavedChartById = (id: number) => driver.findSavedChartById(id)
export const findSavedChartForUser = (id: number, userId: number) =>
  driver.findSavedChartForUser(id, userId)
export const createSavedChart = (userId: number, payload: Parameters<typeof sqlite.createSavedChart>[1]) =>
  driver.createSavedChart(userId, payload)
export const deleteSavedChart = (id: number, userId: number) => driver.deleteSavedChart(id, userId)
export const updateSavedChart = (
  id: number,
  userId: number,
  updates: { phone?: string; payload?: import('../types.js').SavedChartPayload },
) => driver.updateSavedChart(id, userId, updates)
export const getSavedChartDetailForUser = (chartId: number, userId: number) =>
  driver.getSavedChartDetailForUser(chartId, userId)
export const createPaymentOrder = (
  userId: number,
  merchantOrderNo: string,
  planId: string,
  amount: number,
) => driver.createPaymentOrder(userId, merchantOrderNo, planId, amount)
export const findPaymentOrderByMerchantOrderNo = (merchantOrderNo: string) =>
  driver.findPaymentOrderByMerchantOrderNo(merchantOrderNo)
export const markPaymentOrderPaid = (merchantOrderNo: string, newebpayTradeNo: string) =>
  driver.markPaymentOrderPaid(merchantOrderNo, newebpayTradeNo)
export const fulfillPaymentOrder = (order: import('../types.js').PaymentOrderRow) =>
  driver.fulfillPaymentOrder(order)
export const grantUserMembership = (userId: number, planId: string) =>
  driver.grantUserMembership(userId, planId)
export const revokeUserMembership = (userId: number) => driver.revokeUserMembership(userId)
export const setUserMembershipExpiry = (userId: number, expiresAt: string | null) =>
  driver.setUserMembershipExpiry(userId, expiresAt)
export const createAdminAuditLog = (input: import('../adminAuditLog.js').AdminAuditLogInput) =>
  driver.createAdminAuditLog(input)
export const listAdminAuditLogs = (limit?: number) => driver.listAdminAuditLogs(limit)
export const consumeDailyChartGeneration = (userId: number) => driver.consumeDailyChartGeneration(userId)
export const getGuestAiQuota = (ip: string) => driver.getGuestAiQuota(ip)
export const incrementGuestAiQuota = (ip: string) => driver.incrementGuestAiQuota(ip)
export const ensureAdminUser = () => driver.ensureAdminUser()
export const ensureSuperAdminUser = () => driver.ensureSuperAdminUser()
export const countActiveTrustedDevices = (userId: number) => driver.countActiveTrustedDevices(userId)
export const upsertTrustedDevice = (input: Parameters<typeof sqlite.upsertTrustedDevice>[0]) =>
  driver.upsertTrustedDevice(input)
export const findActiveTrustedDevice = (deviceId: string) => driver.findActiveTrustedDevice(deviceId)
export const touchTrustedDevice = (id: number) => driver.touchTrustedDevice(id)
export const listTrustedDevices = (userId?: number) => driver.listTrustedDevices(userId)
export const revokeTrustedDevice = (id: number) => driver.revokeTrustedDevice(id)
export const revokeAllTrustedDevicesForUser = (userId: number) => driver.revokeAllTrustedDevicesForUser(userId)
export const listShareRecipientGroups = (ownerUserId: number) => driver.listShareRecipientGroups(ownerUserId)
export const findShareRecipientGroupForOwner = (groupId: number, ownerUserId: number) =>
  driver.findShareRecipientGroupForOwner(groupId, ownerUserId)
export const createShareRecipientGroup = (
  ownerUserId: number,
  name: string,
  memberUserIds: number[],
) => driver.createShareRecipientGroup(ownerUserId, name, memberUserIds)
export const renameShareRecipientGroup = (groupId: number, ownerUserId: number, name: string) =>
  driver.renameShareRecipientGroup(groupId, ownerUserId, name)
export const replaceShareRecipientGroupMembers = (
  groupId: number,
  ownerUserId: number,
  memberUserIds: number[],
) => driver.replaceShareRecipientGroupMembers(groupId, ownerUserId, memberUserIds)
export const deleteShareRecipientGroup = (groupId: number, ownerUserId: number) =>
  driver.deleteShareRecipientGroup(groupId, ownerUserId)
export const listShareRecipientGroupMemberIds = (groupId: number, ownerUserId: number) =>
  driver.listShareRecipientGroupMemberIds(groupId, ownerUserId)

export { toPublicUser } from './shared.js'
