export interface SshdCheck {
  directive: string;
  currentValue: string;
  expected: string;
  status: 'pass' | 'warn' | 'fail' | 'default';
  severity: 'critical' | 'high' | 'medium' | 'low';
  note: string;
}

export interface SshdAuditReport {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  checks: SshdCheck[];
  weakAlgorithmsFound: string[];
  hardenedConfig: string;
}

const WEAK_ALGOS = [
  'diffie-hellman-group1-sha1',
  'diffie-hellman-group14-sha1',
  'diffie-hellman-group-exchange-sha1',
  'arcfour',
  'arcfour128',
  'arcfour256',
  '3des-cbc',
  'aes128-cbc',
  'aes192-cbc',
  'aes256-cbc',
  'hmac-md5',
  'hmac-md5-96',
  'hmac-sha1-96',
  'ssh-dss',
];

export const HARDENED_SSHD_DROPIN = `# /etc/ssh/sshd_config.d/99-hardening.conf
PermitRootLogin no
PasswordAuthentication no
PermitEmptyPasswords no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
MaxAuthTries 3
MaxSessions 4
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
PermitTunnel no
GatewayPorts no
PermitUserEnvironment no
UsePAM yes
LogLevel VERBOSE
ClientAliveInterval 300
ClientAliveCountMax 2
StrictModes yes
KexAlgorithms curve25519-sha256,curve25519-sha256@libssh.org,diffie-hellman-group16-sha512,diffie-hellman-group18-sha512
Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com,aes128-gcm@openssh.com
MACs hmac-sha2-512-etm@openssh.com,hmac-sha2-256-etm@openssh.com`;

export function parseSshdConfig(raw: string): Map<string, string> {
  const settings = new Map<string, string>();
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    // Stop parsing global defaults at first Match block
    if (/^match\s+/i.test(trimmed)) break;
    const match = trimmed.match(/^([A-Za-z0-9]+)\s+(.+)$/);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const val = match[2].trim();
    // OpenSSH uses first-obtained value for most directives
    if (!settings.has(key)) {
      settings.set(key, val);
    }
  }
  return settings;
}

