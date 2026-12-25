import {
  parsePhoneNumberFromString,
  type CountryCode,
  type NumberType,
} from 'libphonenumber-js/max';

export interface PhoneIntelligenceResult {
  input: string;
  valid: boolean;
  possible: boolean;
  e164: string | null;
  internationalFormat: string | null;
  nationalFormat: string | null;
  rfc3966: string | null;
  countryCode: CountryCode | null;
  countryName: string | null;
  callingCode: string | null;
  nationalNumber: string | null;
  lineType: NumberType | 'UNKNOWN';
  lineTypeLabel: string;
  regionHint: string;
  timezones: string[];
  carrierHint: string;
  carrierPortabilityNote: string;
  locationPrecision: 'country-and-prefix-region-only';
  locationDisclaimer: string;
  possibleCountries: string[];
  error?: string;
}

const REGION_DISPLAY =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

const LINE_TYPE_LABELS: Record<string, string> = {
  MOBILE: 'Mobile / Cellular',
  FIXED_LINE: 'Fixed Landline',
  FIXED_LINE_OR_MOBILE: 'Fixed Line or Mobile (shared numbering)',
  VOIP: 'VoIP / Internet Telephony',
  TOLL_FREE: 'Toll-Free Service',
  PREMIUM_RATE: 'Premium-Rate Service',
  SHARED_COST: 'Shared-Cost Number',
  PERSONAL_NUMBER: 'Personal Numbering',
  PAGER: 'Pager',
  UAN: 'Universal Access Number (UAN)',
  VOICEMAIL: 'Voicemail Access',
  UNKNOWN: 'Undetermined / Unallocated',
};

// Concise deterministic prefix-to-region map for NANPA (+1) & major international prefixes
const NANPA_AREA_REGIONS: Record<string, { region: string; tz: string }> = {
  '201': { region: 'New Jersey (Northeast), US', tz: 'America/New_York' },
  '202': { region: 'Washington, D.C., US', tz: 'America/New_York' },
  '206': { region: 'Seattle / Western Washington, US', tz: 'America/Los_Angeles' },
  '212': { region: 'New York City (Manhattan), NY, US', tz: 'America/New_York' },
  '213': { region: 'Los Angeles, CA, US', tz: 'America/Los_Angeles' },
  '214': { region: 'Dallas, TX, US', tz: 'America/Chicago' },
  '305': { region: 'Miami / South Florida, US', tz: 'America/New_York' },
  '310': { region: 'West Los Angeles / Santa Monica, CA, US', tz: 'America/Los_Angeles' },
  '312': { region: 'Chicago, IL, US', tz: 'America/Chicago' },
  '404': { region: 'Atlanta, GA, US', tz: 'America/New_York' },
  '408': { region: 'San Jose / Silicon Valley, CA, US', tz: 'America/Los_Angeles' },
  '415': { region: 'San Francisco, CA, US', tz: 'America/Los_Angeles' },
  '416': { region: 'Toronto, ON, Canada', tz: 'America/Toronto' },
  '425': { region: 'Eastside Seattle / Bellevue, WA, US', tz: 'America/Los_Angeles' },
  '512': { region: 'Austin, TX, US', tz: 'America/Chicago' },
  '514': { region: 'Montreal, QC, Canada', tz: 'America/Toronto' },
  '604': { region: 'Vancouver, BC, Canada', tz: 'America/Vancouver' },
  '617': { region: 'Boston, MA, US', tz: 'America/New_York' },
  '646': { region: 'New York City (Manhattan), NY, US', tz: 'America/New_York' },
  '650': { region: 'San Mateo / Palo Alto, CA, US', tz: 'America/Los_Angeles' },
  '702': { region: 'Las Vegas, NV, US', tz: 'America/Los_Angeles' },
  '713': { region: 'Houston, TX, US', tz: 'America/Chicago' },
  '718': { region: 'New York City (Outer Boroughs), NY, US', tz: 'America/New_York' },
  '800': { region: 'NANPA Toll-Free (Non-Geographic)', tz: 'Non-geographic' },
  '833': { region: 'NANPA Toll-Free (Non-Geographic)', tz: 'Non-geographic' },
  '844': { region: 'NANPA Toll-Free (Non-Geographic)', tz: 'Non-geographic' },
  '855': { region: 'NANPA Toll-Free (Non-Geographic)', tz: 'Non-geographic' },
  '866': { region: 'NANPA Toll-Free (Non-Geographic)', tz: 'Non-geographic' },
  '877': { region: 'NANPA Toll-Free (Non-Geographic)', tz: 'Non-geographic' },
  '888': { region: 'NANPA Toll-Free (Non-Geographic)', tz: 'Non-geographic' },
  '917': { region: 'New York City (Mobile / Overlay), NY, US', tz: 'America/New_York' },
  '929': { region: 'New York City (Outer Boroughs), NY, US', tz: 'America/New_York' },
};

