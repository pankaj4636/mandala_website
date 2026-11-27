/**
 * "Notify me" requests (FR-AC-06): back in stock for a sold-out print, or "tell me about similar pieces"
 * for a sold original. Guests can ask with just an email. The email itself is sent by the automation
 * in Week 6; this only records the request, once per person and target.
 */
import { isEmail } from './account';

export type NotifyKind = 'back_in_stock' | 'similar';

export interface NotifyRequest {
  email?: unknown;
  kind?: unknown;
  artworkId?: unknown;
  variantId?: unknown;
  /** honeypot: real people leave it empty */
  website?: unknown;
}

export interface NotifyTarget {
  /** for back_in_stock: the variant is out of stock; for similar: the artwork is sold */
  unavailable: boolean;
}

export interface NotifyRepo {
  findVariant(variantId: string): Promise<(NotifyTarget & { artworkId: string }) | null>;
  findArtwork(artworkId: string): Promise<NotifyTarget | null>;
  /** returns true if a new request was stored, false if the same one already existed */
  addAlert(a: {
    email: string;
    kind: NotifyKind;
    artworkId: string | null;
    variantId: string | null;
  }): Promise<boolean>;
}

export type NotifyResult = { ok: true; message: string } | { ok: false; status: 400 | 409; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export async function requestNotify(req: NotifyRequest, repo: NotifyRepo): Promise<NotifyResult> {
  // a filled honeypot gets the same friendly answer, and nothing is stored
  if (str(req.website)) return { ok: true, message: 'Thank you. We will email you.' };

  const email = str(req.email).toLowerCase();
  if (!isEmail(email)) return { ok: false, status: 400, error: 'Enter a valid email address.' };
  const kind = req.kind === 'back_in_stock' || req.kind === 'similar' ? req.kind : null;
  if (!kind) return { ok: false, status: 400, error: 'Invalid request.' };

  if (kind === 'back_in_stock') {
    const variantId = str(req.variantId);
    if (!UUID.test(variantId)) return { ok: false, status: 400, error: 'Invalid request.' };
    const v = await repo.findVariant(variantId);
    if (!v) return { ok: false, status: 400, error: 'We could not find that piece.' };
    if (!v.unavailable)
      return { ok: false, status: 409, error: 'Good news: this one is in stock right now.' };
    const added = await repo.addAlert({ email, kind, artworkId: v.artworkId, variantId });
    return {
      ok: true,
      message: added
        ? 'Thank you. We will email you when it is back.'
        : 'You are already on the list for this one.',
    };
  }

  const artworkId = str(req.artworkId);
  if (!UUID.test(artworkId)) return { ok: false, status: 400, error: 'Invalid request.' };
  const a = await repo.findArtwork(artworkId);
  if (!a) return { ok: false, status: 400, error: 'We could not find that piece.' };
  if (!a.unavailable) return { ok: false, status: 409, error: 'This original is still available.' };
  const added = await repo.addAlert({ email, kind, artworkId, variantId: null });
  return {
    ok: true,
    message: added
      ? 'Thank you. We will tell you about similar pieces.'
      : 'You are already on the list for similar pieces.',
  };
}
