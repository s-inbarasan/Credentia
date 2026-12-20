import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { SASTFinding } from '../../types';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_VULNERABLE_CODE = `// Sample Express controller containing intentional defects for scanner testing
import express from 'express';
const app = express();

const SERVICE_KEY = "sk-proj-9847129847192847192847192847";
const LEGACY_API = "http://internal-billing.example.com/charge";

app.get('/search', (req, res) => {
  const query = req.query.q;
  document.getElementById('results').innerHTML = "<div>" + query + "</div>";

  const sql = \`SELECT * FROM users WHERE email = '\${query}' AND status = 'active'\`;
  db.execute(sql);

  const computed = eval(req.query.expr);
  const fn = new Function('ctx', req.query.template);
  const sessionToken = Math.random().toString(36).substring(2);
  localStorage.setItem('accessToken', sessionToken);

  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.send({ status: 'ok', computed, fn });
});`;

const SAMPLE_HARDENED_CODE = `// Sample Express controller using safer coding patterns
import crypto from 'node:crypto';
import express from 'express';

const app = express();
const SERVICE_KEY = process.env.SERVICE_KEY;
const BILLING_API = "https://billing.example.com/charge";

app.get('/search', async (req, res) => {
  const email = typeof req.query.email === 'string' ? req.query.email.trim() : '';
  if (!email) return res.status(400).json({ error: 'email required' });

  // Parameterized query prevents SQL injection
  const rows = await db.query('SELECT id, email FROM users WHERE email = $1', [email]);
  const sessionToken = crypto.randomBytes(32).toString('hex');

  return res.json({ status: 'ok', count: rows.length, issued: Boolean(sessionToken && SERVICE_KEY && BILLING_API) });
});`;

interface RuleSpec {
  ruleId: string;
  title: string;
  severity: SASTFinding['severity'];
  cwe: string;
  test: (line: string, fullCode: string) => boolean;
  explanation: string;
  remediation: string;
}

