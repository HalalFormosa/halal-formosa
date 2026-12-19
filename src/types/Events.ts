// Communities and Events (Phase 1). Shapes match the RPCs in supabase/migrations/20261206*.sql.

export type CommunityType = 'mosque' | 'student_association' | 'study_circle' | 'islamic_org' | 'community'
export type CommunityStatus = 'pending' | 'verified' | 'rejected' | 'suspended'
export type CommunityPlan = 'free' | 'plus' | 'campus'
export type EventAudience = 'mixed' | 'brothers' | 'sisters' | 'family'
export type EventFood = 'halal_certified' | 'muslim_owned' | 'byo' | 'none'
export type EventCategory = 'prayer' | 'study' | 'talk' | 'bazaar' | 'food' | 'social' | 'workshop' | 'charity' | 'other'
export type EventStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled' | 'hidden'

export const COMMUNITY_TYPES: CommunityType[] = ['mosque', 'student_association', 'study_circle', 'islamic_org', 'community']
export const EVENT_AUDIENCES: EventAudience[] = ['mixed', 'brothers', 'sisters', 'family']
export const EVENT_FOODS: EventFood[] = ['halal_certified', 'muslim_owned', 'byo', 'none']
export const EVENT_CATEGORIES: EventCategory[] = ['prayer', 'study', 'talk', 'bazaar', 'food', 'social', 'workshop', 'charity', 'other']
export const EVENT_LANGUAGES = ['en', 'zh', 'id', 'ms', 'ar', 'ur', 'bn', 'th', 'vi', 'tr'] as const

/** What get_community() returns: public fields plus what the caller may do. */
export interface PublicCommunity {
  id: string
  slug: string
  name: string
  type: CommunityType
  city: string | null
  campus: string | null
  logo_url: string | null
  plan?: CommunityPlan
}

/** A post link an organizer pinned on the community page (community_posts). */
export interface CommunityPost {
  id: string
  community_id: string
  platform: 'instagram' | 'facebook' | 'tiktok'
  url: string
  caption: string | null
  thumb_path: string | null
  created_at: string
}

export interface CommunityPage {
  id: string
  slug: string
  name: string
  type: CommunityType
  city: string | null
  campus: string | null
  languages: string[]
  about: string | null
  instagram_url: string | null
  line_url: string | null
  website: string | null
  facebook_url: string | null
  logo_url: string | null
  location_id: number | null
  parent_community_id: string | null
  teacher_name: string | null
  status: CommunityStatus
  follower_count: number
  is_following: boolean
  can_manage: boolean
  /** true when a real (non-admin) account manages the page; the Verified badge needs it */
  is_managed?: boolean
  /** the signed-in user's latest ownership claim for this community */
  my_claim_status?: 'pending' | 'approved' | 'rejected' | null
  /** people who opened the page in the last 30 days; the server sends it only from 50 up */
  public_viewers_30d?: number | null
  /** the community's active partner (public fields only), or null */
  partner?: { id: string; name: string; slug: string; logo_url: string | null; partner_type: string } | null
}

/** A row of "communities I manage" (read straight from the table, named columns only). */
export interface MyCommunity {
  id: string
  slug: string
  name: string
  type: CommunityType
  status: CommunityStatus
  plan: CommunityPlan
  review_note: string | null
}

export interface CommunityLimits {
  plan: CommunityPlan
  upcoming_events: number
  door_devices: number
  managers: number
  announcements_per_month: number
  insights_days: number
}

export interface ApplyCommunityInput {
  name: string
  type: CommunityType
  city: string
  campus: string
  languages: string[]
  about: string
  instagram: string
  line: string
  website: string
  facebook: string
  parentSlug: string
  teacherName: string
  proofPaths: string[]
}

/** One event in a list (list_events). */
export interface EventListItem {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string
  location_id: number | null
  venue_text: string | null
  lat: number | null
  lng: number | null
  category: EventCategory
  audience: EventAudience
  languages: string[]
  food: EventFood
  fee_text: string | null
  prayer_break: string | null
  teacher_name: string | null
  cover_path: string | null
  is_pinned: boolean
  is_weekly: boolean
  community: { id: string; slug: string; name: string; type: CommunityType; logo_url: string | null }
  going: number
  interested: number
  my_status: 'going' | 'interested' | null
  sponsor: { name: string; logo_url: string | null; link_url: string | null } | null
}

/** One event in the organizer's own list (get_my_community_events). */
export interface ManagedEvent {
  id: string
  series_id: string | null
  is_weekly: boolean
  title: string
  starts_at: string
  ends_at: string
  audience: EventAudience
  status: EventStatus
  review_flags: string[]
  reject_reason: string | null
  cover_path: string | null
  going: number
  interested: number
}

export interface EventFormInput {
  id: string | null
  communityId: string
  title: string
  description: string
  startsAt: string // ISO
  endsAt: string // ISO
  locationId: number | null
  venueText: string
  lat: number | null
  lng: number | null
  category: EventCategory | null // null until the organizer picks one
  audience: EventAudience
  languages: string[]
  food: EventFood
  feeText: string
  prayerOverlap: boolean
  prayerBreak: string
  teacherName: string
  roomDetails: string
  repeatWeeks: number
  /** Set by admins; an edit must send it back unchanged. */
  coverPath?: string | null
}