const COUNTRY_DEFAULT_TIMEZONES: Record<string, string[]> = {
  US: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'],
  CA: ['America/Toronto', 'America/Vancouver'],
  GB: ['Europe/London'],
  DE: ['Europe/Berlin'],
  FR: ['Europe/Paris'],
  IN: ['Asia/Kolkata'],
  AU: ['Australia/Sydney', 'Australia/Melbourne'],
  JP: ['Asia/Tokyo'],
  SG: ['Asia/Singapore'],
  BR: ['America/Sao_Paulo'],
  NL: ['Europe/Amsterdam'],
  SE: ['Europe/Stockholm'],
  CH: ['Europe/Zurich'],
  ES: ['Europe/Madrid'],
  IT: ['Europe/Rome'],
  AE: ['Asia/Dubai'],
  KR: ['Asia/Seoul'],
};

const UK_PREFIX_HINTS: Array<{ prefix: string; region: string; carrier?: string }> = [
  { prefix: '20', region: 'London, United Kingdom' },
  { prefix: '121', region: 'Birmingham, United Kingdom' },
  { prefix: '131', region: 'Edinburgh, United Kingdom' },
  { prefix: '141', region: 'Glasgow, United Kingdom' },
  { prefix: '161', region: 'Manchester, United Kingdom' },
  { prefix: '800', region: 'UK Toll-Free (Non-Geographic)' },
  { prefix: '808', region: 'UK Toll-Free (Non-Geographic)' },
  { prefix: '7', region: 'UK Mobile Numbering Plan', carrier: 'UK Mobile Allocation (MNP-portable across EE, O2, Vodafone, Three)' },
];

const IN_PREFIX_HINTS: Array<{ prefix: string; region: string }> = [
  { prefix: '11', region: 'New Delhi / NCR, India' },
  { prefix: '22', region: 'Mumbai, Maharashtra, India' },
  { prefix: '33', region: 'Kolkata, West Bengal, India' },
  { prefix: '44', region: 'Chennai, Tamil Nadu, India' },
  { prefix: '80', region: 'Bengaluru, Karnataka, India' },
  { prefix: '40', region: 'Hyderabad, Telangana, India' },
  { prefix: '20', region: 'Pune, Maharashtra, India' },
];

export function resolveCountryName(code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    return REGION_DISPLAY?.of(code) || code;
  } catch {
    return code;
  }
}

