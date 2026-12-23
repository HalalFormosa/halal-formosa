import { parseEventRef } from '@/utils/eventLink'
import { supabase } from '@/plugins/supabaseClient'
import { useImageResizer } from '@/composables/useImageResizer'
import type {
  AdminCommunityRow, AdminQueueEvent, CommunityLinkKind, CommunityPost, ApplyCommunityInput, CommunityInsights, CommunityLimits, CommunityPage, CommunityStatus,
  AdminSponsorRow, CheckInResult, DoorCode, EventReportReason, EventReportRow, HomeSponsor, MySponsor, PublicCommunity, SponsorInput, EventAttendance, EventCounts, EventDetail, EventInsights, EventFormInput, EventListItem, FollowedCommunity, ManagedEvent, MyCommunity, EventFunnel,
} from '@/types/Events'

/**
 * Error codes the Events RPCs raise (the exception text IS the code). The UI shows `events.errors.<code>`;
 * unknown codes fall back to the generic error.
 */
export const EVENT_ERROR_CODES = [
  'not_authenticated', 'not_allowed', 'community_not_found', 'community_not_verified', 'invalid_name', 'invalid_type',
  'too_many_applications', 'parent_required', 'teacher_required', 'invalid_proof_path', 'reason_required',
  'invalid_status', 'invalid_plan', 'manager_limit_reached', 'user_not_found', 'last_owner', 'event_not_found',
  'event_limit_reached', 'event_locked', 'locked_after_approval', 'invalid_title', 'audience_required', 'invalid_food', 'invalid_category',
  'invalid_times', 'venue_required', 'venue_not_found', 'invalid_cover_path', 'confirmation_required',
  'prayer_break_required', 'female_contact_required', 'not_a_draft', 'invalid_decision',
  'event_over', 'audience_mismatch', 'door_closed', 'device_limit_reached', 'invalid_device', 'invalid_reason', 'rate_limited', 'sponsor_not_found', 'week_must_start_monday', 'beyond_history_limit', 'already_managing', 'already_managed', 'claim_pending', 'too_many_claims', 'invalid_claim', 'claim_not_found', 'invalid_post_url', 'post_limit_reached', 'post_not_found', 'invalid_thumb_path',
] as const

/** The error code of a failed RPC, or null when it is not one of ours. */
export function eventErrorCode(err: unknown): string | null {
  const msg = (err as { message?: string } | null)?.message
  return msg && (EVENT_ERROR_CODES as readonly string[]).includes(msg) ? msg : null
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

/** A random id for this install, so a guest who opens an event twice is one viewer. */
function viewerDeviceId(): string {
  let id = localStorage.getItem('event_viewer_id')
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem('event_viewer_id', id)
  }
  return id
}

/** Home order: Plus and Campus communities first, then the rest, each group in a fresh random order every time. */
export function orderCommunities(list: PublicCommunity[], random: () => number = Math.random): PublicCommunity[] {
  const shuffle = (a: PublicCommunity[]) => {
    const r = [...a]
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[r[i], r[j]] = [r[j], r[i]]
    }
    return r
  }
  return [...shuffle(list.filter(c => c.plan && c.plan !== 'free')), ...shuffle(list.filter(c => !c.plan || c.plan === 'free'))]
}

const clean = (v: string | null | undefined) => (v ?? '').trim()