const RULES: RuleSpec[] = [
  {
    ruleId: 'JS-RCE-EVAL',
    title: 'Dynamic code execution via eval()',
    severity: 'Critical',
    cwe: 'CWE-95',
    test: (line) => /\beval\s*\(/.test(line),
    explanation: 'eval() executes arbitrary strings as JavaScript with full runtime privileges.',
    remediation: 'Replace with JSON.parse() or an explicit allowlisted parser/expression evaluator.',
  },
  {
    ruleId: 'JS-RCE-FUNCTION',
    title: 'Dynamic code execution via new Function()',
    severity: 'Critical',
    cwe: 'CWE-95',
    test: (line) => /\bnew\s+Function\s*\(/.test(line),
    explanation: 'Constructing functions from strings behaves like eval() and can execute attacker-supplied code.',
    remediation: 'Use static functions, lookup maps, or safe templating without runtime code compilation.',
  },
  {
    ruleId: 'OS-CMD-EXEC',
    title: 'Shell command execution via child_process',
    severity: 'High',
    cwe: 'CWE-78',
    test: (line) => /\bchild_process\b|\bexec\s*\(|\bexecSync\s*\(/.test(line) && !/RegExp|regex/i.test(line),
    explanation: 'Passing strings through a shell allows command injection if any variable is attacker-controlled.',
    remediation: 'Use execFile() or spawn() with an argument array and shell: false, plus strict input validation.',
  },
  {
    ruleId: 'SEC-SQLI-CONCAT',
    title: 'Possible SQL injection via string concatenation',
    severity: 'Critical',
    cwe: 'CWE-89',
    test: (line) =>
      /\b(SELECT|INSERT|UPDATE|DELETE)\b/i.test(line) &&
      (/\$\{[^}]+\}/.test(line) || /['"`]\s*\+\s*[a-zA-Z_]/.test(line)),
    explanation: 'Interpolating variables directly into SQL statements allows attackers to modify query semantics.',
    remediation: 'Use parameterized queries / prepared statements (e.g., $1 placeholders or ORM bindings).',
  },
  {
    ruleId: 'WEB-XSS-DOM',
    title: 'DOM injection via innerHTML / document.write',
    severity: 'High',
    cwe: 'CWE-79',
    test: (line) => /\.innerHTML\s*=|\.outerHTML\s*=|document\.write\s*\(/.test(line),
    explanation: 'Assigning untrusted content directly to HTML sinks permits script execution in victim browsers.',
    remediation: 'Use textContent, framework JSX bindings, or sanitize HTML with DOMPurify.',
  },
  {
    ruleId: 'REACT-XSS-RAW',
    title: 'Raw HTML sink via dangerouslySetInnerHTML',
    severity: 'High',
    cwe: 'CWE-79',
    test: (line) => /\bdangerouslySetInnerHTML\b/.test(line),
    explanation: 'Bypassing React auto-escaping exposes components to XSS if input is not rigorously sanitized.',
    remediation: 'Render structured React nodes or sanitize explicitly with DOMPurify before injection.',
  },
  {
    ruleId: 'CRED-HARDCODED-SECRET',
    title: 'Hardcoded API key or private key material',
    severity: 'High',
    cwe: 'CWE-798',
    test: (line) =>
      /sk-[a-zA-Z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/.test(line),
    explanation: 'Secrets embedded in source code leak through repositories, CI logs, and client bundles.',
    remediation: 'Load credentials from server-side environment variables or a managed secrets store and rotate exposed keys.',
  },
  {
    ruleId: 'CRYPTO-WEAK-PRNG',
    title: 'Predictable Math.random() used for security value',
    severity: 'Medium',
    cwe: 'CWE-330',
    test: (line) => /Math\.random\(\)/.test(line) && /token|session|auth|key|secret|nonce|otp|csrf|password|id/i.test(line),
    explanation: 'Math.random() is not cryptographically secure and can be predicted by an attacker.',
    remediation: 'Use crypto.randomBytes() / crypto.randomUUID() in Node.js or crypto.getRandomValues() in browsers.',
  },
  {
    ruleId: 'STORAGE-SENSITIVE-TOKEN',
    title: 'Sensitive token persisted in localStorage',
    severity: 'Medium',
    cwe: 'CWE-922',
    test: (line) => /localStorage\.setItem\s*\(\s*['"`][^'"`]*(token|jwt|session|auth|secret|password)/i.test(line),
    explanation: 'Any script running on the origin (including XSS payloads) can read values from localStorage.',
    remediation: 'Prefer HttpOnly, Secure, SameSite cookies for session tokens and credentials.',
  },
  {
    ruleId: 'CORS-WILDCARD-CREDS',
    title: 'Wildcard CORS header paired with credentials',
    severity: 'High',
    cwe: 'CWE-942',
    test: (line, full) =>
      /Access-Control-Allow-Origin['"`]\s*[,:]\s*['"`]\*/i.test(line) &&
      /Access-Control-Allow-Credentials['"`]\s*[,:]\s*['"`]?true/i.test(full),
    explanation: 'Combining wildcard origins with credentials violates CORS safety and reflects overly permissive trust.',
    remediation: 'Allowlist explicit trusted origins instead of "*" when credentials are enabled.',
  },
  {
    ruleId: 'TLS-VERIFY-DISABLED',
    title: 'TLS certificate verification disabled',
    severity: 'High',
    cwe: 'CWE-295',
    test: (line) => /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0|verify\s*=\s*False/.test(line),
    explanation: 'Disabling certificate validation allows active interception and impersonation of remote hosts.',
    remediation: 'Keep TLS verification enabled and configure proper trust roots where custom CAs are used.',
  },
  {
    ruleId: 'NET-PLAINTEXT-HTTP',
    title: 'Plaintext http:// endpoint detected',
    severity: 'Low',
    cwe: 'CWE-319',
    test: (line) => /['"`]http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|example\.)[^\s'"`]+/.test(line),
    explanation: 'Unencrypted HTTP endpoints expose payloads, headers, and credentials to network eavesdropping.',
    remediation: 'Upgrade outbound service URLs to HTTPS unless communicating over an isolated loopback interface.',
  },
];

function isCommentLine(trimmed: string): boolean {
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('--')
  );
}

function severityTone(severity: SASTFinding['severity']): 'danger' | 'warn' | 'info' | 'neutral' {
  if (severity === 'Critical' || severity === 'High') return 'danger';
  if (severity === 'Medium') return 'warn';
  return 'info';
}

export const CodeScanner: React.FC = () => {
  const [sampleMode, setSampleMode] = useState<'vulnerable' | 'hardened'>('vulnerable');
  const [code, setCode] = useState(SAMPLE_VULNERABLE_CODE);
  const [findings, setFindings] = useState<SASTFinding[]>([]);
  const { consumeForTool } = useFileDrop();
  const [hasScanned, setHasScanned] = useState(false);

  useEffect(() => {
    const dropped = consumeForTool('code-scanner');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setCode(dropped.text);
      setFindings([]);
      setHasScanned(false);
    } else if (dropped.file) {
      dropped.file.text().then((t) => {
        setCode(t);
        setFindings([]);
        setHasScanned(false);
      }).catch(() => {});
    }
  }, [consumeForTool]);

  const loadSample = (mode: 'vulnerable' | 'hardened') => {
    setSampleMode(mode);
    setCode(mode === 'vulnerable' ? SAMPLE_VULNERABLE_CODE : SAMPLE_HARDENED_CODE);
    setFindings([]);
    setHasScanned(false);
  };

  const scanCode = () => {
    const lines = code.split(/\r?\n/);
    const results: SASTFinding[] = [];
    let inBlockComment = false;

    lines.forEach((rawLine, idx) => {
      const trimmed = rawLine.trim();
      if (inBlockComment) {
        if (trimmed.includes('*/')) inBlockComment = false;
        return;
      }
      if (trimmed.startsWith('/*') && !trimmed.includes('*/')) {
        inBlockComment = true;
        return;
      }
      if (!trimmed || isCommentLine(trimmed)) return;

      for (const rule of RULES) {
        if (rule.test(rawLine, code)) {
          results.push({
            line: idx + 1,
            ruleId: rule.ruleId,
            title: rule.title,
            severity: rule.severity,
            cwe: rule.cwe,
            evidence: trimmed.length > 140 ? trimmed.slice(0, 140) + '…' : trimmed,
            explanation: rule.explanation,
            remediation: rule.remediation,
          });
        }
      }
    });

    setFindings(results);
    setHasScanned(true);
  };

  const counts = {
    critical: findings.filter((f) => f.severity === 'Critical').length,
    high: findings.filter((f) => f.severity === 'High').length,
    medium: findings.filter((f) => f.severity === 'Medium').length,
    low: findings.filter((f) => f.severity === 'Low').length,
  };

  const markdownReport = [
    '# Credentia Static Code Audit Report',
    '',
    `Findings: ${findings.length} (Critical: ${counts.critical}, High: ${counts.high}, Medium: ${counts.medium}, Low: ${counts.low})`,
    '',
    ...findings.map(
      (f) =>
        `## [${f.severity}] ${f.title} (Line ${f.line})\n- Rule: \`${f.ruleId}\` (${f.cwe})\n- Evidence: \`${f.evidence}\`\n- Explanation: ${f.explanation}\n- Remediation: ${f.remediation}\n`
    ),
  ].join('\n');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Sample code preset"
          value={sampleMode}
          onChange={loadSample}
          options={[
            { value: 'vulnerable', label: 'Vulnerable Sample' },
            { value: 'hardened', label: 'Hardened Sample' },
          ]}
        />
        <span className="text-[11px] font-mono text-ink-muted">
          {RULES.length} heuristic rules · Skips comment lines
        </span>
      </div>

      <div className="space-y-2">
        <FieldLabel
          htmlFor="sast-code-input"
          right={
            code && (
              <ClearAction
                onConfirmClear={() => {
                  setCode('');
                  setFindings([]);
                  setHasScanned(false);
                }}
              />
            )
          }
        >
          Source Code Input ({code.split(/\r?\n/).length} lines)
        </FieldLabel>
        <textarea
          id="sast-code-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          placeholder="Paste JavaScript, TypeScript, Python, or SQL snippet to audit locally…"
          className="w-full h-56 rounded-md border border-hairline bg-surface-inset p-4 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={scanCode}
          disabled={!code.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs py-2.5 px-5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[42px]"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Run Local Pattern Scan</span>
        </button>

        {hasScanned && (
          <>
            <CopyButton text={markdownReport} label="Copy report" size="md" />
            <DownloadButton
              filename="credentia-code-audit.json"
              jsonData={{ scannedAt: new Date().toISOString(), counts, findings }}
              label="JSON"
            />
            <DownloadButton
              filename="credentia-code-audit.md"
              content={markdownReport}
              label="Markdown"
              mimeType="text/markdown;charset=utf-8"
            />
          </>
        )}
      </div>

      <InlineAlert tone="info">
        This scanner runs lightweight line-based regex checks strictly in your browser. It cannot replace full AST-based SAST, taint analysis, or manual security review.
      </InlineAlert>

      {hasScanned && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile label="Critical" value={counts.critical} tone={counts.critical > 0 ? 'danger' : 'safe'} />
            <MetricTile label="High" value={counts.high} tone={counts.high > 0 ? 'danger' : 'safe'} />
            <MetricTile label="Medium" value={counts.medium} tone={counts.medium > 0 ? 'warn' : 'safe'} />
            <MetricTile label="Low" value={counts.low} tone={counts.low > 0 ? 'accent' : 'safe'} />
          </div>

          {findings.length === 0 ? (
            <InlineAlert tone="safe" title="No rule matches triggered">
              None of the {RULES.length} pattern rules matched active (non-comment) lines in this snippet.
            </InlineAlert>
          ) : (
            <div className="space-y-3">
              {findings.map((f, idx) => (
                <div
                  key={`${f.ruleId}-${f.line}-${idx}`}
                  className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={severityTone(f.severity)}>{f.severity}</StatusBadge>
                      <span className="font-semibold text-ink">{f.title}</span>
                    </div>
                    <span className="font-mono text-[11px] text-ink-muted">
                      Line {f.line} · {f.ruleId} · {f.cwe}
                    </span>
                  </div>

                  <pre className="p-2.5 rounded border border-hairline bg-surface font-mono text-[11px] text-danger-ink overflow-x-auto whitespace-pre-wrap break-all">
                    {f.evidence}
                  </pre>

                  <p className="text-ink-3 leading-relaxed">{f.explanation}</p>

                  <div className="rounded border border-safe-border bg-safe/[0.05] px-3 py-2 text-safe-ink">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-safe-ink mr-2">
                      Fix:
                    </span>
                    {f.remediation}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