export function analyzePhoneNumber(
  rawInput: string,
  defaultCountry?: CountryCode
): PhoneIntelligenceResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      input: rawInput,
      valid: false,
      possible: false,
      e164: null,
      internationalFormat: null,
      nationalFormat: null,
      rfc3966: null,
      countryCode: null,
      countryName: null,
      callingCode: null,
      nationalNumber: null,
      lineType: 'UNKNOWN',
      lineTypeLabel: LINE_TYPE_LABELS.UNKNOWN,
      regionHint: 'Not parsed',
      timezones: [],
      carrierHint: 'Not available',
      carrierPortabilityNote: '',
      locationPrecision: 'country-and-prefix-region-only',
      locationDisclaimer:
        'Phone metadata provides country and area-code prefix region only—never live GPS coordinates or street-level location.',
      possibleCountries: [],
      error: 'Enter a phone number (e.g., +1 415 555 2671, +44 20 7946 0958, or select a default country).',
    };
  }

  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!parsed) {
    return {
      input: rawInput,
      valid: false,
      possible: false,
      e164: null,
      internationalFormat: null,
      nationalFormat: null,
      rfc3966: null,
      countryCode: null,
      countryName: null,
      callingCode: null,
      nationalNumber: null,
      lineType: 'UNKNOWN',
      lineTypeLabel: LINE_TYPE_LABELS.UNKNOWN,
      regionHint: 'Unrecognized format',
      timezones: [],
      carrierHint: 'Unavailable for unparsed number',
      carrierPortabilityNote: '',
      locationPrecision: 'country-and-prefix-region-only',
      locationDisclaimer:
        'Include an international "+" prefix (e.g., +1, +44, +91) or choose a default country region.',
      possibleCountries: [],
      error: 'Could not parse phone number. Include a "+" country calling code or choose a default country.',
    };
  }

  const countryCode = parsed.country || null;
  const countryName = resolveCountryName(countryCode);
  const national = String(parsed.nationalNumber || '');
  const lineType = parsed.getType() || 'UNKNOWN';
  const lineTypeLabel = LINE_TYPE_LABELS[lineType] || lineType;
  const valid = parsed.isValid();
  const possible = parsed.isPossible();
  const possibleCountries = parsed.getPossibleCountries();

  let regionHint = countryName ? `${countryName} (Country-level numbering plan)` : 'International numbering space';
  let timezones: string[] = countryCode ? COUNTRY_DEFAULT_TIMEZONES[countryCode] || [] : [];
  let carrierHint = 'Not determined locally';

  if (parsed.countryCallingCode === '1' && national.length >= 3) {
    const npa = national.slice(0, 3);
    const nanpa = NANPA_AREA_REGIONS[npa];
    if (nanpa) {
      regionHint = nanpa.region;
      timezones = [nanpa.tz];
    } else if (countryName) {
      regionHint = `${countryName} — Area code ${npa} (NANPA)`;
    }
    if (lineType === 'TOLL_FREE') {
      carrierHint = 'NANPA Toll-Free Service Block (RespOrg-assigned)';
    } else {
      carrierHint = 'Original block assignment not verified offline (US/CA enforce Mobile & Local Number Portability)';
    }
  } else if (countryCode === 'GB') {
    const hit = UK_PREFIX_HINTS.find((h) => national.startsWith(h.prefix));
    if (hit) {
      regionHint = hit.region;
      if (hit.carrier) carrierHint = hit.carrier;
    }
  } else if (countryCode === 'IN') {
    if (lineType === 'MOBILE') {
      regionHint = 'India National Mobile Numbering Plan (telecom circle varies by original allocation)';
      carrierHint = 'Original telecom-circle prefix allocation (MNP-portable nationwide across Jio, Airtel, Vi, BSNL)';
    } else {
      const hit = IN_PREFIX_HINTS.find((h) => national.startsWith(h.prefix));
      if (hit) regionHint = hit.region;
    }
  }

  if (carrierHint === 'Not determined locally') {
    if (lineType === 'VOIP') {
      carrierHint = 'Allocated to VoIP / cloud telephony numbering range';
    } else if (lineType === 'TOLL_FREE') {
      carrierHint = 'Toll-free non-geographic service range';
    } else if (lineType === 'PREMIUM_RATE') {
      carrierHint = 'Premium-rate service block';
    } else {
      carrierHint =
        'Prefix metadata only; live active carrier after number porting requires an authoritative telecom/HLR registry (not queried)';
    }
  }

  return {
    input: rawInput,
    valid,
    possible,
    e164: parsed.number || null,
    internationalFormat: parsed.formatInternational(),
    nationalFormat: parsed.formatNational(),
    rfc3966: parsed.getURI(),
    countryCode,
    countryName,
    callingCode: `+${parsed.countryCallingCode}`,
    nationalNumber: national,
    lineType,
    lineTypeLabel,
    regionHint,
    timezones,
    carrierHint,
    carrierPortabilityNote:
      'Numbering plans identify the country and original prefix/area-code allocation. Due to Mobile Number Portability (MNP), active serving carriers can differ from initial prefix blocks.',
    locationPrecision: 'country-and-prefix-region-only',
    locationDisclaimer:
      'Zero real-time tracking: phone number metadata cannot reveal live device location, street address, or subscriber identity.',
    possibleCountries,
  };
}

export function analyzePhoneBatch(
  rawLines: string,
  defaultCountry?: CountryCode
): PhoneIntelligenceResult[] {
  const lines = rawLines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 25);
  return lines.map((line) => analyzePhoneNumber(line, defaultCountry));
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildPhoneIntelCsv(results: PhoneIntelligenceResult[]): string {
  const headers = [
    'Input',
    'Valid',
    'Possible',
    'E164',
    'International',
    'CountryCode',
    'Country',
    'CallingCode',
    'LineType',
    'PrefixRegionHint',
    'Timezones',
    'CarrierNote',
  ];
  const rows = results.map((r) => [
    r.input,
    String(r.valid),
    String(r.possible),
    r.e164 || '',
    r.internationalFormat || '',
    r.countryCode || '',
    r.countryName || '',
    r.callingCode || '',
    r.lineType,
    r.regionHint,
    r.timezones.join('; '),
    r.carrierHint,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}
