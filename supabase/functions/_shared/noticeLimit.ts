// Who may send another notice through notify-event. No Deno globals or URL imports, so vitest can import it.
export type TakeNotice = (userId: string | null) => PromiseLike<{ data: unknown; error: unknown }>

// Admins (and internal calls) are never limited. A broken check refuses, so it cannot turn into a flood.
export async function noticeAllowed(
  caller: { userId: string | null; isAdmin: boolean },
  take: TakeNotice,
): Promise<boolean> {
  if (caller.isAdmin) return true
  const { data, error } = await take(caller.userId)
  return !error && data === true
}