export interface AdminCommunityRow {
  id: string
  slug: string
  name: string
  type: CommunityType
  city: string | null
  campus: string | null
  about: string | null
  instagram_url: string | null
  line_url: string | null
  website: string | null
  facebook_url: string | null
  status: CommunityStatus
  plan: CommunityPlan
  review_note: string | null
  teacher_name: string | null
  parent_community_id: string | null
  proof_paths: string[]
  created_at: string
  applicant_id: string | null
  applicant_name: string | null
  approved_events: number
}

export interface AdminQueueEvent {
  id: string
  title: string
  status: EventStatus
  starts_at: string
  ends_at: string
  category: EventCategory
  audience: EventAudience
  food: EventFood
  fee_text: string | null
  description: string | null
  venue_text: string | null
  location_id: number | null
  prayer_overlap: boolean
  prayer_break: string | null
  cover_path: string | null
  review_flags: string[]
  community: { id: string; name: string; type: CommunityType; city: string | null; has_female_contact: boolean }
  open_reports: number
  waiting_since: string
}

/** The RSVP counts get_event_counts / rsvp_event return. */
export interface EventCounts {
  going: number
  interested: number
  my_status: 'going' | 'interested' | null
  my_show_name: boolean | null
}

/** One event read straight from the public events table (the event page). */
export interface EventDetail {
  id: string
  community_id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string
  location_id: number | null
  venue_text: string | null
  lat: number | null
  lng: number | null
  category: EventCategory
  audience: EventAudience
  languages: string[]
  food: EventFood
  fee_text: string | null
  prayer_break: string | null
  teacher_name: string | null
  cover_path: string | null
  status: EventStatus
  is_weekly: boolean
  cancel_reason: string | null
  community: { id: string; slug: string; name: string; type: CommunityType; logo_url: string | null }
}

export interface FollowedCommunity {
  id: string
  slug: string
  name: string
  type: CommunityType
  logo_url: string | null
}

/** What the check-in RPCs return. `points` is the XP given (0 once the daily XP limit is reached). */
export type CheckInStatus =
  | 'ok' | 'already_checked_in' | 'closed' | 'audience_mismatch' | 'not_found'
  | 'invalid_code' | 'invalid_pass' | 'too_far' | 'no_venue_location'
export interface CheckInResult {
  status: CheckInStatus
  points?: number
  shared_name?: boolean
  distance_m?: number
}

export interface DoorCode {
  code: string
  window: number
  expires_in: number
}

/** get_event_attendance: the organizer's private list. Names only appear for people who chose to share. */
export interface EventAttendance {
  checked_in: number
  walkins: number
  brothers: number
  sisters: number
  other_or_unknown: number
  checked_in_privately: number
  names: { name: string | null; avatar_url: string | null; is_private: boolean }[]
}

/** get_event_insights: totals only; groups under 5 come back as '<5'. */
export type InsightCounts = Record<string, number | '<5'>
export interface EventInsights {
  going: number
  interested: number
  checked_in: number
  walkins: number | null // null until the first walk-in is added
  show_up_rate: number | null
  new_attendees: number | '<5'
  returning_attendees: number | '<5'
  deep: boolean
  gender?: InsightCounts
  nationality?: InsightCounts // Plus and Campus only
  age_bands?: InsightCounts // Plus and Campus only
}

/** get_community_insights: totals for the community's own managers. */
export type CommunityLinkKind = 'instagram' | 'facebook' | 'line' | 'website' | 'post'
export interface CommunityInsights {
  followers: number; new_followers_30d: number; events_approved: number; checked_in_total: number
  /** reach: anonymous counts, never who */
  page_viewers?: number; page_views?: number; page_viewers_30d?: number
  link_clicks_30d?: Partial<Record<CommunityLinkKind, number>>
}

/** Organizer and admin only: how far people got with one event. */
export interface EventFunnel {
  viewers: number
  views: number
  interested: number
  going: number
  checked_in: number
}

export type EventReportReason = 'not_islamic' | 'unsafe' | 'scam' | 'wrong_details'
export const EVENT_REPORT_REASONS: EventReportReason[] = ['not_islamic', 'unsafe', 'scam', 'wrong_details']

export interface EventReportRow { reason: EventReportReason; note: string | null; created_at: string }

/** A sponsor an admin attached to one of the community's events (get_my_event_sponsors). No price. */
export interface MySponsor {
  id: string
  event_id: string
  event_title: string
  event_starts_at: string
  sponsor_name: string
  logo_url: string | null
  link_url: string | null
  starts_at: string
  ends_at: string
  community_accepted: boolean
}

export interface HomeSponsor { name: string; logo_url: string | null; link_url: string | null; location_id: number | null; partner_id: string | null }

export interface AdminSponsorRow {
  id: string
  event_id: string | null
  home_week_start: string | null
  location_id: number | null
  partner_id: string | null
  sponsor_name: string
  logo_url: string | null
  link_url: string | null
  community_accepted: boolean
  starts_at: string
  ends_at: string
}

export interface SponsorInput {
  id: string | null
  eventId: string | null
  homeWeekStart: string | null
  locationId: number | null
  partnerId: string | null
  name: string
  logoUrl: string
  linkUrl: string
  startsAt: string
  endsAt: string
  priceNt: number | null
}
