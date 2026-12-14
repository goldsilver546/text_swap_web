import type { DemoPreset, FaqEntry, InfoModalTopic, PricingPlan } from '../types/textswap';

export const MAX_FILE_BYTES_FREE = 3 * 1024 * 1024; // 3 MB
export const MAX_FILE_BYTES_PAID = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export const HERO_HIGHLIGHTS = [
  'Same layout',
  'AI font matching',
  'No Photoshop',
] as const;

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'cafe-menu',
    label: 'Cafe Menu',
    category: 'Cotton card on marble',
    baseImageUrl: '/src/assets/images/scene_cafe_menu_1797215533896.jpg',
    aspectClass: 'aspect-[3/4]',
    detectedFont: 'Playfair Display · Bold Serif',
    beforeSummary: 'AUTUMN HARVEST · $5.50',
    afterSummary: 'WINTER SOLSTICE · $6.00',
    sampleFileName: 'sample-cafe-menu.png',
  },
  {
    id: 'event-poster',
    label: 'Event Poster',
    category: 'Matte print on plaster',
    baseImageUrl: '/src/assets/images/scene_event_poster_1797215535922.jpg',
    aspectClass: 'aspect-[3/4]',
    detectedFont: 'Oswald · Condensed Sans',
    beforeSummary: 'OPENING NIGHT · NOV 14',
    afterSummary: 'CLOSING WEEKEND · DEC 20',
    sampleFileName: 'sample-event-poster.png',
  },
  {
    id: 'retail-card',
    label: 'Product Ad',
    category: 'Angled card on travertine',
    baseImageUrl: '/src/assets/images/scene_retail_flyer_1797215535110.jpg',
    aspectClass: 'aspect-[4/3]',
    detectedFont: 'Plus Jakarta Sans · Geometric',
    beforeSummary: 'BOTANICAL SERUM 04 · 20% OFF',
    afterSummary: 'RADIANCE ELIXIR 07 · ARCHIVE',
    sampleFileName: 'sample-product-card.png',
  },
];

export const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Upload',
    description:
      'Drop any poster, menu, flyer, or ad in PNG, JPG, or WebP. Free uploads support up to 3 MB; paid packs support up to 10 MB.',
  },
  {
    step: '02',
    title: 'Select text',
    description:
      'Drag boxes directly over the words you want to update, or type a plain-English instruction to let TextSwap locate the region.',
  },
  {
    step: '03',
    title: 'Replace and download',
    description:
      'Our vision pipeline matches the font, ink color, spacing, and surface perspective, then blends the new copy seamlessly.',
  },
] as const;

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: 'free',
    name: 'Free Starter',
    audience: 'For trying your first edit',
    priceLabel: '$0',
    billingNote: 'No card required on sign up',
    creditsLabel: '1 free edit included',
    maxFileSizeMb: 3,
    features: [
      '1 complete image edit on sign up',
      'Up to 3 MB per image (PNG, JPG, WebP)',
      'Automatic font detection & layout match',
      'Original resolution PNG download',
    ],
  },
  {
    id: 'starter-pack',
    name: 'Starter Pack',
    audience: 'For cafes, shops, and creators',
    priceLabel: '$9',
    billingNote: 'One-time payment · No subscription',
    creditsLabel: '100 credits (5 standard edits)',
    maxFileSizeMb: 10,
    highlighted: true,
    features: [
      '20 credits per standard edit',
      'Up to 10 MB uploads across all formats',
      'HD, Full HD, and PNG/JPG/WebP export',
      'Automatic credit refund if OCR check fails',
    ],
  },
  {
    id: 'studio-pack',
    name: 'Studio Pack',
    audience: 'For teams and frequent campaigns',
    priceLabel: '$35',
    billingNote: 'One-time payment · Credits never expire',
    creditsLabel: '500 credits (25 standard edits)',
    maxFileSizeMb: 10,
    features: [
      '20 credits per standard edit (4K export tier available)',
      'Up to 10 MB uploads with multi-box edits',
      'Recent 6 edits saved in your account history',
      'Automatic credit refund if verification fails',
    ],
  },
];

