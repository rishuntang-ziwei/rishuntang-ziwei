export type UserStatus = 'pending' | 'approved' | 'rejected'
export type UserRole = 'user' | 'admin'

export interface UserRow {
  id: number
  name: string
  phone: string
  email: string
  password_hash: string
  status: UserStatus
  role: UserRole
  is_super_admin: boolean
  star_draw_enabled: boolean
  star_draw_requested_at: string | null
  membership_plan: string | null
  membership_expires_at: string | null
  birth_payload: string | null
  daily_chart_gen_date: string | null
  daily_chart_gen_count: number
  /** Free-member daily paipan cap; usually 3, admins may raise to 5 */
  daily_chart_limit: number
  /** Free-member own saved-chart cap; usually 0, admins may raise to 10 */
  saved_chart_limit: number
  created_at: string
  approved_at: string | null
}

export interface PublicUser {
  id: number
  name: string
  phone: string
  email: string
  status: UserStatus
  role: UserRole
  isSuperAdmin: boolean
  starDrawEnabled: boolean
  starDrawRequestedAt: string | null
  starDrawRequestPending: boolean
  membershipPlan: string | null
  membershipExpiresAt: string | null
  membershipActive: boolean
  membershipTier: 'free' | 'paid'
  birthDateTime: string | null
  dailyChartQuota: { used: number; limit: number; remaining: number } | null
  /** Free-member daily paipan cap (3 or 5); ignored when membershipActive */
  dailyChartLimit: number
  /** Free-member own saved-chart cap (0 or 10); ignored when membershipActive */
  savedChartLimit: number
  /** Own charts only (shared teacher charts excluded); null when unlimited */
  savedChartQuota: { used: number; limit: number; remaining: number } | null
  createdAt: string
  approvedAt: string | null
}

export type PaymentOrderStatus = 'pending' | 'paid' | 'failed'

export interface PaymentOrderRow {
  id: number
  user_id: number
  merchant_order_no: string
  plan_id: string
  amount: number
  status: PaymentOrderStatus
  newebpay_trade_no: string | null
  paid_at: string | null
  created_at: string
}

export interface JwtPayload {
  sub: number
  role?: UserRole
  purpose?: 'password-reset'
}

export type ChartGender = '男' | '女'
export type ChartCalendar = 'lunar' | 'solar'
export type InitialChartType = 'natal' | 'yearly'

export interface SavedChartPayload {
  name: string
  gender: ChartGender
  calendar: ChartCalendar
  date: string
  timeIndex: number
  isLeap: boolean
  initialChartType: InitialChartType
  yearlyYear: number
  bazi: string
}

export interface SavedChartRow {
  id: number
  user_id: number
  subject_name: string
  gender: ChartGender
  bazi: string
  phone: string
  group_id: number | null
  share_id: number | null
  shared_from_chart_id: number | null
  payload: string
  created_at: string
  updated_at: string
}

export interface ChartGroupSummary {
  id: number
  name: string
  chartCount: number
  createdAt: string
  updatedAt: string
  /** 學員端：此資料夾來自老師分享 */
  isSharedIncoming?: boolean
  incomingShareId?: number | null
  shareOwnerName?: string | null
  shareNeedsSync?: boolean
  shareLastSyncedAt?: string | null
  shareSourceUpdatedAt?: string | null
}

export interface ChartGroupShareRow {
  id: number
  owner_user_id: number
  source_group_id: number
  recipient_user_id: number
  mirror_group_id: number | null
  source_updated_at: string
  last_synced_at: string | null
  created_at: string
  updated_at: string
}

export interface SavedChartSummary {
  id: number
  subjectName: string
  gender: ChartGender
  phone: string
  groupId: number | null
  groupName: string | null
  birthDateTime: string
  payload: SavedChartPayload
  createdAt: string
  updatedAt: string
  /** 學員端：來自老師分享的唯讀副本 */
  isReadOnly?: boolean
  shareId?: number | null
}

export interface SavedChartDetail extends SavedChartSummary {
  payload: SavedChartPayload
}

/** 管理員維護的會員群組（命盤資料夾分享用） */
export interface MemberGroupSummary {
  id: number
  name: string
  memberCount: number
  createdByUserId: number | null
  createdAt: string
  updatedAt: string
}

export interface MemberGroupMember {
  userId: number
  name: string
  email: string
  status: PublicUser['status']
  role: PublicUser['role']
  membershipActive: boolean
}

export interface MemberGroupDetail extends MemberGroupSummary {
  members: MemberGroupMember[]
}

/** @deprecated 改用 MemberGroup*；保留別名相容舊呼叫端 */
export type ShareRecipientGroupSummary = MemberGroupSummary
export type ShareRecipientGroupMember = MemberGroupMember
export type ShareRecipientGroupDetail = MemberGroupDetail
