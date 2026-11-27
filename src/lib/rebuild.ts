/**
 * Site rebuild trigger (FR-AD-03, SRS 6): saving in the admin calls a Cloudflare deploy hook, at most one build
 * per 60 seconds. A save that arrives inside the window is remembered as pending and picked up by the next
 * scheduled run, so the last change is never lost.
 */
export const REBUILD_WINDOW_SECONDS = 60;

export interface RebuildState {
  lastAt: number | null; // epoch seconds of the last build we triggered
  pending: boolean;
}

export interface RebuildStore {
  read(): Promise<RebuildState>;
  write(s: RebuildState): Promise<void>;
}

export type RebuildOutcome = 'started' | 'deferred' | 'idle' | 'failed';

/** requested=true when an admin just saved; false when the scheduled job is only collecting a pending one. */
export async function maybeRebuild(
  store: RebuildStore,
  fire: () => Promise<boolean>,
  requested: boolean,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<RebuildOutcome> {
  const s = await store.read();
  const want = requested || s.pending;
  if (!want) return 'idle';
  const quiet = s.lastAt === null || nowSeconds - s.lastAt >= REBUILD_WINDOW_SECONDS;
  if (!quiet) {
    if (!s.pending) await store.write({ ...s, pending: true });
    return 'deferred';
  }
  if (!(await fire())) {
    await store.write({ lastAt: s.lastAt, pending: true }); // try again on the next run
    return 'failed';
  }
  await store.write({ lastAt: nowSeconds, pending: false });
  return 'started';
}
