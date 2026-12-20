import React, { useState, useMemo, useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  StatusBadge,
} from '../ui/WorkbenchUI';

interface HopInfo {
  by: string;
  from: string;
  timestamp: string;
  parsedTime: number | null;
  delaySeconds: number | null;
  ip?: string;
}

const SAMPLE_LEGIT = `Delivered-To: analyst@example.com
Received: by 2002:a05:6808:1584:: with SMTP id t4csp102804oik;
        Fri, 23 Oct 2026 14:22:10 -0700 (PDT)
Authentication-Results: mx.google.com;
       dkim=pass header.i=@github.com header.s=s20150108;
       spf=pass (google.com: domain of noreply@github.com designates 192.30.252.204 as permitted sender) smtp.mailfrom=noreply@github.com;
       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=github.com
DKIM-Signature: v=1; a=rsa-sha256; d=github.com; s=s20150108;
Received: from out-1.smtp.github.com (out-1.smtp.github.com. [192.30.252.204])
        by mx.google.com with ESMTPS id j13si12003881plj.103.2026.10.23.14.22.09;
        Fri, 23 Oct 2026 14:22:08 -0700
Date: Fri, 23 Oct 2026 14:22:05 -0700
From: GitHub <noreply@github.com>
To: analyst@example.com
Subject: [GitHub] Security advisory alert for your repository
Message-ID: <github/security/alerts/129381@github.com>
Return-Path: <noreply@github.com>`;

const SAMPLE_SPOOF = `Delivered-To: executive@company.com
Received: from mail.company.com by mailbox.company.com with LMTP;
        Fri, 23 Oct 2026 09:12:48 -0400
Received: from mail.suspicious-relay.net (mail.suspicious-relay.net [185.220.101.5])
        by mail.company.com with ESMTP id 84920492;
        Fri, 23 Oct 2026 09:12:00 -0400
Authentication-Results: mail.company.com;
       spf=fail (domain of ceo@paypal.com does not designate 185.220.101.5 as permitted sender);
       dkim=none;
       dmarc=fail (p=REJECT) header.from=paypal.com
From: PayPal Security Team <service@paypal.com>
To: executive@company.com
Subject: Urgent: Unauthorized wire transfer initiated from your account
Return-Path: <attacker@scam-server-relay.example>
Reply-To: <collect-creds@secure-verify-portal.example>
Message-ID: <raw-fake-msg-88127391@fake>`;

