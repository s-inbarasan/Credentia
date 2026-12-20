export interface SecretFinding {
  line: number;
  ruleId: string;
  provider: string;
  severity: 'critical' | 'high' | 'medium';
  preview: string;
  entropy: number;
  remediation: string;
}

interface SecretRule {
  id: string;
  provider: string;
  severity: SecretFinding['severity'];
  regex: RegExp;
  remediation: string;
}

const SECRET_RULES: SecretRule[] = [
  { id: 'aws-access-key', provider: 'AWS Access Key ID', severity: 'critical', regex: /\b(?:AKIA|ASIA|AROA|AIDA)[0-9A-Z]{16}\b/g, remediation: 'Deactivate and rotate the IAM access key immediately; prefer short-lived IAM roles or STS.' },
  { id: 'github-pat', provider: 'GitHub Personal Access Token', severity: 'critical', regex: /\bgh[pousr]_[A-Za-z0-9_]{36,255}\b/g, remediation: 'Revoke token in GitHub Settings → Developer settings and migrate to fine-grained tokens.' },
  { id: 'github-fine-pat', provider: 'GitHub Fine-Grained Token', severity: 'critical', regex: /\bgithub_pat_[A-Za-z0-9_]{40,255}\b/g, remediation: 'Revoke token immediately and inspect recent repository audit events.' },
  { id: 'stripe-live', provider: 'Stripe Secret / Restricted Key', severity: 'critical', regex: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,99}\b/g, remediation: 'Roll the live key in the Stripe Dashboard and review recent API charges/webhooks.' },
  { id: 'stripe-test', provider: 'Stripe Test Key', severity: 'medium', regex: /\b(?:sk|rk)_test_[A-Za-z0-9]{16,99}\b/g, remediation: 'Move test secrets into environment variables rather than committing them.' },
  { id: 'google-api', provider: 'Google API Key', severity: 'high', regex: /\bAIza[0-9A-Za-z\-_]{35}\b/g, remediation: 'Restrict key by HTTP referrer/IP and API scope or rotate in Google Cloud Console.' },
  { id: 'slack-token', provider: 'Slack API Token', severity: 'critical', regex: /\bxox[baprs]-[0-9]{10,13}-[0-9]{10,13}-[A-Za-z0-9]{20,40}\b/g, remediation: 'Revoke the Slack app token and reinstall/rotate OAuth credentials.' },
  { id: 'slack-webhook', provider: 'Slack Incoming Webhook', severity: 'high', regex: /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/g, remediation: 'Regenerate the webhook URL and keep it in server-side secret storage.' },
  { id: 'openai-key', provider: 'OpenAI-Style API Key', severity: 'critical', regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/g, remediation: 'Revoke the API key immediately and inspect usage logs.' },
  { id: 'anthropic-key', provider: 'Anthropic API Key', severity: 'critical', regex: /\bsk-ant-[A-Za-z0-9_-]{24,}\b/g, remediation: 'Rotate the key in the provider console and store it exclusively server-side.' },
  { id: 'sendgrid-key', provider: 'SendGrid API Key', severity: 'critical', regex: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{32,}\b/g, remediation: 'Delete and recreate the API key with least-privilege mail-send permissions.' },
  { id: 'mailgun-key', provider: 'Mailgun API Key', severity: 'high', regex: /\bkey-[0-9a-zA-Z]{32}\b/g, remediation: 'Rotate the Mailgun API key.' },
  { id: 'twilio-key', provider: 'Twilio Account SID / API Key', severity: 'high', regex: /\b(?:AC|SK)[a-f0-9]{32}\b/g, remediation: 'Rotate Twilio credentials and verify webhook signing.' },
  { id: 'npm-token', provider: 'npm Automation Token', severity: 'critical', regex: /\bnpm_[A-Za-z0-9]{36}\b/g, remediation: 'Revoke token at npmjs.com and require 2FA for publishing.' },
  { id: 'pypi-token', provider: 'PyPI API Token', severity: 'critical', regex: /\bpypi-[A-Za-z0-9_-]{40,}\b/g, remediation: 'Remove token on PyPI and switch to Trusted Publishing (OIDC).' },
  { id: 'private-key', provider: 'PEM Private Key Header', severity: 'critical', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g, remediation: 'Treat the keypair as compromised, generate a new keypair, and replace everywhere it is trusted.' },
  { id: 'jwt-token', provider: 'Hardcoded JWT', severity: 'high', regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, remediation: 'Invalidate the session/token and remove hardcoded bearer tokens from files.' },
  { id: 'db-uri', provider: 'Database URI with Embedded Password', severity: 'critical', regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/[^:\s/]+:[^@\s]{3,}@[^\s'"]+/gi, remediation: 'Rotate database credentials and inject connection strings via runtime secrets.' },
  { id: 'discord-webhook', provider: 'Discord Webhook URL', severity: 'high', regex: /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/g, remediation: 'Delete and recreate the webhook.' },
];

function shannonEntropy(str: string): number {
  if (!str) return 0;
  const counts = new Map<string, number>();
  for (const ch of str) counts.set(ch, (counts.get(ch) || 0) + 1);
  let h = 0;
  for (const c of counts.values()) {
    const p = c / str.length;
    h -= p * Math.log2(p);
  }
  return Math.round(h * 100) / 100;
}

export function maskSecret(value: string): string {
  const clean = value.trim();
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••`;
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function scanSecrets(text: string, enableEntropy = true): SecretFinding[] {
  const lines = text.split(/\r?\n/);
  const findings: SecretFinding[] = [];
  const seen = new Set<string>();

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    let matchedRuleOnLine = false;

    for (const rule of SECRET_RULES) {
      rule.regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = rule.regex.exec(line)) !== null) {
        matchedRuleOnLine = true;
        const val = match[0];
        const key = `${lineNum}:${rule.id}:${val.slice(0, 10)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push({
          line: lineNum,
          ruleId: rule.id,
          provider: rule.provider,
          severity: rule.severity,
          preview: rule.id === 'private-key' ? val : maskSecret(val),
          entropy: shannonEntropy(val),
          remediation: rule.remediation,
        });
      }
    }

    // Entropy heuristic on secret-like assignments
    if (enableEntropy && !matchedRuleOnLine) {
      const assign = line.match(
        /\b([A-Za-z0-9_]*(?:secret|token|password|passwd|api_?key|private_?key|access_?key|auth)[A-Za-z0-9_]*)\s*[:=]\s*['"]?([A-Za-z0-9/+=._-]{18,})['"]?/i
      );
      if (assign) {
        const val = assign[2];
        const lowerVal = val.toLowerCase();
        if (
          !lowerVal.includes('example') &&
          !lowerVal.includes('placeholder') &&
          !lowerVal.includes('changeme') &&
          !lowerVal.includes('your_') &&
          !lowerVal.startsWith('process.env') &&
          !lowerVal.startsWith('${')
        ) {
          const entropy = shannonEntropy(val);
          if (entropy >= 3.6) {
            findings.push({
              line: lineNum,
              ruleId: 'high-entropy-assignment',
              provider: `High-Entropy Assignment (${assign[1]})`,
              severity: entropy >= 4.2 ? 'high' : 'medium',
              preview: maskSecret(val),
              entropy,
              remediation: 'Verify whether this value is a real credential. If so, rotate it and load from environment secrets.',
            });
          }
        }
      }
    }
  });

  return findings;
}
