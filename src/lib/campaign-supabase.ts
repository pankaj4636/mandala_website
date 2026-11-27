/** Supabase implementation of CampaignRepo (service-role client; the sending functions are not callable from browsers). */
import type { SupabaseClient } from '@supabase/supabase-js';
import { imageUrl } from './cloudinary';
import type { Campaign, CampaignRepo } from './campaign-service';
import type { EmailArtwork, OfferInfo } from './marketing-emails';

const must = <T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as NonNullable<T>;
};

/** story is admin-editor HTML: strip tags and collapse spaces, then cut at a word boundary */
export function storyExcerpt(html: string | null, max = 220): string {
  const text = (html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 40))}…`;
}

interface Row {
  id: string;
  slug: string;
  title: string;
  medium: string | null;
  width_cm: number | null;
  height_cm: number | null;
  story: string | null;
  artwork_images: { cloudinary_public_id: string; alt: string; kind: string; sort_order: number }[];
  variants: { price_paise: number; is_original: boolean }[];
}

export function createCampaignRepo(db: SupabaseClient, cloudName: string): CampaignRepo {
  return {
    async claimDue() {
      const { data, error } = await db.rpc('claim_due_campaign');
      if (error) throw new Error(`claim: ${error.message}`);
      const c = data as Campaign | null;
      return c && c.id ? c : null;
    },
    async loadArtworks(ids) {
      if (ids.length === 0) return [];
      const rows = must(
        await db
          .from('artworks')
          .select(
            'id,slug,title,medium,width_cm,height_cm,story,artwork_images(cloudinary_public_id,alt,kind,sort_order),variants(price_paise,is_original)',
          )
          .in('id', ids)
          .eq('status', 'published'),
        'artworks',
      ) as unknown as Row[];
      const out: EmailArtwork[] = [];
      for (const id of ids) {
        const r = rows.find((x) => x.id === id);
        if (!r) continue;
        const img = [...r.artwork_images].sort((a, b) =>
          a.kind === 'main' ? -1 : b.kind === 'main' ? 1 : a.sort_order - b.sort_order,
        )[0];
        const original = r.variants.find((v) => v.is_original);
        const prints = r.variants.filter((v) => !v.is_original).map((v) => v.price_paise);
        out.push({
          id: r.id,
          slug: r.slug,
          title: r.title,
          imageUrl:
            img && cloudName
              ? imageUrl(cloudName, img.cloudinary_public_id, { width: 1080, crop: 'limit' })
              : null,
          imageAlt: img?.alt ?? r.title,
          size: r.width_cm && r.height_cm ? `${r.width_cm} × ${r.height_cm} cm` : null,
          medium: r.medium,
          storyExcerpt: storyExcerpt(r.story),
          originalPricePaise: original?.price_paise ?? null,
          printFromPaise: prints.length ? Math.min(...prints) : null,
        });
      }
      return out;
    },
    async loadOffer(offerId) {
      const { data, error } = await db
        .from('offers')
        .select('name,code,kind,value,buy_n,min_order_paise,ends_at,starts_at,active')
        .eq('id', offerId)
        .maybeSingle();
      if (error) throw new Error(`offer: ${error.message}`);
      const o = data as {
        name: string;
        code: string | null;
        kind: OfferInfo['kind'];
        value: number;
        buy_n: number | null;
        min_order_paise: number;
        ends_at: string | null;
        active: boolean;
      } | null;
      if (!o?.active || (o.ends_at && new Date(o.ends_at) <= new Date())) return null;
      return {
        name: o.name,
        code: o.code,
        kind: o.kind,
        value: o.value,
        buyN: o.buy_n,
        minOrderPaise: o.min_order_paise,
        endsAt: o.ends_at ? new Date(o.ends_at) : null,
      };
    },
    async pending(campaignId, limit) {
      const rows = must(
        await db.rpc('campaign_pending_recipients', { p_campaign: campaignId, p_limit: limit }),
        'pending',
      ) as {
        subscriber_id: string;
        email: string;
      }[];
      return rows.map((r) => ({ subscriberId: r.subscriber_id, email: r.email }));
    },
    async begin(campaignId, subscriberId) {
      return must(
        await db.rpc('begin_send', { p_campaign: campaignId, p_subscriber: subscriberId }),
        'begin',
      ) as boolean;
    },
    async markSent(campaignId, subscriberId, messageId) {
      must(
        await db
          .from('email_sends')
          .update({ status: 'sent', provider_message_id: messageId })
          .eq('campaign_id', campaignId)
          .eq('subscriber_id', subscriberId)
          .select('id'),
        'mark sent',
      );
    },
    async markFailed(campaignId, subscriberId, error) {
      // stays 'queued' with the error recorded; the row also stops this person being retried in a loop
      await db
        .from('email_sends')
        .update({ error: error.slice(0, 300) })
        .eq('campaign_id', campaignId)
        .eq('subscriber_id', subscriberId);
    },
    async finish(campaignId) {
      must(await db.rpc('finish_campaign', { p_campaign: campaignId }), 'finish');
    },
    async cancel(campaignId) {
      must(
        await db.from('email_campaigns').update({ status: 'cancelled' }).eq('id', campaignId).select('id'),
        'cancel',
      );
    },
  };
}

import type { WelcomeRepo } from './welcome-service';

export function createWelcomeRepo(db: SupabaseClient): WelcomeRepo {
  return {
    async claim(limit, percent) {
      const rows = must(await db.rpc('claim_welcome', { p_limit: limit, p_percent: percent }), 'welcome') as {
        subscriber_id: string;
        email: string;
        code: string;
        ends_at: string;
      }[];
      return rows.map((r) => ({
        subscriberId: r.subscriber_id,
        email: r.email,
        code: r.code,
        endsAt: r.ends_at,
      }));
    },
    async unclaim(subscriberId, code) {
      await db.rpc('unclaim_welcome', { p_subscriber: subscriberId, p_code: code });
    },
  };
}

import type { StockAlertRepo } from './stock-alert-service';

export function createStockAlertRepo(db: SupabaseClient, cloudName: string): StockAlertRepo {
  const artworks = createCampaignRepo(db, cloudName);
  return {
    async claim(limit) {
      const rows = must(await db.rpc('claim_stock_alerts', { p_limit: limit }), 'stock alerts') as {
        alert_id: string;
        email: string;
        kind: 'back_in_stock' | 'similar';
        artwork_id: string;
        variant_label: string | null;
      }[];
      return rows.map((r) => ({
        alertId: r.alert_id,
        email: r.email,
        kind: r.kind,
        artworkId: r.artwork_id,
        variantLabel: r.variant_label,
      }));
    },
    async unclaim(alertId) {
      await db.rpc('unclaim_stock_alert', { p_alert: alertId });
    },
    loadArtworks: artworks.loadArtworks,
  };
}

import type { CommissionRepo } from './commission-service';

export function createCommissionRepo(db: SupabaseClient): CommissionRepo {
  return {
    async create(c) {
      let artworkId: string | null = null;
      if (c.referenceArtworkSlug) {
        const a = await db.from('artworks').select('id').eq('slug', c.referenceArtworkSlug).maybeSingle();
        artworkId = (a.data as { id: string } | null)?.id ?? null;
      }
      const row = must(
        await db
          .from('commissions')
          .insert({
            name: c.name,
            phone: c.phone,
            email: c.email,
            occasion: c.occasion,
            size: c.size,
            colours: c.colours,
            meaning: c.meaning,
            budget_band: c.budgetBand,
            deadline: c.deadline,
            reference_artwork_id: artworkId,
            reference_urls: c.referenceUrls,
            sketch_url: c.sketchUrl,
          })
          .select('ref')
          .single(),
        'commission',
      ) as { ref: string };
      return row.ref;
    },
  };
}

/** Commission advance payments (FR-CM-06): only the signed payment_link.paid webhook calls this. */
export function createCommissionPaymentRepo(db: SupabaseClient): {
  markAdvancePaid(ref: string, linkId: string): Promise<boolean>;
} {
  return {
    async markAdvancePaid(ref, linkId) {
      const { data, error } = await db
        .from('commissions')
        .update({ status: 'advance_paid' })
        .eq('ref', ref)
        .eq('razorpay_payment_link_id', linkId)
        .in('status', ['new', 'quoted'])
        .select('id');
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },
  };
}

import type { AbandonedRepo } from './abandoned-cart-service';

export function createAbandonedRepo(db: SupabaseClient, cloudName: string): AbandonedRepo {
  const artworks = createCampaignRepo(db, cloudName);
  return {
    async claim(limit) {
      const rows = must(await db.rpc('claim_abandoned_carts', { p_limit: limit }), 'abandoned carts') as {
        order_id: string;
        subscriber_id: string;
        email: string;
        artwork_ids: string[];
      }[];
      return rows.map((r) => ({
        orderId: r.order_id,
        subscriberId: r.subscriber_id,
        email: r.email,
        artworkIds: r.artwork_ids,
      }));
    },
    async unclaim(orderId) {
      await db.rpc('unclaim_abandoned_cart', { p_order: orderId });
    },
    loadArtworks: artworks.loadArtworks,
  };
}