export function auditSshdConfig(raw: string): SshdAuditReport {
  const map = parseSshdConfig(raw);
  const checks: SshdCheck[] = [];
  let penalty = 0;

  const evalRule = (
    directive: string,
    expected: string,
    severity: SshdCheck['severity'],
    weight: number,
    evaluator: (val: string | undefined) => { status: SshdCheck['status']; note: string }
  ) => {
    const val = map.get(directive.toLowerCase());
    const res = evaluator(val);
    if (res.status === 'fail') penalty += weight;
    else if (res.status === 'warn') penalty += Math.ceil(weight * 0.5);
    else if (res.status === 'default') penalty += Math.ceil(weight * 0.25);
    checks.push({
      directive,
      currentValue: val ?? '(not set — default)',
      expected,
      status: res.status,
      severity,
      note: res.note,
    });
  };

  evalRule('PermitRootLogin', 'no', 'critical', 22, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'Direct root SSH login is disabled.' };
    if (l === 'prohibit-password' || l === 'without-password') {
      return { status: 'warn', note: 'Key-only root login is still permitted; prefer "no" with sudo.' };
    }
    return { status: 'fail', note: 'Direct root SSH login increases brute-force and privilege-abuse risk.' };
  });

  evalRule('PasswordAuthentication', 'no', 'critical', 20, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'Password logins disabled (key/certificate auth only).' };
    return { status: 'fail', note: 'Password authentication permits credential stuffing and brute-force attacks.' };
  });

  evalRule('PermitEmptyPasswords', 'no', 'critical', 20, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'Empty passwords explicitly rejected.' };
    if (l === 'yes') return { status: 'fail', note: 'Allowing empty passwords is a critical vulnerability.' };
    return { status: 'default', note: 'Defaults to no on modern OpenSSH, but set explicitly.' };
  });

  evalRule('KbdInteractiveAuthentication', 'no', 'high', 10, (v) => {
    const l = (v || map.get('challengeresponseauthentication') || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'Interactive keyboard prompts disabled.' };
    if (l === 'yes') return { status: 'fail', note: 'May re-enable PAM password prompts even when PasswordAuthentication is no.' };
    return { status: 'default', note: 'Verify this is set to no unless MFA PAM prompts are intentionally required.' };
  });

  evalRule('PubkeyAuthentication', 'yes', 'medium', 4, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'yes') return { status: 'pass', note: 'Public key authentication enabled.' };
    if (l === 'no') return { status: 'fail', note: 'Public key authentication is disabled.' };
    return { status: 'default', note: 'Defaults to yes; setting explicitly clarifies intent.' };
  });

  evalRule('MaxAuthTries', '≤ 4', 'medium', 8, (v) => {
    if (!v) return { status: 'default', note: 'Defaults to 6 attempts per connection; recommend 3.' };
    const n = Number(v);
    if (Number.isFinite(n) && n <= 4) return { status: 'pass', note: `Auth tries capped at ${n}.` };
    return { status: 'fail', note: `MaxAuthTries is ${v}; lower to 3 or 4 to throttle brute-force attempts.` };
  });

  evalRule('LoginGraceTime', '≤ 30s', 'medium', 6, (v) => {
    if (!v) return { status: 'default', note: 'Defaults to 120s; shorten to 30s to limit half-open auth slots.' };
    const n = parseInt(v, 10);
    if (Number.isFinite(n) && n > 0 && n <= 60) return { status: 'pass', note: `Login grace timeout is ${v}.` };
    return { status: 'warn', note: `Long LoginGraceTime (${v}) holds unauthenticated slots open unnecessarily.` };
  });

  evalRule('X11Forwarding', 'no', 'medium', 6, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'X11 forwarding disabled.' };
    if (l === 'yes') return { status: 'fail', note: 'Disable X11Forwarding unless GUI tunneling is required.' };
    return { status: 'default', note: 'Set X11Forwarding no explicitly.' };
  });

  evalRule('AllowTcpForwarding', 'no', 'medium', 6, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'TCP port forwarding disabled.' };
    if (l === 'yes') return { status: 'warn', note: 'TCP forwarding allows tunneling; disable if users do not require jump-host access.' };
    return { status: 'default', note: 'Defaults to yes; restrict if unnecessary.' };
  });

  evalRule('AllowAgentForwarding', 'no', 'medium', 6, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'SSH agent forwarding disabled (prevents socket hijacking).' };
    if (l === 'yes') return { status: 'warn', note: 'Agent forwarding exposes local keys to compromised intermediate hosts.' };
    return { status: 'default', note: 'Defaults to yes; disable on bastion/shared hosts.' };
  });

  evalRule('PermitTunnel', 'no', 'low', 4, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'Layer-2/3 tun devices disabled.' };
    if (l) return { status: 'warn', note: `PermitTunnel is "${v}"; prefer "no".` };
    return { status: 'default', note: 'Defaults to no; explicit config recommended.' };
  });

  evalRule('PermitUserEnvironment', 'no', 'medium', 6, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'no') return { status: 'pass', note: 'User environment overrides blocked.' };
    if (l === 'yes') return { status: 'fail', note: 'PermitUserEnvironment yes allows LD_PRELOAD/PATH tampering.' };
    return { status: 'default', note: 'Defaults to no.' };
  });

  evalRule('LogLevel', 'VERBOSE', 'low', 4, (v) => {
    const u = (v || '').toUpperCase();
    if (u === 'VERBOSE' || u === 'DEBUG') return { status: 'pass', note: 'Logs key fingerprints used for authentication.' };
    return { status: 'warn', note: 'INFO omits which SSH key authenticated a user; use VERBOSE.' };
  });

  evalRule('ClientAliveInterval', '1–300', 'low', 4, (v) => {
    if (!v) return { status: 'default', note: 'No idle session timeout configured; set 300s with ClientAliveCountMax 2.' };
    const n = Number(v);
    if (Number.isFinite(n) && n > 0 && n <= 600) return { status: 'pass', note: `Idle check interval set to ${n}s.` };
    return { status: 'warn', note: `ClientAliveInterval (${v}) is high or zero.` };
  });

  evalRule('StrictModes', 'yes', 'medium', 6, (v) => {
    const l = (v || '').toLowerCase();
    if (l === 'yes') return { status: 'pass', note: 'Enforces safe permissions on ~/.ssh and authorized_keys.' };
    if (l === 'no') return { status: 'fail', note: 'Disabling StrictModes allows world-writable authorized_keys.' };
    return { status: 'default', note: 'Defaults to yes.' };
  });

  const algoText = [
    map.get('kexalgorithms') || '',
    map.get('ciphers') || '',
    map.get('macs') || '',
    map.get('hostkeyalgorithms') || '',
  ]
    .join(',')
    .toLowerCase();

  const weakAlgorithmsFound = WEAK_ALGOS.filter((alg) =>
    algoText.split(/[\s,]+/).includes(alg)
  );
  if (weakAlgorithmsFound.length > 0) {
    penalty += Math.min(24, weakAlgorithmsFound.length * 8);
    checks.push({
      directive: 'Crypto Suites',
      currentValue: weakAlgorithmsFound.join(', '),
      expected: 'Modern AEAD / SHA-2 / Curve25519',
      status: 'fail',
      severity: 'high',
      note: 'Legacy SHA-1, CBC, RC4, or MD5 SSH algorithms should be removed.',
    });
  } else {
    checks.push({
      directive: 'Crypto Suites',
      currentValue: algoText ? 'Custom suite configured' : '(OpenSSH defaults)',
      expected: 'Modern AEAD / SHA-2 / Curve25519',
      status: algoText ? 'pass' : 'default',
      severity: 'high',
      note: algoText
        ? 'No deprecated CBC, RC4, SHA-1, or MD5 algorithms found in declared suites.'
        : 'Pin modern KexAlgorithms, Ciphers, and MACs if running older OpenSSH versions.',
    });
  }

  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade: SshdAuditReport['grade'] =
    score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  return { score, grade, checks, weakAlgorithmsFound, hardenedConfig: HARDENED_SSHD_DROPIN };
}
