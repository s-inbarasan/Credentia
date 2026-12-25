export type TechCategory =
  | 'Web Server & Proxy'
  | 'CDN & Hosting'
  | 'Frontend Framework'
  | 'CMS & E-Commerce'
  | 'Backend Runtime'
  | 'Security & Telemetry';

export interface DetectedTechnology {
  id: string;
  name: string;
  category: TechCategory;
  confidence: 'high' | 'medium';
  version: string | null;
  signals: string[];
}

export interface StackDisclosureFinding {
  id: string;
  severity: 'high' | 'medium' | 'low' | 'info';
  headerOrTag: string;
  value: string;
  issue: string;
  remediation: string;
}

export interface TechFingerprintReport {
  technologies: DetectedTechnology[];
  disclosures: StackDisclosureFinding[];
  headersAnalyzed: number;
  htmlBytes: number;
  riskScore: number;
  summary: string;
  hardeningSnippets: {
    nginx: string;
    express: string;
    caddy: string;
    apache: string;
  };
}

interface SignatureRule {
  id: string;
  name: string;
  category: TechCategory;
  headerPatterns?: Array<{ header: string; regex: RegExp; versionGroup?: number; label: string }>;
  htmlPatterns?: Array<{ regex: RegExp; versionGroup?: number; label: string }>;
}

