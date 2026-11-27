/**
 * Policy pages (FR-TR-05, NFR-PR-01..08). Razorpay will not activate an account without live shipping,
 * refund, privacy, terms and contact pages. Numbers come from the site settings so they never drift from
 * what the checkout actually does. DRAFT wording: the artist (or a lawyer) should confirm before go-live,
 * especially the returns rules for originals (SRS §10.3).
 */
import { formatINR } from '../lib/money';
import type { SiteSettings } from '../lib/types';

export interface PolicySection {
  heading: string;
  paragraphs: string[];
}
export interface Policy {
  slug: 'shipping' | 'returns' | 'privacy' | 'terms';
  title: string;
  description: string;
  sections: PolicySection[];
}
export interface PolicyBusiness {
  name: string;
  legalName: string;
  address: string;
}

export const POLICY_SLUGS = ['shipping', 'returns', 'privacy', 'terms'] as const;
export const POLICY_UPDATED = '28 November 2026';

export function buildPolicies(s: SiteSettings, b: PolicyBusiness): Policy[] {
  const free = s.shipping.free_threshold_paise;
  const contact = `Write to ${s.contact.email} or message us on WhatsApp. We reply within ${s.contact.reply_hours} hours.`;
  return [
    {
      slug: 'shipping',
      title: 'Shipping policy',
      description: `How and when ${b.name} ships artwork across India, and what it costs.`,
      sections: [
        {
          heading: 'Where we ship',
          paragraphs: [
            'We ship within India. Every piece is packed flat and protected, and originals travel in a rigid, insured parcel.',
          ],
        },
        {
          heading: 'Dispatch time',
          paragraphs: [
            `Orders are dispatched within ${s.shipping.dispatch_days} working days of payment. Framed originals and large pieces can take a day longer to pack safely. You get an email with the tracking details as soon as the parcel is handed to the courier.`,
          ],
        },
        {
          heading: 'Shipping charges',
          paragraphs: [
            `Charges depend on the size of the piece: ${formatINR(s.shipping.rates_paise.S)} for small prints, ${formatINR(s.shipping.rates_paise.M)} for medium and ${formatINR(s.shipping.rates_paise.L)} for large pieces and originals. The exact amount is shown at checkout before you pay.`,
            free !== null
              ? `Shipping is free on orders of ${formatINR(free)} or more.`
              : 'Free shipping offers, when running, are shown at checkout.',
          ],
        },
        {
          heading: 'Delivery time',
          paragraphs: [
            'Delivery usually takes 3 to 7 working days after dispatch, longer for remote pin codes. Delays caused by couriers, weather or local restrictions are outside our control, but we will help you chase the parcel.',
          ],
        },
        {
          heading: 'Damaged or lost parcels',
          paragraphs: [
            'Please record a short unboxing video if you can, and tell us within 48 hours of delivery if anything is damaged. We will repair, replace or refund as described in our returns policy. If a parcel is lost in transit we will resend or refund in full.',
          ],
        },
        { heading: 'Questions', paragraphs: [contact] },
      ],
    },
    {
      slug: 'returns',
      title: 'Cancellation, returns and refunds',
      description: `Cancellation, return and refund rules for prints, originals and commissions at ${b.name}.`,
      sections: [
        {
          heading: 'Cancelling an order',
          paragraphs: [
            'You can cancel before we dispatch by contacting us. A paid order that has not shipped is refunded in full to the original payment method.',
          ],
        },
        {
          heading: 'Prints',
          paragraphs: [
            'If a print arrives damaged, defective or is not what you ordered, tell us within 7 days of delivery with photos. We will send a replacement or refund you in full, including shipping.',
            'Prints are made to order from the artist’s originals, so we cannot accept returns for change of mind, but we are happy to talk if something is not right.',
          ],
        },
        {
          heading: 'Originals',
          paragraphs: [
            'Each original is a one-of-one hand-drawn piece. If it arrives damaged, tell us within 48 hours with photos and we will repair it, or refund you in full if repair is not possible.',
            'Because an original cannot be made again, it is not returnable for change of mind. Every original ships with a certificate of authenticity.',
          ],
        },
        {
          heading: 'Commissions',
          paragraphs: [
            'A commission is made for you, so the advance is not refundable once the artist has started the piece. You approve the sketch before the final drawing begins. If we decline or cannot complete a commission, any advance you paid is refunded in full.',
          ],
        },
        {
          heading: 'How refunds are paid',
          paragraphs: [
            'Refunds go back to the original payment method within 5 to 7 working days of approval. Your bank may take a few more days to show it.',
          ],
        },
        { heading: 'Questions', paragraphs: [contact] },
      ],
    },
    {
      slug: 'privacy',
      title: 'Privacy policy',
      description: `What ${b.name} collects, why, how long we keep it, and how to have it deleted.`,
      sections: [
        {
          heading: 'Who we are',
          paragraphs: [
            `${b.legalName} (${b.address}) runs this website and decides how your information is used. Contact: ${s.contact.email}.`,
          ],
        },
        {
          heading: 'What we collect and why',
          paragraphs: [
            'Orders: your name, phone, email and delivery address, so we can take payment, ship your order, send your invoice and answer questions about it.',
            'Account: your email and, if you add them, saved addresses and wishlist, so you can sign in without a password and check out faster.',
            'Commissions and messages: whatever you send us, so we can reply and make your piece.',
            'Email updates: your email address, only if you tick a box to hear from us. We record when and how you agreed.',
            'We do not collect or store your card or UPI details. Payments are handled by Razorpay.',
          ],
        },
        {
          heading: 'Who we share it with',
          paragraphs: [
            'Only the services we need to run the shop: Razorpay (payments), Supabase (secure database), Resend (email), Cloudinary (images) and the courier that delivers your parcel. We do not sell your information.',
          ],
        },
        {
          heading: 'How long we keep it',
          paragraphs: [
            'Order records are kept for 8 years because tax law requires it. Account details are kept until you delete your account. Email subscriber details are removed when you ask, although we keep a record that you opted out so we never email you again.',
          ],
        },
        {
          heading: 'Your choices',
          paragraphs: [
            'Every marketing email has a one-click unsubscribe link, and you can change what you receive at any time without signing in.',
            `You can see and correct your details in your account, delete your account there, or ask us to do it by writing to ${s.contact.email}. When an account is deleted, your personal details are removed within 24 hours; order records we must keep are retained without your account link.`,
          ],
        },
        {
          heading: 'Cookies and analytics',
          paragraphs: [
            'We use only what the shop needs to work, such as keeping your cart on your device, plus cookie-free analytics that do not track you across sites.',
          ],
        },
        {
          heading: 'Complaints',
          paragraphs: [
            `If you are unhappy with how we handle your information, write to us at ${s.contact.email} and we will respond within 7 days.`,
          ],
        },
      ],
    },
    {
      slug: 'terms',
      title: 'Terms of sale',
      description: `The terms on which ${b.name} sells artwork, prints and commissions.`,
      sections: [
        {
          heading: 'About these terms',
          paragraphs: [
            `By placing an order on this website you agree to these terms. The seller is ${b.legalName}, ${b.address}.`,
          ],
        },
        {
          heading: 'Prices and payment',
          paragraphs: [
            'All prices are in Indian rupees. The price you see at checkout, including any shipping and discount, is the price you pay. Payment is taken online through Razorpay. An order is confirmed when payment succeeds and you receive our email.',
          ],
        },
        {
          heading: 'One-of-one originals',
          paragraphs: [
            'Each original exists once. While your payment is being completed we hold the piece for you for a short time; if payment does not complete, the hold is released and someone else may buy it.',
          ],
        },
        {
          heading: 'Colours and sizes',
          paragraphs: [
            'We photograph artwork carefully, but colours can look different on different screens. Sizes are given in centimetres and may vary by a few millimetres because the work is made by hand.',
          ],
        },
        {
          heading: 'Copyright',
          paragraphs: [
            'The artist keeps the copyright in every design. Buying a piece or print gives you the physical item and the right to display it, not the right to reproduce or sell copies.',
          ],
        },
        {
          heading: 'Our responsibility',
          paragraphs: [
            'If something goes wrong with an order we will put it right as set out in the shipping and returns policies. Our liability is limited to the price you paid for the item.',
          ],
        },
        {
          heading: 'Governing law',
          paragraphs: [
            'These terms are governed by the laws of India and the courts of the seller’s city have jurisdiction.',
          ],
        },
        { heading: 'Contact', paragraphs: [contact] },
      ],
    },
  ];
}
