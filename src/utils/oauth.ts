export interface OauthFinding {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'pass';
  title: string;
  detail: string;
}

export interface OauthAuditResult {
  validUrl: boolean;
  kind: 'authorization' | 'callback' | 'unknown';
  params: Array<{ key: string; value: string }>;
  findings: OauthFinding[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateRandomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function generateCodeVerifier(length = 64): string {
  const clamped = Math.max(43, Math.min(128, Math.floor(length)));
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const maxValid = 256 - (256 % charset.length);
  const out: string[] = [];
  const buf = new Uint8Array(64);
  while (out.length < clamped) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < clamped; i++) {
      if (buf[i] < maxValid) out.push(charset[buf[i] % charset.length]);
    }
  }
  return out.join('');
}

export async function computeS256Challenge(codeVerifier: string): Promise<string> {
  const data = new TextEncoder().encode(codeVerifier);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return bytesToBase64Url(new Uint8Array(hash));
}

export function auditOauthUrl(rawUrl: string): OauthAuditResult {
  const trimmed = rawUrl.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return {
      validUrl: false,
      kind: 'unknown',
      params: [],
      findings: [{ severity: 'high', title: 'Invalid URL syntax', detail: 'Enter a full OAuth authorization or callback URL starting with https://.' }],
    };
  }

  const findings: OauthFinding[] = [];
  const params: Array<{ key: string; value: string }> = [];
  url.searchParams.forEach((value, key) => params.push({ key, value }));

  if (url.hash) {
    const hashParams = new URLSearchParams(url.hash.slice(1));
    hashParams.forEach((value, key) => params.push({ key: `#${key}`, value }));
  }

  const sp = url.searchParams;
  const responseType = (sp.get('response_type') || '').toLowerCase();
  const hasCodeParam = sp.has('code') || sp.has('error') || url.hash.includes('access_token=');
  const kind: OauthAuditResult['kind'] =
    responseType || sp.has('client_id') ? 'authorization' : hasCodeParam ? 'callback' : 'unknown';

  const isLocalhost = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname);
  if (url.protocol === 'http:' && !isLocalhost) {
    findings.push({
      severity: 'critical',
      title: 'Insecure HTTP endpoint',
      detail: 'OAuth 2.0 requires TLS (HTTPS) for all authorization endpoints and non-loopback redirect URIs.',
    });
  } else if (url.protocol === 'https:') {
    findings.push({
      severity: 'pass',
      title: 'Uses HTTPS transport',
      detail: 'Authorization URL uses TLS encryption.',
    });
  }

  if (kind === 'authorization') {
    if (responseType.split(/\s+/).includes('token') || responseType.split(/\s+/).includes('id_token')) {
      findings.push({
        severity: 'high',
        title: `Legacy implicit flow detected (response_type="${responseType}")`,
        detail: 'Tokens returned in URL fragments leak via browser history, referrer headers, and extensions. OAuth 2.1 deprecates implicit flow.',
      });
    }

    if (responseType === 'code') {
      const challenge = sp.get('code_challenge');
      const method = sp.get('code_challenge_method');
      if (!challenge) {
        findings.push({
          severity: 'high',
          title: 'Missing PKCE code_challenge',
          detail: 'Authorization Code requests should always include PKCE (RFC 7636) to prevent code interception attacks.',
        });
      } else if (method !== 'S256') {
        findings.push({
          severity: 'high',
          title: `Weak PKCE method (${method || 'plain default'})`,
          detail: 'Always specify code_challenge_method=S256. Plain mode provides no protection against passive interception.',
        });
      } else {
        findings.push({
          severity: 'pass',
          title: 'PKCE S256 enabled',
          detail: 'Authorization code is bound to a SHA-256 code challenge.',
        });
      }
    }

    const state = sp.get('state');
    if (!state) {
      findings.push({
        severity: 'high',
        title: 'Missing CSRF state parameter',
        detail: 'Without an unpredictable state parameter bound to the user session, attackers can mount login-CSRF attacks.',
      });
    } else if (state.length < 16) {
      findings.push({
        severity: 'medium',
        title: `Short state parameter (${state.length} chars)`,
        detail: 'Use at least 128 bits of CSPRNG entropy (22+ Base64URL characters) for state.',
      });
    }

    const redirectUri = sp.get('redirect_uri');
    if (redirectUri) {
      try {
        const ru = new URL(redirectUri);
        if (ru.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(ru.hostname)) {
          findings.push({
            severity: 'critical',
            title: 'Plain HTTP redirect_uri',
            detail: `Authorization codes sent to "${redirectUri}" cross the network unencrypted.`,
          });
        }
        if (ru.search || ru.hash) {
          findings.push({
            severity: 'medium',
            title: 'redirect_uri contains query or fragment',
            detail: 'Dynamic query/fragment parameters complicate exact-match validation and increase open-redirect risk.',
          });
        }
      } catch {
        findings.push({
          severity: 'high',
          title: 'Malformed redirect_uri',
          detail: `"${redirectUri}" is not a valid absolute URI.`,
        });
      }
    } else {
      findings.push({
        severity: 'low',
        title: 'No redirect_uri parameter present',
        detail: 'Ensure the authorization server strictly binds a single pre-registered redirect URI to this client.',
      });
    }

    const scope = sp.get('scope') || '';
    if (/\bopenid\b/i.test(scope) && !sp.get('nonce')) {
      findings.push({
        severity: 'medium',
        title: 'OpenID Connect request missing nonce',
        detail: 'Include a cryptographically random nonce when requesting openid scopes to mitigate ID token replay attacks.',
      });
    }
    if (/\b(admin|root|sudo|write:all|\*|full_access)\b/i.test(scope)) {
      findings.push({
        severity: 'medium',
        title: 'Broad/privileged scope requested',
        detail: `Scope "${scope}" contains high-privilege permissions. Apply least-privilege scoping.`,
      });
    }
  } else if (kind === 'callback') {
    if (url.hash.includes('access_token=')) {
      findings.push({
        severity: 'high',
        title: 'Access token exposed in URL fragment',
        detail: 'Never expose bearer tokens in browser URLs. Migrate to Authorization Code + PKCE.',
      });
    }
    if (sp.has('code') && !sp.has('state')) {
      findings.push({
        severity: 'high',
        title: 'Callback code returned without state',
        detail: 'Reject callbacks missing or mismatching the session-bound state token.',
      });
    }
  }

  return { validUrl: true, kind, params, findings };
}
