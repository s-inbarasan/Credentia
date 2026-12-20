import zxcvbn from 'zxcvbn';
import type { PasswordAnalysis, PhishingAnalysis } from '../types.ts';

export const analyzePassword = (password: string): PasswordAnalysis => {
  if (!password) {
    return {
      strength: 'Very Weak',
      score: 0,
      entropyBits: 0,
      crackTime: 'Instant',
      crackTimeDisplay: 'Instant (0 seconds)',
      crackTimes: {
        onlineThrottled: 'Instant',
        offlineSlow: 'Instant',
        offlineFast: 'Instant',
      },
      hasLower: false,
      hasUpper: false,
      hasDigits: false,
      hasSymbols: false,
      length: 0,
      feedback: {
        suggestions: ['Enter a password or generate one below to inspect entropy and pattern resilience.'],
      },
    };
  }

  const result = zxcvbn(password);

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigits = /[0-9]/.test(password);
  const hasSymbols = /[^A-Za-z0-9]/.test(password);

  let poolSize = 0;
  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasDigits) poolSize += 10;
  if (hasSymbols) poolSize += 33;

  const entropyBits = poolSize > 0 ? Math.round(password.length * Math.log2(poolSize)) : 0;

  const scoreMap: Record<number, PasswordAnalysis['strength']> = {
    0: 'Very Weak',
    1: 'Weak',
    2: 'Medium',
    3: 'Strong',
    4: 'Very Strong',
  };

  const crackTimes = {
    onlineThrottled: String(result.crack_times_display.online_throttling_100_per_hour || 'instant'),
    offlineSlow: String(result.crack_times_display.offline_slow_hashing_1e4_per_second || 'instant'),
    offlineFast: String(result.crack_times_display.offline_fast_hashing_1e10_per_second || 'instant'),
  };

  const suggestions: string[] = [...(result.feedback.suggestions || [])];
  if (password.length < 14) {
    suggestions.push('Use at least 14 characters — length dominates brute-force search cost.');
  }
  if (!hasSymbols) {
    suggestions.push('Add symbols or switch to a 5+ word random passphrase.');
  }
  if (!hasDigits) {
    suggestions.push('Include non-sequential numbers to break common word mutations.');
  }
  if (!hasUpper) {
    suggestions.push('Mix uppercase and lowercase characters across non-initial positions.');
  }

  return {
    strength: scoreMap[result.score] || 'Medium',
    score: result.score * 25,
    entropyBits,
    crackTime: crackTimes.offlineSlow,
    crackTimeDisplay: crackTimes.offlineSlow,
    crackTimes,
    hasLower,
    hasUpper,
    hasDigits,
    hasSymbols,
    length: password.length,
    feedback: {
      warning: result.feedback.warning || undefined,
      suggestions: Array.from(new Set(suggestions)),
    },
  };
};

function calculateShannonEntropy(str: string): number {
  if (!str) return 0;
  const freq: Record<string, number> = {};
  for (const ch of str) {
    freq[ch] = (freq[ch] || 0) + 1;
  }
  let entropy = 0;
  const len = str.length;
  for (const count of Object.values(freq)) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

const SUSPICIOUS_TLDS = new Set([
  'tk', 'ml', 'ga', 'cf', 'gq', 'zip', 'mov', 'top', 'xyz', 'click', 'rest', 'gq', 'work', 'support', 'cam',
]);

const SHARED_TUNNEL_DOMAINS = [
  'trycloudflare.com',
  'ngrok.io',
  'ngrok-free.app',
  'serveo.net',
  'localtunnel.me',
  '000webhostapp.com',
];

const SHARED_HOSTING_DOMAINS = [
  'pages.dev',
  'workers.dev',
  'firebaseapp.com',
  'web.app',
  'vercel.app',
  'netlify.app',
  'glitch.me',
  'herokuapp.com',
];

const URL_SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'rb.gy', 'is.gd', 'cutt.ly', 's.id', 'ow.ly', 'shorturl.at', 'rebrand.ly',
]);

const BRAND_KEYWORDS = [
  'paypal', 'microsoft', 'google', 'apple', 'amazon', 'netflix', 'bank', 'chase',
  'wellsfargo', 'coinbase', 'binance', 'meta', 'instagram', 'outlook', 'office365',
  'dropbox', 'docusign', 'steam', 'discord', 'ledger', 'metamask',
];

const SENSITIVE_PATH_WORDS = [
  'login', 'signin', 'sign-in', 'auth', 'verify', 'verification', 'password',
  'reset', 'wallet', 'seedphrase', '2fa', 'mfa', 'session', 'billing', 'kyc',
];

