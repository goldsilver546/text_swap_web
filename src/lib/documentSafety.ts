export type DocumentClass =
  | 'marketing_or_general'
  | 'certificate'
  | 'diploma'
  | 'transcript'
  | 'government_id'
  | 'receipt'
  | 'invoice'
  | 'bank_statement'
  | 'contract'
  | 'official_document';

export interface DocumentSafetyResult {
  allowedForEdit: boolean;
  allowedForFontDetection: boolean;
  documentClass: DocumentClass;
  confidence: number;
  matchedSignals: string[];
  reason: string;
}

interface ClassificationRule {
  documentClass: Exclude<DocumentClass, 'marketing_or_general'>;
  label: string;
  strongPhrases: RegExp[];
  supportingTokens: RegExp[];
}

const RULES: ClassificationRule[] = [
  {
    documentClass: 'diploma',
    label: 'academic diploma or degree',
    strongPhrases: [
      /\bcertificate\s+of\s+graduation\b/i,
      /\bhas\s+conferred\s+the\s+degree\b/i,
      /\bbachelor\s+of\s+(?:science|arts|engineering|commerce)\b/i,
      /\bmaster\s+of\s+(?:science|arts|business)\b/i,
      /\bdoctor\s+of\s+philosophy\b/i,
      /\bijazah\b/i,
      /\bsurat\s+tanda\s+tamat\s+belajar\b/i,
      /\bgelar\s+(?:sarjana|magister|doktor)\b/i,
      /\brektor\b/i,
      /\bdekan\b/i,
    ],
    supportingTokens: [
      /\bdiploma\b/i,
      /\buniversity\b/i,
      /\buniversitas\b/i,
      /\bfaculty\b/i,
      /\bfakultas\b/i,
      /\bcum\s+laude\b/i,
      /\bgraduation\b/i,
      /\bnim\b/i,
    ],
  },
  {
    documentClass: 'transcript',
    label: 'academic transcript or grade report',
    strongPhrases: [
      /\bacademic\s+transcript\b/i,
      /\bofficial\s+transcript\b/i,
      /\btranskrip\s+nilai\b/i,
      /\bkartu\s+hasil\s+studi\b/i,
      /\bgrade\s+point\s+average\b/i,
      /\bindeks\s+prestasi\b/i,
    ],
    supportingTokens: [
      /\btranscript\b/i,
      /\bgpa\b/i,
      /\bipk\b/i,
      /\bsemester\b/i,
      /\bcredits?\s+earned\b/i,
      /\bsks\b/i,
      /\bcourse\s+code\b/i,
    ],
  },
  {
    documentClass: 'certificate',
    label: 'certificate or official award',
    strongPhrases: [
      /\bcertificate\s+of\s+(?:completion|achievement|appreciation|attendance|authenticity|registration)\b/i,
      /\bthis\s+is\s+to\s+certify\s+that\b/i,
      /\bhereby\s+certifies?\s+that\b/i,
      /\bsertifikat\b/i,
      /\bpiagam\s+penghargaan\b/i,
      /\bdiberikan\s+kepada\b/i,
      /\bcredential\s+id\b/i,
    ],
    supportingTokens: [
      /\bcertificate\b/i,
      /\bcertify\b/i,
      /\baccredited\b/i,
      /\blicense\s+number\b/i,
      /\bnomor\s+sertifikat\b/i,
      /\bsignature\b/i,
      /\bseal\b/i,
    ],
  },
  {
    documentClass: 'government_id',
    label: 'government ID, passport, or driver license',
    strongPhrases: [
      /\bkartu\s+tanda\s+penduduk\b/i,
      /\bsurat\s+izin\s+mengemudi\b/i,
      /\bdriver['’]?s?\s+licen[sc]e\b/i,
      /\bnational\s+identity\s+card\b/i,
      /\bpassport\s+no\b/i,
      /\brepublik\s+indonesia\b/i,
      /\bdepartment\s+of\s+state\b/i,
      /\bnik\s*[:#]?\s*\d{10,16}\b/i,
      /\bsocial\s+security\b/i,
    ],
    supportingTokens: [
      /\bpassport\b/i,
      /\bpaspor\b/i,
      /\bktp\b/i,
      /\bdate\s+of\s+birth\b/i,
      /\btanggal\s+lahir\b/i,
      /\bnationality\b/i,
      /\bkewarganegaraan\b/i,
      /\bexpiry\s+date\b/i,
      /\bberlaku\s+hingga\b/i,
    ],
  },
  {
    documentClass: 'bank_statement',
    label: 'bank statement or financial account record',
    strongPhrases: [
      /\bbank\s+statement\b/i,
      /\bstatement\s+of\s+account\b/i,
      /\brekening\s+koran\b/i,
      /\bmutasi\s+rekening\b/i,
      /\bopening\s+balance\b/i,
      /\bclosing\s+balance\b/i,
      /\baccount\s+number\s*[:#]?\s*[\d\-*]{6,}\b/i,
      /\brouting\s+number\b/i,
    ],
    supportingTokens: [
      /\biban\b/i,
      /\bswift\b/i,
      /\bsaldo\s+awal\b/i,
      /\bsaldo\s+akhir\b/i,
      /\bdebit\b/i,
      /\bcredit\b/i,
      /\bbalance\b/i,
    ],
  },
  {
    documentClass: 'invoice',
    label: 'tax invoice or billing statement',
    strongPhrases: [
      /\btax\s+invoice\b/i,
      /\binvoice\s*(?:no|number|#)\b/i,
      /\bfaktur\s+pajak\b/i,
      /\bbill\s+to\b/i,
      /\bamount\s+due\b/i,
      /\bbalance\s+due\b/i,
      /\bnpwp\b/i,
    ],
    supportingTokens: [
      /\binvoice\b/i,
      /\bsubtotal\b/i,
      /\bvat\b/i,
      /\bppn\b/i,
      /\bdue\s+date\b/i,
      /\bjatuh\s+tempo\b/i,
      /\bremit\s+payment\b/i,
    ],
  },
  {
    documentClass: 'receipt',
    label: 'payment receipt or proof of purchase',
    strongPhrases: [
      /\bofficial\s+receipt\b/i,
      /\bpayment\s+receipt\b/i,
      /\bsales\s+receipt\b/i,
      /\btanda\s+terima\b/i,
      /\bstruk\s+pembayaran\b/i,
      /\bthank\s+you\s+for\s+your\s+purchase\b/i,
      /\bauth\s*code\b/i,
    ],
    supportingTokens: [
      /\breceipt\b/i,
      /\bkwitansi\b/i,
      /\bsubtotal\b/i,
      /\btax\b/i,
      /\bgrand\s+total\b/i,
      /\bpaid\s+by\b/i,
      /\bcashier\b/i,
      /\bvisa\s+\*{4}\b/i,
    ],
  },
  {
    documentClass: 'contract',
    label: 'legal contract or signed agreement',
    strongPhrases: [
      /\blegal\s+agreement\b/i,
      /\bnon-disclosure\s+agreement\b/i,
      /\bterms\s+and\s+conditions\s+of\s+employment\b/i,
      /\bsurat\s+perjanjian\b/i,
      /\bkontrak\s+kerja\b/i,
      /\bpihak\s+pertama\b/i,
      /\bpihak\s+kedua\b/i,
      /\bwitnesseth\b/i,
      /\bin\s+witness\s+whereof\b/i,
    ],
    supportingTokens: [
      /\bagreement\b/i,
      /\bcontract\b/i,
      /\bpasal\s+\d+\b/i,
      /\barticle\s+\d+\b/i,
      /\bsigned\s+by\b/i,
      /\bmeterai\b/i,
      /\bnotary\b/i,
    ],
  },
  {
    documentClass: 'official_document',
    label: 'official government or notarized document',
    strongPhrases: [
      /\bsurat\s+keterangan\b/i,
      /\bsurat\s+keputusan\b/i,
      /\bakta\s+(?:kelahiran|nikah|pendirian)\b/i,
      /\bbirth\s+certificate\b/i,
      /\bmarriage\s+certificate\b/i,
      /\bnotarized\b/i,
      /\bpower\s+of\s+attorney\b/i,
    ],
    supportingTokens: [
      /\bofficial\s+use\s+only\b/i,
      /\bnomor\s+surat\b/i,
      /\bkementerian\b/i,
      /\bministry\s+of\b/i,
    ],
  },
];

// Marketing / promotional context phrases reduce false positives on e.g. "Gift Certificate" or promo flyers
const MARKETING_DAMPENERS = [
  /\bdiscount\b/i,
  /\bsale\b/i,
  /\boff\b/i,
  /\bmenu\b/i,
  /\bespresso\b/i,
  /\bcroissant\b/i,
  /\blatte\b/i,
  /\bexhibition\b/i,
  /\bopening\s+night\b/i,
  /\brsvp\b/i,
  /\bserum\b/i,
  /\bfree\s+shipping\b/i,
];

export function classifyDocumentSafety(
  ocrText: string,
  fileName = ''
): DocumentSafetyResult {
  const combined = `${ocrText}\n${fileName}`.trim();

  if (!combined) {
    return {
      allowedForEdit: true,
      allowedForFontDetection: true,
      documentClass: 'marketing_or_general',
      confidence: 0.7,
      matchedSignals: [],
      reason: 'No sensitive document markers detected.',
    };
  }

  let marketingHits = 0;
  for (const regex of MARKETING_DAMPENERS) {
    if (regex.test(ocrText)) marketingHits++;
  }

  let bestMatch: {
    rule: ClassificationRule;
    score: number;
    signals: string[];
  } | null = null;

  for (const rule of RULES) {
    const signals: string[] = [];
    let score = 0;

    for (const phrase of rule.strongPhrases) {
      const m = combined.match(phrase);
      if (m) {
        score += 0.65;
        signals.push(m[0]);
      }
    }

    let supportCount = 0;
    for (const token of rule.supportingTokens) {
      const m = combined.match(token);
      if (m) {
        supportCount++;
        if (signals.length < 4) {
          signals.push(m[0]);
        }
      }
    }
    score += Math.min(0.6, supportCount * 0.22);

    if (marketingHits >= 2 && score < 0.9) {
      score *= 0.6;
    }

    if (!bestMatch || score > bestMatch.score) {
      bestMatch = { rule, score, signals };
    }
  }

  if (bestMatch && bestMatch.score >= 0.6) {
    const confidence = Math.min(0.99, Math.round(bestMatch.score * 100) / 100);
    return {
      allowedForEdit: false,
      allowedForFontDetection: true,
      documentClass: bestMatch.rule.documentClass,
      confidence,
      matchedSignals: bestMatch.signals.slice(0, 4),
      reason: `Text editing is disabled because this image appears to be a ${bestMatch.rule.label}. TextSwap only supports editing your own marketing materials, menus, posters, and flyers. You can still use Font Detection to inspect typography.`,
    };
  }

  return {
    allowedForEdit: true,
    allowedForFontDetection: true,
    documentClass: 'marketing_or_general',
    confidence: 0.85,
    matchedSignals: [],
    reason: 'Cleared for marketing and creative text editing.',
  };
}