export const EventsService = {
  // ---- communities ----
  applyCommunity: (i: ApplyCommunityInput) =>
    rpc<string>('apply_community', {
      p_name: i.name, p_type: i.type, p_city: clean(i.city), p_campus: clean(i.campus), p_languages: i.languages,
      p_about: clean(i.about), p_instagram: clean(i.instagram), p_line: clean(i.line), p_website: clean(i.website), p_facebook: clean(i.facebook),
      p_location_id: null, p_parent_slug: clean(i.parentSlug) || null, p_teacher_name: clean(i.teacherName),
      p_proof_paths: i.proofPaths,
    }),

  // ---- community posts (links an organizer pastes; shown as cards) ----
  async listPosts(communityId: string): Promise<CommunityPost[]> {
    const { data, error } = await supabase.from('community_posts')
      .select('id, community_id, platform, url, caption, thumb_path, created_at')
      .eq('community_id', communityId).order('created_at', { ascending: false }).limit(4)
    if (error) throw error
    return (data ?? []) as CommunityPost[]
  },

  /** Adds a post link. The optional thumbnail is shrunk to a small JPG and stored in the community's own folder. */
  async addPost(communityId: string, url: string, caption: string, thumb: File | null): Promise<string> {
    let thumbPath: string | null = null
    if (thumb) {
      const small = await useImageResizer().resizeImage(thumb, 640, 0.7)
      thumbPath = `${communityId}/post-${crypto.randomUUID()}.jpg`
      const { error } = await supabase.storage.from('event-covers').upload(thumbPath, small, { contentType: 'image/jpeg', upsert: false })
      if (error) throw error
    }
    try {
      return await rpc<string>('add_community_post', { p_community_id: communityId, p_url: clean(url), p_caption: clean(caption), p_thumb_path: thumbPath })
    } catch (e) {
      if (thumbPath) await supabase.storage.from('event-covers').remove([thumbPath]).catch(() => undefined)
      throw e
    }
  },

  async deletePost(post: CommunityPost): Promise<void> {
    await rpc<null>('delete_community_post', { p_id: post.id })
    if (post.thumb_path) await supabase.storage.from('event-covers').remove([post.thumb_path]).catch(() => undefined)
  },

  /** Asks to manage a listed community. Returns the code the claimant posts on the community's official page. */
  submitClaim: (communityId: string, role: string, contact: string, message: string, proofPaths: string[]) =>
    rpc<string>('submit_community_claim', { p_community_id: communityId, p_role: clean(role), p_contact: clean(contact), p_message: clean(message), p_proof_paths: proofPaths }),

  /** Counts one page view / one link tap for the organizers' reach numbers. Never blocks or breaks the page. */
  recordCommunityView(communityId: string): void {
    rpc<void>('record_community_view', { p_community_id: communityId, p_device: viewerDeviceId() }).catch(e => console.warn('[communities] view', e))
  },
  recordCommunityClick(communityId: string, kind: CommunityLinkKind): void {
    rpc<void>('record_community_click', { p_community_id: communityId, p_kind: kind }).catch(e => console.warn('[communities] click', e))
  },

  getCommunity: (slug: string) => rpc<CommunityPage | null>('get_community', { p_slug: slug }),

  follow: (id: string) => rpc<null>('follow_community', { p_id: id }),
  unfollow: (id: string) => rpc<null>('unfollow_community', { p_id: id }),
  /** The bell: does this follower want pushes from this community. Only changes the caller's own follow. */
  setCommunityNotify: (id: string, on: boolean) => rpc<boolean>('set_community_notify', { p_id: id, p_on: on }),
  /** The caller's own bell for a community they follow (false when not following). */
  async getCommunityNotify(id: string): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return false
    const { data } = await supabase.from('community_follows').select('notify').eq('community_id', id).eq('user_id', user.id).maybeSingle()
    return !!data?.notify
  },

  /** Communities the signed-in user manages (RLS limits the rows; column grants require named columns). */
  async myCommunities(): Promise<MyCommunity[]> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []
    const { data: rows, error: e1 } = await supabase.from('community_managers').select('community_id').eq('user_id', user.id)
    if (e1) throw e1
    const ids = (rows ?? []).map((r: { community_id: string }) => r.community_id)
    if (!ids.length) return []
    const { data, error } = await supabase.from('communities')
      .select('id, slug, name, type, status, plan, review_note').in('id', ids).order('name')
    if (error) throw error
    return (data ?? []) as MyCommunity[]
  },

  /** A community by id, via the public RPC route (the form only needs its slug, type and teacher). */
  async communityBasics(id: string): Promise<CommunityPage | null> {
    const { data, error } = await supabase.from('communities').select('slug').eq('id', id).maybeSingle()
    if (error) throw error
    return data ? this.getCommunity((data as { slug: string }).slug) : null
  },

  getLimits: (communityId: string) => rpc<CommunityLimits>('get_my_community_limits', { p_id: communityId }),

  /** Every verified community, for the Home section (the table is public for verified rows; named columns only). */
  async listVerifiedCommunities(): Promise<PublicCommunity[]> {
    const { data, error } = await supabase.from('communities')
      .select('id, slug, name, type, city, campus, logo_url, plan').eq('status', 'verified').order('name').limit(100)
    if (error) throw error
    return (data ?? []) as PublicCommunity[]
  },

  /** Verified communities linked to a partner (public fields only). */
  async listPartnerCommunities(partnerId: string): Promise<{ id: string; slug: string; name: string; type: string; logo_url: string | null }[]> {
    const { data, error } = await supabase.rpc('list_partner_communities', { p_partner_id: partnerId })
    if (error) throw error
    return (data ?? []) as { id: string; slug: string; name: string; type: string; logo_url: string | null }[]
  },

  /** Verified communities that can be the parent of a study circle. */
  async parentOptions(): Promise<{ slug: string; name: string }[]> {
    const { data, error } = await supabase.from('communities')
      .select('slug, name, type').eq('status', 'verified').neq('type', 'study_circle').order('name').limit(200)
    if (error) throw error
    return (data ?? []) as { slug: string; name: string }[]
  },

  // ---- events (organizer) ----
  /** Public URL of an uploaded event cover (events.cover_path). */
  coverUrl: (path: string) => supabase.storage.from('event-covers').getPublicUrl(path).data.publicUrl,
  saveEvent: (e: EventFormInput) =>
    rpc<string>('save_event', {
      p_id: e.id, p_community_id: e.communityId, p_title: clean(e.title), p_description: clean(e.description),
      p_starts_at: e.startsAt, p_ends_at: e.endsAt, p_location_id: e.locationId, p_venue_text: clean(e.venueText),
      p_lat: e.lat, p_lng: e.lng, p_audience: e.audience, p_languages: e.languages, p_food: e.food,
      p_fee_text: clean(e.feeText), p_prayer_overlap: e.prayerOverlap, p_prayer_break: clean(e.prayerBreak),
      p_teacher_name: clean(e.teacherName), p_cover_path: e.coverPath ?? null, p_room_details: clean(e.roomDetails),
      p_repeat_weeks: e.repeatWeeks, p_category: e.category,
    }),
  /** Returns 'approved' or 'pending'. */
  submitEvent: (eventId: string, confirmed: boolean) => rpc<'approved' | 'pending'>('submit_event', { p_event_id: eventId, p_confirmed: confirmed }),
  cancelEvent: (eventId: string, reason: string) => rpc<null>('cancel_event', { p_event_id: eventId, p_reason: clean(reason) }),
  myCommunityEvents: (communityId: string) => rpc<ManagedEvent[]>('get_my_community_events', { p_community_id: communityId }),

  /** The event as the organizer saved it (named columns only; flags and reject reason come from myCommunityEvents). */
  async getEventForEdit(eventId: string) {
    const { data, error } = await supabase.from('events')
      .select('id, community_id, title, description, starts_at, ends_at, location_id, venue_text, lat, lng, category, audience, languages, food, fee_text, prayer_overlap, prayer_break, teacher_name, cover_path, status, is_weekly')
      .eq('id', eventId).maybeSingle()
    if (error) throw error
    return data
  },

  // ---- lists ----
  listEvents: (opts: { from?: string; to?: string; locationId?: number; communityId?: string; audience?: string; language?: string; city?: string; limit?: number } = {}) =>
    rpc<EventListItem[]>('list_events', {
      p_from: opts.from ?? new Date().toISOString(),
      p_to: opts.to ?? new Date(Date.now() + 14 * 86400000).toISOString(),
      p_location_id: opts.locationId ?? null, p_community_id: opts.communityId ?? null,
      p_audience: opts.audience ?? null, p_language: opts.language ?? null, p_city: opts.city ?? null,
      p_limit: opts.limit ?? 100,
    }),

  // ---- events (member) ----
  /** One approved event (named columns; RLS hides anything that is not public or not yours). */
  async getEvent(id: string): Promise<EventDetail | null> {
    const ref = parseEventRef(id)
    if (ref && 'prefix' in ref) return null // a slug the router could not match
    const { data, error } = await supabase.from('events')
      .select('id, community_id, title, description, starts_at, ends_at, location_id, venue_text, lat, lng, category, audience, languages, food, fee_text, prayer_break, teacher_name, cover_path, status, is_weekly, cancel_reason, community:communities(id, slug, name, type, logo_url)')
      .eq('id', id).maybeSingle()
    if (error) throw error
    return data as unknown as EventDetail | null
  },

  /** The full id of the one visible event whose id starts with these 8 characters, else null. */
  async findEventId(prefix: string): Promise<string | null> {
    const { data, error } = await supabase.from('events').select('id')
      .gte('id', `${prefix}-0000-0000-0000-000000000000`).lte('id', `${prefix}-ffff-ffff-ffff-ffffffffffff`).limit(2)
    if (error) throw error
    return data?.length === 1 ? (data[0] as { id: string }).id : null
  },

  /** Counts a view of the event page. Returns the funnel for its organizers and admins, null for everyone else. Never throws. */
  async recordView(eventId: string): Promise<EventFunnel | null> {
    try {
      return (await rpc<EventFunnel | null>('record_event_view', { p_event_id: eventId, p_device: viewerDeviceId() })) ?? null
    } catch (e) {
      console.warn('[events] view', e)
      return null
    }
  },

  getCounts: (eventId: string) => rpc<EventCounts | null>('get_event_counts', { p_event_id: eventId }),

  /** status 'none' removes the RSVP. Returns the new counts. */
  rsvp: (eventId: string, status: 'going' | 'interested' | 'none', opts: { showName?: boolean; remindDay?: boolean; remind2h?: boolean } = {}) =>
    rpc<EventCounts>('rsvp_event', {
      p_event_id: eventId, p_status: status, p_show_name: opts.showName ?? false,
      p_remind_day: opts.remindDay ?? true, p_remind_2h: opts.remind2h ?? true,
    }),

  /** Upcoming events the signed-in user RSVPed to (own RSVP rows, then the public list). */
  async myEvents(): Promise<EventListItem[]> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []
    const { data: rows, error } = await supabase.from('event_rsvps').select('event_id').eq('user_id', user.id)
    if (error) throw error
    const ids = new Set((rows ?? []).map((r: { event_id: string }) => r.event_id))
    if (!ids.size) return []
    const all = await this.listEvents({ to: new Date(Date.now() + 365 * 86400000).toISOString(), limit: 200 })
    return all.filter((e) => ids.has(e.id))
  },

  /** Communities the signed-in user follows. */
  async followedCommunities(): Promise<FollowedCommunity[]> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []
    const { data: rows, error: e1 } = await supabase.from('community_follows').select('community_id').eq('user_id', user.id)
    if (e1) throw e1
    const ids = (rows ?? []).map((r: { community_id: string }) => r.community_id)
    if (!ids.length) return []
    const { data, error } = await supabase.from('communities').select('id, slug, name, type, logo_url').in('id', ids).eq('status', 'verified').order('name')
    if (error) throw error
    return (data ?? []) as FollowedCommunity[]
  },

  // ---- reports and sponsors ----
  /** Returns { reported, hidden }: hidden is true when this report was the fifth and the event was taken down. */
  reportEvent: (eventId: string, reason: EventReportReason, note: string) =>
    rpc<{ reported: boolean; hidden: boolean }>('report_event', { p_event_id: eventId, p_reason: reason, p_note: clean(note) || null }),
  /** Admin: why an event was reported (reasons and notes only; reporters stay anonymous). */
  adminEventReports: (eventId: string) => rpc<EventReportRow[]>('admin_list_event_reports', { p_event_id: eventId }),
  /** Organizer: sponsors attached to the community's events, including those waiting for its OK. */
  mySponsors: (communityId: string) => rpc<MySponsor[]>('get_my_event_sponsors', { p_community_id: communityId }),
  respondSponsor: (sponsorId: string, accept: boolean) => rpc<null>('respond_event_sponsor', { p_sponsor_id: sponsorId, p_accept: accept }),
  /** The single "Sponsored" card for this Home week, or null. */
  async homeSponsor(): Promise<HomeSponsor | null> {
    const data = await rpc<HomeSponsor | null>('get_home_event_sponsor', {})
    return data ?? null
  },
  /** The accepted, running sponsor of one event (public read), or null. */
  async eventSponsor(eventId: string): Promise<{ name: string; logo_url: string | null; link_url: string | null } | null> {
    const { data, error } = await supabase.from('event_sponsors')
      .select('sponsor_name, logo_url, link_url').eq('event_id', eventId).eq('community_accepted', true)
      .lte('starts_at', new Date().toISOString()).gte('ends_at', new Date().toISOString()).limit(1).maybeSingle()
    if (error) throw error
    return data ? { name: (data as { sponsor_name: string }).sponsor_name, logo_url: (data as { logo_url: string | null }).logo_url, link_url: (data as { link_url: string | null }).link_url } : null
  },
  /** Admin: every sponsor row (the price column is not readable even by admins; it is write-only here). */
  async adminSponsors(): Promise<AdminSponsorRow[]> {
    const { data, error } = await supabase.from('event_sponsors')
      .select('id, event_id, home_week_start, location_id, partner_id, sponsor_name, logo_url, link_url, community_accepted, starts_at, ends_at')
      .order('starts_at', { ascending: false }).limit(100)
    if (error) throw error
    return (data ?? []) as AdminSponsorRow[]
  },
  adminSaveSponsor: (i: SponsorInput) =>
    rpc<string>('admin_set_event_sponsor', {
      p_id: i.id, p_event_id: i.eventId, p_home_week_start: i.homeWeekStart, p_location_id: i.locationId, p_partner_id: i.partnerId,
      p_sponsor_name: clean(i.name), p_logo_url: clean(i.logoUrl), p_link_url: clean(i.linkUrl),
      p_starts_at: i.startsAt, p_ends_at: i.endsAt, p_price_nt: i.priceNt,
    }),
  adminDeleteSponsor: (id: string) => rpc<null>('admin_delete_event_sponsor', { p_id: id }),

  // ---- attendance ----
  /** Organizer: the rotating door code (also registers this device against the plan's device limit). */
  doorCode: (eventId: string, deviceId: string) => rpc<DoorCode>('get_event_door_code', { p_event_id: eventId, p_device_id: deviceId }),
  /** Organizer: +1 / -1 walk-in. Walk-ins are a number, never a person. */
  walkin: (eventId: string, delta: 1 | -1) => rpc<number>('record_event_walkin', { p_event_id: eventId, p_delta: delta }),
  /** Attendee: check in with the code from the door QR. shareName null = use the RSVP setting. */
  checkIn: (eventId: string, code: string, shareName: boolean | null) =>
    rpc<CheckInResult>('check_in_event', { p_event_id: eventId, p_code: code, p_share_name: shareName }),
  /** Attendee: the personal pass to show the organizer. */
  getPass: (eventId: string) => rpc<string>('get_event_pass', { p_event_id: eventId }),
  /** Organizer: check someone in from their pass. */
  checkInByPass: (eventId: string, pass: string) => rpc<CheckInResult>('check_in_by_pass', { p_event_id: eventId, p_pass: pass }),
  /** Attendee fallback: within 300 m of the venue. The location is not stored. */
  checkInGps: (eventId: string, lat: number, lng: number) =>
    rpc<CheckInResult>('check_in_event_gps', { p_event_id: eventId, p_lat: lat, p_lng: lng }),
  // null when it cannot be read (offline, or the server does not have it yet): the screen then stays out of the way
  organizerTermsToAccept: () => rpc<{ version: number; required: boolean }>('organizer_terms_status', {})
    .then((s) => (s?.required ? s.version : null)).catch(() => null),
  acceptOrganizerTerms: (version: number) => rpc<void>('accept_organizer_terms', { p_version: version }),
  getAttendance: (eventId: string) => rpc<EventAttendance>('get_event_attendance', { p_event_id: eventId }),
  communityInsights: (communityId: string) => rpc<CommunityInsights>('get_community_insights', { p_community_id: communityId }),
  getInsights: (eventId: string) => rpc<EventInsights>('get_event_insights', { p_event_id: eventId }),

  // ---- admin ----
  adminListCommunities: (status: CommunityStatus | null = 'pending') => rpc<AdminCommunityRow[]>('admin_list_communities', { p_status: status }),
  adminReviewCommunity: (id: string, status: CommunityStatus, note: string) =>
    rpc<null>('admin_review_community', { p_id: id, p_status: status, p_note: clean(note) || null }),
  adminSetCommunityPlan: (id: string, plan: string) => rpc<null>('admin_set_community_plan', { p_id: id, p_plan: plan }),
  adminEventQueue: () => rpc<AdminQueueEvent[]>('admin_list_event_queue'),
  adminReviewEvent: (id: string, decision: 'approve' | 'reject' | 'hide', reason: string) =>
    rpc<null>('admin_review_event', { p_event_id: id, p_decision: decision, p_reason: clean(reason) || null }),

  /** A time-limited link to a private proof document (admins only; storage RLS enforces it). */
  async proofUrl(path: string): Promise<string | null> {
    const { data } = await supabase.storage.from('claim-proofs').createSignedUrl(path, 3600)
    return data?.signedUrl ?? null
  },

  /** Uploads a proof document into the applicant's own folder of the private bucket and returns its path. */
  async uploadProof(file: File): Promise<string | null> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg'
    const path = `${user.id}/community/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
    const { error } = await supabase.storage.from('claim-proofs').upload(path, file, { upsert: false })
    return error ? null : path
  },
}