const URGENCY_KEYWORDS = [
  'urgent', 'immediate action', 'account suspended', 'access terminated', 'account locked',
  'security alert', 'unauthorized withdrawal', 'unusual activity', 'final notice',
  'confirm your identity', 'failure to verify', 'within 24 hours', 'law enforcement',
  'tax penalty', 'wire transfer', 'verify your account',
];

export const analyzePhishing = (input: string): PhishingAnalysis => {
  const text = input.trim();
  const reasons: string[] = [];
  const evidence: PhishingAnalysis['evidence'] = [];
  const extractedUrls: PhishingAnalysis['extractedUrls'] = [];

  const tips: string[] = [
    'Verify the registered apex domain (the last two labels before the first slash), not the subdomain prefix.',
    'Navigate directly to official sites using saved bookmarks rather than links in unsolicited messages.',
    'Be skeptical of deadlines ("within 24 hours") or threats of suspension designed to rush judgment.',
    'Check message headers or contact the sender on an independently verified phone number or channel.',
  ];

  if (!text) {
    return {
      riskLevel: 'Safe',
      score: 0,
      suspicious: false,
      reasons: [],
      evidence: [],
      tips,
      extractedUrls: [],
    };
  }

  let totalScore = 0;

  // Match HTTP(S) URLs, bracketed IPv6 URLs, or bare domains
  const urlRegex = /(https?:\/\/[^\s<>"{}|\\^`]+|\b[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+\b(?:\/[^\s<>"{}|\\^`]*)?)/gi;
  const rawMatches = Array.from(new Set(text.match(urlRegex) || [])).slice(0, 8);

  const candidates =
    rawMatches.length > 0
      ? rawMatches
      : text.includes('.') && !text.includes(' ')
      ? [text]
      : [];

  for (const rawCandidate of candidates) {
    const cleaned = rawCandidate.replace(/[.,;!?)]+$/, '');
    // Skip obvious file extensions like "report.pdf" or version numbers like "v2.0"
    if (/^\d+\.\d+(\.\d+)*$/.test(cleaned)) continue;

    try {
      const fullUrl = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
      const url = new URL(fullUrl);
      const hostname = url.hostname.toLowerCase();
      const pathname = url.pathname.toLowerCase();
      const isIpv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
      const isIpv6 = hostname.startsWith('[') && hostname.endsWith(']');
      const isIp = isIpv4 || isIpv6;
      const hasPunycode = hostname.includes('xn--') || /[^\u0000-\u007F]/.test(hostname);

      extractedUrls.push({
        raw: fullUrl,
        hostname,
        protocol: url.protocol,
        pathname,
        hasPunycode,
        isIpAddress: isIp,
        isIpv6,
      });

      if (isIp) {
        totalScore += 65;
        reasons.push(`Uses raw IP address (${hostname}) instead of a registered domain.`);
        evidence.push({
          category: 'IP Literal Host',
          description: `Destination "${hostname}" uses a direct IP address rather than a verified domain name.`,
          severity: 'danger',
        });
      }

      if (hasPunycode) {
        totalScore += 60;
        reasons.push(`Encoded Unicode / Punycode detected in "${hostname}".`);
        evidence.push({
          category: 'IDN / Punycode',
          description: `Domain "${hostname}" contains non-ASCII or xn-- punycode characters commonly used in lookalike attacks.`,
          severity: 'danger',
        });
      }

      const matchedTunnel = SHARED_TUNNEL_DOMAINS.find((t) => hostname === t || hostname.endsWith(`.${t}`));
      if (matchedTunnel) {
        totalScore += 50;
        reasons.push(`Routed through ephemeral tunnel domain (${matchedTunnel}).`);
        evidence.push({
          category: 'Tunnel Infrastructure',
          description: `"${hostname}" uses ${matchedTunnel}, which is frequently abused for short-lived phishing kits.`,
          severity: 'danger',
        });
      } else {
        const matchedHost = SHARED_HOSTING_DOMAINS.find((h) => hostname === h || hostname.endsWith(`.${h}`));
        if (matchedHost) {
          totalScore += 12;
          reasons.push(`Hosted on multi-tenant static/cloud platform (${matchedHost}).`);
          evidence.push({
            category: 'Shared Hosting',
            description: `"${hostname}" resides on shared hosting (${matchedHost}). Verify ownership carefully if unexpected.`,
            severity: 'info',
          });
        }
      }

      if (URL_SHORTENERS.has(hostname)) {
        totalScore += 25;
        reasons.push(`URL shortener (${hostname}) masks the final destination.`);
        evidence.push({
          category: 'Shortened Link',
          description: `"${hostname}" obscures the true target host until resolved.`,
          severity: 'warning',
        });
      }

      // Subdomain impersonation check
      const parts = hostname.split('.');
      if (parts.length > 2 && !isIp) {
        const apex = parts.slice(-2).join('.');
        const subdomains = parts.slice(0, -2).join('.');
        const impersonated = BRAND_KEYWORDS.find((b) => subdomains.includes(b));
        if (impersonated && !apex.includes(impersonated)) {
          totalScore += 55;
          reasons.push(`Brand keyword "${impersonated}" placed inside subdomain of "${apex}".`);
          evidence.push({
            category: 'Brand Subdomain Spoofing',
            description: `Subdomain references "${impersonated}" while the actual apex domain is "${apex}".`,
            severity: 'danger',
          });
        }
      }

      // Suspicious TLD check
      const tld = !isIp && parts.length >= 2 ? parts[parts.length - 1] : '';
      if (tld && SUSPICIOUS_TLDS.has(tld)) {
        totalScore += 18;
        reasons.push(`Uses high-abuse TLD ".${tld}".`);
        evidence.push({
          category: 'TLD Reputation',
          description: `Top-level domain ".${tld}" has a disproportionately high rate of disposable phishing registrations.`,
          severity: 'warning',
        });
      }

      // Embedded userinfo (@ symbol)
      if (cleaned.includes('@') || url.username || url.password) {
        totalScore += 55;
        reasons.push('Contains "@" credential-bypass syntax before the destination host.');
        evidence.push({
          category: 'Userinfo Obfuscation',
          description: 'Browsers ignore text preceding "@" when routing, letting attackers disguise the real host.',
          severity: 'danger',
        });
      }

      // Double percent-encoding check
      if (/%25[0-9a-f]{2}/i.test(cleaned)) {
        totalScore += 25;
        reasons.push('Double percent-encoding detected in URL.');
        evidence.push({
          category: 'Encoding Obfuscation',
          description: 'Nested URL encoding (%25XX) is often used to evade naive string filters.',
          severity: 'warning',
        });
      }

      // Plain HTTP check
      if (/^http:\/\//i.test(cleaned)) {
        totalScore += 20;
        reasons.push('Uses unencrypted HTTP transport instead of HTTPS.');
        evidence.push({
          category: 'Unencrypted Transport',
          description: `Link "${cleaned}" uses plain HTTP, allowing interception or tampering in transit.`,
          severity: 'warning',
        });
      }

      // High-entropy random subdomain check
      if (!isIp && parts.length > 2) {
        const subEntropy = calculateShannonEntropy(parts[0]);
        if (parts[0].length >= 16 && subEntropy > 3.6) {
          totalScore += 15;
          reasons.push(`High-entropy subdomain label "${parts[0].slice(0, 20)}..." detected.`);
          evidence.push({
            category: 'Randomized Subdomain',
            description: `Leading label has high Shannon entropy (${subEntropy.toFixed(2)} bits/char), typical of generated phishing links.`,
            severity: 'warning',
          });
        }
      }

      // Sensitive authentication path words
      const foundPaths = SENSITIVE_PATH_WORDS.filter((w) => pathname.includes(w));
      if (foundPaths.length > 0) {
        totalScore += 15;
        reasons.push(`Path references authentication actions: ${foundPaths.join(', ')}.`);
        evidence.push({
          category: 'Sensitive Endpoint',
          description: `Path contains credential-related keywords (${foundPaths.join(', ')}). Confirm you initiated this request.`,
          severity: 'info',
        });
      }
    } catch {
      totalScore += 10;
      evidence.push({
        category: 'Malformed URI',
        description: `Could not strictly parse "${cleaned}" as a standard RFC 3986 URL.`,
        severity: 'info',
      });
    }
  }

  // Message social engineering triggers
  const lowerText = text.toLowerCase();
  const foundUrgency = URGENCY_KEYWORDS.filter((k) => lowerText.includes(k));
  if (foundUrgency.length > 0) {
    totalScore += Math.min(35, foundUrgency.length * 14);
    reasons.push(`Social-engineering urgency cues found: "${foundUrgency.slice(0, 3).join('", "')}".`);
    evidence.push({
      category: 'Social Engineering',
      description: `Detected ${foundUrgency.length} urgency/coercion phrase(s): ${foundUrgency.join(', ')}.`,
      severity: foundUrgency.length >= 2 ? 'danger' : 'warning',
    });
  }

  const finalScore = Math.min(100, totalScore);
  let riskLevel: PhishingAnalysis['riskLevel'] = 'Safe';
  if (finalScore >= 75) riskLevel = 'Critical';
  else if (finalScore >= 50) riskLevel = 'High';
  else if (finalScore >= 25) riskLevel = 'Medium';
  else if (finalScore > 0) riskLevel = 'Low';

  return {
    riskLevel,
    score: finalScore,
    suspicious: finalScore >= 25,
    reasons: Array.from(new Set(reasons)),
    evidence,
    tips,
    extractedUrls,
    extractedUrl: extractedUrls[0],
  };
};