const SIGNATURE_RULES: SignatureRule[] = [
  // Web Servers & Proxies
  {
    id: 'nginx',
    name: 'Nginx',
    category: 'Web Server & Proxy',
    headerPatterns: [{ header: 'server', regex: /\bnginx(?:\/([\d.]+))?/i, versionGroup: 1, label: 'Server header' }],
  },
  {
    id: 'apache',
    name: 'Apache HTTP Server',
    category: 'Web Server & Proxy',
    headerPatterns: [{ header: 'server', regex: /\bApache(?:\/([\d.]+))?/i, versionGroup: 1, label: 'Server header' }],
  },
  {
    id: 'caddy',
    name: 'Caddy',
    category: 'Web Server & Proxy',
    headerPatterns: [
      { header: 'server', regex: /\bCaddy\b/i, label: 'Server header' },
      { header: 'via', regex: /\bCaddy\b/i, label: 'Via header' },
    ],
  },
  {
    id: 'iis',
    name: 'Microsoft IIS',
    category: 'Web Server & Proxy',
    headerPatterns: [{ header: 'server', regex: /\bMicrosoft-IIS(?:\/([\d.]+))?/i, versionGroup: 1, label: 'Server header' }],
  },
  {
    id: 'litespeed',
    name: 'LiteSpeed',
    category: 'Web Server & Proxy',
    headerPatterns: [{ header: 'server', regex: /\bLiteSpeed\b/i, label: 'Server header' }],
  },
  {
    id: 'envoy',
    name: 'Envoy Proxy',
    category: 'Web Server & Proxy',
    headerPatterns: [
      { header: 'server', regex: /\benvoy\b/i, label: 'Server header' },
      { header: 'x-envoy-upstream-service-time', regex: /.+/, label: 'x-envoy-upstream-service-time' },
    ],
  },

  // CDNs & Hosting
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    category: 'CDN & Hosting',
    headerPatterns: [
      { header: 'cf-ray', regex: /.+/, label: 'cf-ray header' },
      { header: 'server', regex: /\bcloudflare\b/i, label: 'Server: cloudflare' },
    ],
  },
  {
    id: 'vercel',
    name: 'Vercel',
    category: 'CDN & Hosting',
    headerPatterns: [
      { header: 'x-vercel-id', regex: /.+/, label: 'x-vercel-id header' },
      { header: 'server', regex: /\bVercel\b/i, label: 'Server: Vercel' },
    ],
  },
  {
    id: 'cloudfront',
    name: 'AWS CloudFront',
    category: 'CDN & Hosting',
    headerPatterns: [
      { header: 'x-amz-cf-id', regex: /.+/, label: 'x-amz-cf-id header' },
      { header: 'via', regex: /CloudFront/i, label: 'Via CloudFront' },
    ],
  },
  {
    id: 'fastly',
    name: 'Fastly',
    category: 'CDN & Hosting',
    headerPatterns: [
      { header: 'x-served-by', regex: /cache-/i, label: 'x-served-by Fastly POP' },
      { header: 'fastly-restarts', regex: /.+/, label: 'fastly-restarts header' },
    ],
  },
  {
    id: 'netlify',
    name: 'Netlify',
    category: 'CDN & Hosting',
    headerPatterns: [
      { header: 'x-nf-request-id', regex: /.+/, label: 'x-nf-request-id header' },
      { header: 'server', regex: /\bNetlify\b/i, label: 'Server: Netlify' },
    ],
  },
  {
    id: 'github-pages',
    name: 'GitHub Pages',
    category: 'CDN & Hosting',
    headerPatterns: [
      { header: 'server', regex: /\bGitHub\.com\b/i, label: 'Server: GitHub.com' },
      { header: 'x-github-request-id', regex: /.+/, label: 'x-github-request-id header' },
    ],
  },

  // Frontend Frameworks
  {
    id: 'nextjs',
    name: 'Next.js',
    category: 'Frontend Framework',
    headerPatterns: [
      { header: 'x-powered-by', regex: /\bNext\.js(?:\s*([\d.]+))?/i, versionGroup: 1, label: 'x-powered-by' },
      { header: 'x-nextjs-cache', regex: /.+/, label: 'x-nextjs-cache header' },
    ],
    htmlPatterns: [
      { regex: /<script[^>]+id=["']__NEXT_DATA__["']/i, label: '__NEXT_DATA__ payload' },
      { regex: /\/_next\/static\//i, label: '/_next/static/ assets' },
    ],
  },
  {
    id: 'nuxt',
    name: 'Nuxt',
    category: 'Frontend Framework',
    htmlPatterns: [
      { regex: /window\.__NUXT__|id=["']__nuxt["']/i, label: '__NUXT__ hydration marker' },
      { regex: /\/_nuxt\//i, label: '/_nuxt/ asset bundle' },
    ],
  },
  {
    id: 'react',
    name: 'React',
    category: 'Frontend Framework',
    htmlPatterns: [
      { regex: /data-reactroot|data-reactid/i, label: 'React root attribute' },
      { regex: /react(?:-dom)?(?:\.production\.min)?\.js/i, label: 'React script asset' },
    ],
  },
  {
    id: 'angular',
    name: 'Angular',
    category: 'Frontend Framework',
    htmlPatterns: [
      { regex: /\bng-version=["']([\d.]+)["']/i, versionGroup: 1, label: 'ng-version attribute' },
      { regex: /<_?app-root[\s>]/i, label: '<app-root> component mount' },
    ],
  },
  {
    id: 'vue',
    name: 'Vue.js',
    category: 'Frontend Framework',
    htmlPatterns: [
      { regex: /\bdata-v-[0-9a-f]{6,}/i, label: 'Scoped data-v CSS hash' },
      { regex: /vue(?:\.runtime)?(?:\.global)?(?:\.prod)?\.js/i, label: 'Vue script asset' },
    ],
  },
  {
    id: 'svelte',
    name: 'Svelte / SvelteKit',
    category: 'Frontend Framework',
    htmlPatterns: [
      { regex: /\/_app\/immutable\//i, label: 'SvelteKit immutable chunk' },
      { regex: /\bsvelte-[a-z0-9]{5,}/i, label: 'Svelte scoped class' },
    ],
  },
  {
    id: 'astro',
    name: 'Astro',
    category: 'Frontend Framework',
    htmlPatterns: [
      { regex: /<meta[^>]+name=["']generator["'][^>]+content=["']Astro(?:\s*v?([\d.]+))?["']/i, versionGroup: 1, label: 'Meta generator: Astro' },
      { regex: /<astro-island\b/i, label: '<astro-island> hydration tag' },
    ],
  },
  {
    id: 'vite',
    name: 'Vite',
    category: 'Frontend Framework',
    htmlPatterns: [
      { regex: /\/@vite\/client|assets\/index-[A-Za-z0-9_-]{6,}\.js/i, label: 'Vite module bundle pattern' },
    ],
  },

  // CMS & E-Commerce
  {
    id: 'wordpress',
    name: 'WordPress',
    category: 'CMS & E-Commerce',
    headerPatterns: [
      { header: 'x-powered-by', regex: /\bW3 Total Cache\b/i, label: 'WordPress cache header' },
      { header: 'link', regex: /rel=["']https:\/\/api\.w\.org\/["']/i, label: 'WP REST API Link header' },
    ],
    htmlPatterns: [
      { regex: /<meta[^>]+name=["']generator["'][^>]+content=["']WordPress(?:\s*([\d.]+))?["']/i, versionGroup: 1, label: 'Meta generator: WordPress' },
      { regex: /\/wp-(?:content|includes)\//i, label: '/wp-content/ or /wp-includes/ path' },
    ],
  },
  {
    id: 'shopify',
    name: 'Shopify',
    category: 'CMS & E-Commerce',
    headerPatterns: [
      { header: 'x-shopid', regex: /.+/, label: 'x-shopid header' },
      { header: 'x-sorting-hat-shopid', regex: /.+/, label: 'Shopify edge header' },
    ],
    htmlPatterns: [
      { regex: /cdn\.shopify\.com|Shopify\.theme/i, label: 'Shopify CDN / theme object' },
    ],
  },
  {
    id: 'drupal',
    name: 'Drupal',
    category: 'CMS & E-Commerce',
    headerPatterns: [
      { header: 'x-generator', regex: /\bDrupal(?:\s*([\d.]+))?/i, versionGroup: 1, label: 'x-generator header' },
      { header: 'x-drupal-cache', regex: /.+/, label: 'x-drupal-cache header' },
    ],
    htmlPatterns: [
      { regex: /<meta[^>]+name=["']generator["'][^>]+content=["']Drupal(?:\s*([\d.]+))?["']/i, versionGroup: 1, label: 'Meta generator: Drupal' },
    ],
  },
  {
    id: 'ghost',
    name: 'Ghost CMS',
    category: 'CMS & E-Commerce',
    headerPatterns: [{ header: 'x-powered-by', regex: /\bGhost\b/i, label: 'x-powered-by: Ghost' }],
    htmlPatterns: [
      { regex: /<meta[^>]+name=["']generator["'][^>]+content=["']Ghost(?:\s*([\d.]+))?["']/i, versionGroup: 1, label: 'Meta generator: Ghost' },
    ],
  },
  {
    id: 'webflow',
    name: 'Webflow',
    category: 'CMS & E-Commerce',
    htmlPatterns: [
      { regex: /<meta[^>]+name=["']generator["'][^>]+content=["']Webflow["']/i, label: 'Meta generator: Webflow' },
      { regex: /website-files\.com/i, label: 'Webflow asset CDN' },
    ],
  },

  // Backend Runtimes
  {
    id: 'express',
    name: 'Express (Node.js)',
    category: 'Backend Runtime',
    headerPatterns: [{ header: 'x-powered-by', regex: /\bExpress\b/i, label: 'x-powered-by: Express' }],
  },
  {
    id: 'php',
    name: 'PHP',
    category: 'Backend Runtime',
    headerPatterns: [
      { header: 'x-powered-by', regex: /\bPHP(?:\/([\d.]+))?/i, versionGroup: 1, label: 'x-powered-by: PHP' },
      { header: 'set-cookie', regex: /\bPHPSESSID=/i, label: 'PHPSESSID cookie' },
    ],
  },
  {
    id: 'aspnet',
    name: 'ASP.NET',
    category: 'Backend Runtime',
    headerPatterns: [
      { header: 'x-powered-by', regex: /\bASP\.NET\b/i, label: 'x-powered-by: ASP.NET' },
      { header: 'x-aspnet-version', regex: /^([\d.]+)/i, versionGroup: 1, label: 'x-aspnet-version header' },
      { header: 'set-cookie', regex: /\bASP\.NET_SessionId=/i, label: 'ASP.NET_SessionId cookie' },
    ],
  },
  {
    id: 'rails',
    name: 'Ruby on Rails',
    category: 'Backend Runtime',
    headerPatterns: [
      { header: 'x-runtime', regex: /^\d+\.\d+$/, label: 'x-runtime timing header' },
      { header: 'x-powered-by', regex: /\bPhusion Passenger/i, label: 'Phusion Passenger header' },
    ],
    htmlPatterns: [
      { regex: /<meta[^>]+name=["']csrf-param["'][^>]+content=["']authenticity_token["']/i, label: 'Rails CSRF meta tag' },
    ],
  },
  {
    id: 'django',
    name: 'Django',
    category: 'Backend Runtime',
    headerPatterns: [
      { header: 'set-cookie', regex: /\bcsrftoken=/i, label: 'Django csrftoken cookie' },
    ],
    htmlPatterns: [
      { regex: /name=["']csrfmiddlewaretoken["']/i, label: 'Django csrfmiddlewaretoken' },
    ],
  },

  // Security & Telemetry
  {
    id: 'turnstile',
    name: 'Cloudflare Turnstile',
    category: 'Security & Telemetry',
    htmlPatterns: [
      { regex: /challenges\.cloudflare\.com\/turnstile/i, label: 'Turnstile challenge script' },
      { regex: /\bcf-turnstile\b/i, label: 'cf-turnstile widget class' },
    ],
  },
  {
    id: 'recaptcha',
    name: 'Google reCAPTCHA',
    category: 'Security & Telemetry',
    htmlPatterns: [
      { regex: /google\.com\/recaptcha\/api\.js|g-recaptcha/i, label: 'reCAPTCHA script / class' },
    ],
  },
  {
    id: 'hcaptcha',
    name: 'hCaptcha',
    category: 'Security & Telemetry',
    htmlPatterns: [
      { regex: /js\.hcaptcha\.com\/1\/api\.js|h-captcha/i, label: 'hCaptcha script / class' },
    ],
  },
  {
    id: 'gtm',
    name: 'Google Tag Manager / Analytics',
    category: 'Security & Telemetry',
    htmlPatterns: [
      { regex: /googletagmanager\.com\/gtm\.js|googletagmanager\.com\/gtag\/js/i, label: 'GTM / gtag script' },
    ],
  },
  {
    id: 'sentry',
    name: 'Sentry Telemetry',
    category: 'Security & Telemetry',
    htmlPatterns: [
      { regex: /browser\.sentry-cdn\.com|Sentry\.init\(/i, label: 'Sentry browser SDK' },
    ],
  },
];

export function parseRawHeaderBlock(rawHeaders: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of rawHeaders.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('HTTP/')) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    const key = trimmed.slice(0, colon).trim().toLowerCase();
    const val = trimmed.slice(colon + 1).trim();
    if (out[key]) {
      out[key] = `${out[key]}, ${val}`;
    } else {
      out[key] = val;
    }
  }
  return out;
}

export function analyzeTechStack(input: {
  headers?: Record<string, string>;
  rawHeaders?: string;
  html?: string;
}): TechFingerprintReport {
  const normalizedHeaders: Record<string, string> = {};
  if (input.rawHeaders) {
    Object.assign(normalizedHeaders, parseRawHeaderBlock(input.rawHeaders));
  }
  if (input.headers) {
    for (const [k, v] of Object.entries(input.headers)) {
      normalizedHeaders[k.toLowerCase()] = String(v);
    }
  }

  const html = input.html || '';
  const technologies: DetectedTechnology[] = [];

  for (const rule of SIGNATURE_RULES) {
    const signals: string[] = [];
    let detectedVersion: string | null = null;

    if (rule.headerPatterns) {
      for (const hp of rule.headerPatterns) {
        const val = normalizedHeaders[hp.header];
        if (!val) continue;
        const m = val.match(hp.regex);
        if (m) {
          signals.push(hp.label);
          if (hp.versionGroup && m[hp.versionGroup] && !detectedVersion) {
            detectedVersion = m[hp.versionGroup];
          }
        }
      }
    }

    if (rule.htmlPatterns && html) {
      for (const mp of rule.htmlPatterns) {
        const m = html.match(mp.regex);
        if (m) {
          signals.push(mp.label);
          if (mp.versionGroup && m[mp.versionGroup] && !detectedVersion) {
            detectedVersion = m[mp.versionGroup];
          }
        }
      }
    }

    if (signals.length > 0) {
      technologies.push({
        id: rule.id,
        name: rule.name,
        category: rule.category,
        confidence: signals.length > 1 || Boolean(detectedVersion) ? 'high' : 'medium',
        version: detectedVersion,
        signals,
      });
    }
  }

  // Information disclosure audit
  const disclosures: StackDisclosureFinding[] = [];
  let penalty = 0;

  const xPoweredBy = normalizedHeaders['x-powered-by'];
  if (xPoweredBy) {
    const hasVersion = /\d/.test(xPoweredBy);
    penalty += hasVersion ? 25 : 15;
    disclosures.push({
      id: 'x-powered-by',
      severity: hasVersion ? 'high' : 'medium',
      headerOrTag: 'X-Powered-By',
      value: xPoweredBy,
      issue: hasVersion
        ? 'Exposes exact backend framework and version number to external scanners.'
        : 'Advertises backend runtime/framework unnecessarily.',
      remediation: 'Disable X-Powered-By (e.g., app.disable("x-powered-by") in Express or expose_php = Off).',
    });
  }

  const xAspNet = normalizedHeaders['x-aspnet-version'] || normalizedHeaders['x-aspnetmvc-version'];
  if (xAspNet) {
    penalty += 25;
    disclosures.push({
      id: 'x-aspnet-version',
      severity: 'high',
      headerOrTag: normalizedHeaders['x-aspnet-version'] ? 'X-AspNet-Version' : 'X-AspNetMvc-Version',
      value: xAspNet,
      issue: 'Leaks exact ASP.NET framework version in every HTTP response.',
      remediation: 'Set <httpRuntime enableVersionHeader="false" /> in Web.config.',
    });
  }

  const server = normalizedHeaders['server'];
  if (server && /\d+\.\d+/.test(server)) {
    penalty += 18;
    disclosures.push({
      id: 'server-version',
      severity: 'medium',
      headerOrTag: 'Server',
      value: server,
      issue: 'Server banner reveals exact daemon version and/or operating system distribution.',
      remediation: 'Enable server_tokens off (Nginx) or ServerTokens Prod + ServerSignature Off (Apache).',
    });
  }

  const xGenerator = normalizedHeaders['x-generator'];
  if (xGenerator) {
    penalty += 12;
    disclosures.push({
      id: 'x-generator',
      severity: 'low',
      headerOrTag: 'X-Generator',
      value: xGenerator,
      issue: 'Header advertises CMS or static generator tooling.',
      remediation: 'Strip X-Generator at the edge proxy or application middleware.',
    });
  }

  const metaGenMatch = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i);
  if (metaGenMatch?.[1]) {
    const hasVer = /\d/.test(metaGenMatch[1]);
    penalty += hasVer ? 14 : 6;
    disclosures.push({
      id: 'meta-generator',
      severity: hasVer ? 'medium' : 'info',
      headerOrTag: '<meta name="generator">',
      value: metaGenMatch[1],
      issue: hasVer
        ? 'HTML meta generator leaks CMS/framework version to crawlers.'
        : 'HTML meta generator advertises site builder tooling.',
      remediation: 'Remove the generator meta tag during production template rendering.',
    });
  }

  const riskScore = Math.max(0, Math.min(100, 100 - penalty));
  const headersAnalyzed = Object.keys(normalizedHeaders).length;
  const htmlBytes = new TextEncoder().encode(html).length;

  const summary =
    technologies.length === 0
      ? 'No matching framework, server, or CDN signatures detected in the supplied headers or HTML.'
      : `Identified ${technologies.length} technology signature(s) across ${new Set(technologies.map((t) => t.category)).size} stack layer(s) with ${disclosures.length} banner disclosure note(s).`;

  return {
    technologies,
    disclosures,
    headersAnalyzed,
    htmlBytes,
    riskScore,
    summary,
    hardeningSnippets: {
      nginx: `server_tokens off;\nproxy_hide_header X-Powered-By;\nproxy_hide_header X-Generator;\nproxy_hide_header X-AspNet-Version;`,
      express: `const app = express();\napp.disable('x-powered-by');`,
      caddy: `header {\n    -Server\n    -X-Powered-By\n    -X-Generator\n}`,
      apache: `ServerTokens Prod\nServerSignature Off\nHeader unset X-Powered-By\nHeader unset X-Generator`,
    },
  };
}

export interface DnsOwnershipEvaluation {
  verified: boolean;
  recordHost: string;
  matchedRecords: string[];
  detail: string;
}

/**
 * Evaluates Cloudflare DoH TXT answers for a Credentia domain ownership challenge.
 */
export function evaluateDnsTxtOwnership(
  domain: string,
  expectedToken: string,
  txtAnswers: Array<{ data?: string; type?: number }>
): DnsOwnershipEvaluation {
  const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].replace(/\.+$/, '');
  const cleanToken = expectedToken.trim();
  const recordHost = `_credentia-verify.${cleanDomain}`;

  const matchedRecords = txtAnswers
    .map((ans) => String(ans.data || '').replace(/^"|"$/g, '').trim())
    .filter((val) => val.length > 0 && (val === cleanToken || val === `credentia-verify=${cleanToken}`));

  return {
    verified: Boolean(cleanToken && matchedRecords.length > 0),
    recordHost,
    matchedRecords,
    detail: matchedRecords.length > 0
      ? `Verified TXT ownership record at ${recordHost}.`
      : `No matching TXT record containing "${cleanToken}" found at ${recordHost}.`,
  };
}