function formatDelay(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 0) return `${seconds}s (clock skew)`;
  if (seconds < 60) return `+${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `+${mins}m ${rem}s`;
}

export const EmailHeaderAnalyzer: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [rawHeaders, setRawHeaders] = useState(SAMPLE_LEGIT);

  useEffect(() => {
    const dropped = consumeForTool('email-header-analyzer');
    if (dropped?.text) setRawHeaders(dropped.text);
  }, [consumeForTool]);

  const parsed = useMemo(() => {
    if (!rawHeaders.trim()) return null;

    const lines = rawHeaders.split(/\r?\n/);
    const unfolded: string[] = [];
    for (const line of lines) {
      if (/^[ \t]+/.test(line) && unfolded.length > 0) {
        unfolded[unfolded.length - 1] += ' ' + line.trim();
      } else if (line.trim()) {
        unfolded.push(line);
      }
    }

    const dict: Record<string, string> = {};
    const hopsRaw: HopInfo[] = [];

    for (const line of unfolded) {
      const idx = line.indexOf(':');
      if (idx <= 0) continue;
      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line.slice(idx + 1).trim();

      if (key === 'received') {
        const fromMatch = val.match(/from\s+([^\s;]+)/i);
        const byMatch = val.match(/by\s+([^\s;]+)/i);
        const ipMatch = val.match(/\[([0-9a-fA-F:.]+)\]/);
        const datePart = val.includes(';') ? val.slice(val.lastIndexOf(';') + 1).trim() : '';
        const ms = datePart ? Date.parse(datePart.replace(/\([^)]*\)/g, '').trim()) : NaN;
        hopsRaw.push({
          from: fromMatch ? fromMatch[1] : 'Origin / Local',
          by: byMatch ? byMatch[1] : 'Unknown Host',
          timestamp: datePart,
          parsedTime: Number.isNaN(ms) ? null : ms,
          delaySeconds: null,
          ip: ipMatch ? ipMatch[1] : undefined,
        });
      } else if (!dict[key]) {
        dict[key] = val;
      }
    }

    // Reverse to chronological order and calculate transit deltas
    const hops = hopsRaw.reverse();
    for (let i = 1; i < hops.length; i++) {
      const prev = hops[i - 1].parsedTime;
      const curr = hops[i].parsedTime;
      if (prev !== null && curr !== null) {
        hops[i].delaySeconds = Math.round((curr - prev) / 1000);
      }
    }

    const authLine = (dict['authentication-results'] || '').toLowerCase();
    const receivedSpf = (dict['received-spf'] || '').toLowerCase();

    const spfStatus =
      authLine.includes('spf=pass') || receivedSpf.startsWith('pass')
        ? 'pass'
        : authLine.includes('spf=fail') || receivedSpf.startsWith('fail')
        ? 'fail'
        : authLine.includes('spf=softfail') || receivedSpf.startsWith('softfail')
        ? 'softfail'
        : authLine.includes('spf=')
        ? 'neutral'
        : 'none';

    const dkimStatus = authLine.includes('dkim=pass')
      ? 'pass'
      : authLine.includes('dkim=fail')
      ? 'fail'
      : 'none';

    const dmarcStatus = authLine.includes('dmarc=pass')
      ? 'pass'
      : authLine.includes('dmarc=fail')
      ? 'fail'
      : 'none';

    const extractDomain = (val?: string) => val?.match(/@([a-zA-Z0-9.-]+)/)?.[1]?.toLowerCase() || null;
    const fromDomain = extractDomain(dict['from']);
    const returnDomain = extractDomain(dict['return-path']);
    const replyToDomain = extractDomain(dict['reply-to']);

    const warnings: string[] = [];
    if (fromDomain && returnDomain && fromDomain !== returnDomain) {
      warnings.push(`Return-Path mismatch: From domain (${fromDomain}) differs from Return-Path (${returnDomain}).`);
    }
    if (fromDomain && replyToDomain && fromDomain !== replyToDomain) {
      warnings.push(`Reply-To mismatch: Replies route to "${replyToDomain}" instead of "${fromDomain}".`);
    }
    if (spfStatus === 'fail' || dkimStatus === 'fail' || dmarcStatus === 'fail') {
      warnings.push('One or more email authentication checks (SPF / DKIM / DMARC) reported failure.');
    }

    const dkimSig = dict['dkim-signature'] || '';
    const dkimDomain = dkimSig.match(/\bd=([^;\s]+)/i)?.[1] || null;
    const dkimSelector = dkimSig.match(/\bs=([^;\s]+)/i)?.[1] || null;

    return {
      from: dict['from'],
      to: dict['to'],
      subject: dict['subject'],
      date: dict['date'],
      returnPath: dict['return-path'],
      replyTo: dict['reply-to'],
      messageId: dict['message-id'],
      spfStatus,
      dkimStatus,
      dmarcStatus,
      dkimDomain,
      dkimSelector,
      hops,
      warnings,
    };
  }, [rawHeaders]);

  const authBadge = (status: string) =>
    status === 'pass' ? 'safe' : status === 'fail' ? 'danger' : status === 'softfail' ? 'warn' : 'neutral';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-mono text-ink-muted mr-1">Samples:</span>
        <button
          type="button"
          onClick={() => setRawHeaders(SAMPLE_LEGIT)}
          className="px-3 py-1.5 rounded-md border border-hairline bg-surface text-xs text-ink-3 hover:text-ink hover:border-strong cursor-pointer min-h-[34px]"
        >
          Verified GitHub alert
        </button>
        <button
          type="button"
          onClick={() => setRawHeaders(SAMPLE_SPOOF)}
          className="px-3 py-1.5 rounded-md border border-hairline bg-surface text-xs text-ink-3 hover:text-ink hover:border-strong cursor-pointer min-h-[34px]"
        >
          Spoofed wire transfer
        </button>
      </div>

      <div className="space-y-2">
        <FieldLabel
          htmlFor="email-headers-input"
          right={rawHeaders && <ClearAction onConfirmClear={() => setRawHeaders('')} />}
        >
          Raw RFC 5322 Email Headers
        </FieldLabel>
        <textarea
          id="email-headers-input"
          value={rawHeaders}
          onChange={(e) => setRawHeaders(e.target.value)}
          placeholder="Paste raw email headers (View Original / Message Source)…"
          className="w-full h-40 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
        />
      </div>

      {parsed && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
            <span className="text-xs font-mono text-ink-3">
              {parsed.hops.length} relay hop{parsed.hops.length === 1 ? '' : 's'} · {parsed.warnings.length} alert{parsed.warnings.length === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-2">
              <CopyButton text={JSON.stringify(parsed, null, 2)} label="Copy JSON" />
              <DownloadButton filename="credentia-email-headers.json" jsonData={parsed} label="Export" />
            </div>
          </div>

          {parsed.warnings.length > 0 && (
            <InlineAlert tone="danger" title="Spoofing / authentication anomalies detected">
              <ul className="list-disc pl-4 space-y-0.5">
                {parsed.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </InlineAlert>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-md border border-hairline bg-surface-inset p-4 flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">SPF</span>
              <StatusBadge tone={authBadge(parsed.spfStatus)}>{parsed.spfStatus}</StatusBadge>
            </div>
            <div className="rounded-md border border-hairline bg-surface-inset p-4 flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-ink block">DKIM</span>
                {parsed.dkimDomain && (
                  <span className="text-[10px] font-mono text-ink-muted">
                    d={parsed.dkimDomain}{parsed.dkimSelector ? ` · s=${parsed.dkimSelector}` : ''}
                  </span>
                )}
              </div>
              <StatusBadge tone={authBadge(parsed.dkimStatus)}>{parsed.dkimStatus}</StatusBadge>
            </div>
            <div className="rounded-md border border-hairline bg-surface-inset p-4 flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">DMARC</span>
              <StatusBadge tone={authBadge(parsed.dmarcStatus)}>{parsed.dmarcStatus}</StatusBadge>
            </div>
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
            {[
              { label: 'From', val: parsed.from },
              { label: 'Return-Path', val: parsed.returnPath, accent: true },
              { label: 'Reply-To', val: parsed.replyTo },
              { label: 'Subject', val: parsed.subject },
              { label: 'To', val: parsed.to },
              { label: 'Date', val: parsed.date },
            ].map((row) => (
              <div key={row.label} className="min-w-0">
                <span className="text-[10px] font-sans uppercase tracking-wider text-ink-muted block">
                  {row.label}
                </span>
                <span className={`break-all ${row.accent ? 'text-accent-ink' : 'text-ink'}`}>
                  {row.val || 'Not specified'}
                </span>
              </div>
            ))}
          </div>

          {parsed.hops.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-ink-3">
                Chronological Relay Hops ({parsed.hops.length})
              </h3>
              <div className="rounded-md border border-hairline overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-surface-raised text-ink-muted border-b border-hairline">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">#</th>
                      <th className="py-2.5 px-3 font-medium">Route</th>
                      <th className="py-2.5 px-3 font-medium">Delay</th>
                      <th className="py-2.5 px-3 font-medium">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline bg-surface-inset">
                    {parsed.hops.map((hop, i) => (
                      <tr key={i}>
                        <td className="py-2.5 px-3 text-ink-muted tabular-nums">{i + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5 text-ink">
                            <span className="text-accent-ink break-all">{hop.from}</span>
                            <ArrowRight className="w-3 h-3 text-ink-subtle shrink-0" />
                            <span className="break-all">{hop.by}</span>
                            {hop.ip && <span className="text-ink-muted">[{hop.ip}]</span>}
                          </div>
                        </td>
                        <td className={`py-2.5 px-3 tabular-nums whitespace-nowrap ${
                          hop.delaySeconds !== null && hop.delaySeconds < 0 ? 'text-danger' : 'text-ink-3'
                        }`}>
                          {formatDelay(hop.delaySeconds)}
                        </td>
                        <td className="py-2.5 px-3 text-ink-muted whitespace-nowrap">{hop.timestamp || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
