/** FAQ (FR-CT-04). Plain strings so they also feed the FAQPage structured data. */
export interface Faq {
  q: string;
  a: string;
}

export const faqs: Faq[] = [
  {
    q: 'How long does shipping take?',
    a: 'Orders are dispatched within 3 working days and usually arrive 3 to 7 working days after that. You get tracking details by email as soon as your parcel ships.',
  },
  {
    q: 'Do you offer framing?',
    a: 'Originals can be framed on request and are priced accordingly on the artwork page. Prints ship unframed so they travel flat and safely, and fit standard frames.',
  },
  {
    q: 'How do I care for my mandala?',
    a: 'Hang it away from direct sunlight and damp walls. Dust gently with a dry soft cloth over the glass, never directly on the paper. Micron ink is lightfast, but strong sun will fade any paper over years.',
  },
  {
    q: 'Can I return a piece?',
    a: 'If anything arrives damaged or is not what you ordered, tell us within 7 days for prints or 48 hours for originals and we will put it right. Originals are one-of-one, so they are not returnable for change of mind. Full details are in our returns policy.',
  },
  {
    q: 'Do you take commissions?',
    a: 'Yes. Tell us what the piece is for, your size and colours, and any names or meanings to include. We send a sketch for your approval before the final drawing begins, and the finished piece ships framed.',
  },
  {
    q: 'Can I get a custom size?',
    a: 'Prints come in the sizes shown on each artwork. For another size, or a one-off, message us and we will tell you what is possible and the price.',
  },
  {
    q: 'Is my payment safe?',
    a: 'Payments are handled by Razorpay (UPI, cards, net banking and wallets). We never see or store your card or UPI details.',
  },
  {
    q: 'How do I know an original is authentic?',
    a: 'Every original comes with a signed certificate of authenticity that carries its title, size, year and a unique reference, and you can download it from your order page.',
  },
];
