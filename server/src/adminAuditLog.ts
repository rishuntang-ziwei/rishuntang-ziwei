export type AdminAuditAction =
  | 'grant_membership'
  | 'revoke_membership'
  | 'set_membership_expiry'
  | 'set_daily_chart_limit'
  | 'set_saved_chart_limit'
  | 'enable_course'
  | 'disable_course'
  | 'approve_user'
  | 'reject_user'
  | 'revoke_trusted_device'
  | 'set_member_name'
  | 'create_member_group'
  | 'update_member_group'
  | 'delete_member_group'

export interface AdminAuditLogInput {
  adminId: number
  adminName: string
  targetUserId?: number | null
  targetUserName?: string | null
  action: AdminAuditAction
  details?: Record<string, unknown>
}

export interface PublicAdminAuditLog {
  id: number
  adminId: number
  adminName: string
  targetUserId: number | null
  targetUserName: string | null
  action: AdminAuditAction
  details: Record<string, unknown> | null
  createdAt: string
}

export function verifyAdminOperationPin(body: unknown): string | null {
  const required = process.env.ADMIN_OPERATION_PIN?.trim()
  if (!required) return null
  const pin = String((body as { adminPin?: string })?.adminPin ?? '').trim()
  if (pin !== required) return '管理員操作 PIN 不正確'
  return null
}

export function auditActionLabel(action: AdminAuditAction): string {
  switch (action) {
    case 'grant_membership':
      return '開通／延長付費'
    case 'revoke_membership':
      return '取消付費'
    case 'set_membership_expiry':
      return '調整到期日'
    case 'set_daily_chart_limit':
      return '調整每日排盤次數'
    case 'set_saved_chart_limit':
      return '調整可存命盤筆數'
    case 'enable_course':
      return '開通神牌'
    case 'disable_course':
      return '取消神牌'
    case 'approve_user':
      return '審核通過'
    case 'reject_user':
      return '拒絕申請'
    case 'revoke_trusted_device':
      return '撤銷信任裝置'
    case 'set_member_name':
      return '修改會員姓名'
    case 'create_member_group':
      return '建立會員群組'
    case 'update_member_group':
      return '更新會員群組'
    case 'delete_member_group':
      return '刪除會員群組'
    default:
      return action
  }
}