export const FAQ_ITEMS: FaqEntry[] = [
  {
    id: 'formats-limits',
    question: 'Which image formats and file sizes are supported?',
    answer:
      'TextSwap accepts PNG, JPG, and WebP files. Free accounts support uploads up to 3 MB, and paid credit packs raise the upload limit to 10 MB per image.',
  },
  {
    id: 'font-matching',
    question: 'How does TextSwap keep the same font and perspective?',
    answer:
      'For each selected box, our vision model identifies the typeface family, weight, letter-spacing, color, alignment, and 4-point surface perspective. We warp the replacement lettering to match the plane and blend ink texture with the underlying paper or stone.',
  },
  {
    id: 'credits-refund',
    question: 'How do credits and automatic refunds work?',
    answer:
      'Each standard edit uses 20 credits. After generating the edit, TextSwap runs an automated OCR verification check. If the output fails verification after retries, your 20 credits are refunded automatically.',
  },
  {
    id: 'allowed-documents',
    question: 'What kind of images are allowed on TextSwap?',
    answer:
      'TextSwap is built exclusively for your own menus, event posters, retail flyers, social ads, and marketing visuals. Uploading certificates, diplomas, transcripts, government IDs, receipts, invoices, bank statements, or legal contracts for text replacement is strictly blocked.',
  },
  {
    id: 'subscriptions',
    question: 'Is there a recurring monthly subscription?',
    answer:
      'No. Credit packs are strictly one-time purchases with no automatic renewals. Buy credits only when you have posters or menus to update.',
  },
];

export const LEGAL_DOCUMENTS: Record<
  Exclude<InfoModalTopic, 'contact'>,
  { title: string; updatedAt: string; sections: { heading: string; body: string }[] }
> = {
  privacy: {
    title: 'Privacy Policy',
    updatedAt: 'Effective December 2026',
    sections: [
      {
        heading: '1. Image Handling & Ephemeral Originals',
        body: 'Uploaded images are transmitted over encrypted TLS solely to detect typography and render your requested text replacements. Original source files are purged from temporary storage immediately after processing completes.',
      },
      {
        heading: '2. Account & Audit Records',
        body: 'For signed-in accounts, we store your recent edited outputs (up to 6 items), credit balance ledger, and non-reversible cryptographic image hashes with timestamps for abuse prevention and billing reconciliation.',
      },
      {
        heading: '3. AI Provenance Metadata',
        body: 'Every exported image embeds standard "edited with AI" metadata (and Content Credentials where supported) so recipients can verify AI-assisted modifications.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updatedAt: 'Effective December 2026',
    sections: [
      {
        heading: '1. Permitted Marketing & Creative Use',
        body: 'TextSwap is provided exclusively for updating text on marketing collateral, menus, event flyers, packaging mockups, and social graphics that you own or have explicit permission to modify.',
      },
      {
        heading: '2. Strict Prohibition on Document Forgery',
        body: 'You may NOT use TextSwap to alter, forge, or fabricate certificates, academic diplomas, transcripts, report cards, passports, national IDs, driver licenses, payment receipts, tax invoices, bank statements, or signed contracts. Automated document screening blocks edits on sensitive document classes.',
      },
      {
        heading: '3. Fair Use & Rate Limits',
        body: 'Automated scraping, bulk bypassing of upload limits, or attempts to circumvent document safety classifiers will result in immediate account suspension without refund.',
      },
    ],
  },
  refunds: {
    title: 'Refund & Credit Policy',
    updatedAt: 'Effective December 2026',
    sections: [
      {
        heading: '1. Automatic Verification Refunds',
        body: 'Every edit costs 20 credits (higher for 4K exports). If post-edit OCR verification detects that your requested words did not render accurately after automatic retries, the spent credits are returned to your balance automatically.',
      },
      {
        heading: '2. Unused Credit Packs',
        body: 'One-time credit packs never expire. If you purchased a credit pack by mistake and have not spent any credits from it, contact support within 14 days for a full refund.',
      },
    ],
  },
};
