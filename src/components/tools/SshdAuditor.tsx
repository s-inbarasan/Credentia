import React, { useMemo, useState } from 'react';
import { auditSshdConfig } from '../../utils/sshdAudit';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_WEAK_SSHD = `Port 22
PermitRootLogin yes
PasswordAuthentication yes
PermitEmptyPasswords no
X11Forwarding yes
MaxAuthTries 6
AllowAgentForwarding yes
LogLevel INFO
KexAlgorithms diffie-hellman-group1-sha1,curve25519-sha256
Ciphers 3des-cbc,aes256-gcm@openssh.com
MACs hmac-md5,hmac-sha2-256-etm@openssh.com`;

export const SshdAuditor: React.FC = () => {
  const [config, setConfig] = useState(SAMPLE_WEAK_SSHD);
  const report = useMemo(() => auditSshdConfig(config), [config]);

  const gradeTone =
    report.score >= 90 ? 'safe' : report.score >= 60 ? 'warn' : 'danger';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setConfig(SAMPLE_WEAK_SSHD)}
            className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px]"
          >
            Load weak sample
          </button>
          <button
            type="button"
            onClick={() => setConfig(report.hardenedConfig)}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[34px]"
          >
            Load hardened drop-in
          </button>
        </div>
        <ClearAction onConfirmClear={() => setConfig('')} disabled={!config} />
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="sshd-config-input">Paste /etc/ssh/sshd_config Contents</FieldLabel>
        <textarea
          id="sshd-config-input"
          rows={9}
          value={config}
          onChange={(e) => setConfig(e.target.value)}
          spellCheck={false}
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile label="Hardening Grade" value={report.grade} tone={gradeTone} />
        <MetricTile label="Score" value={`${report.score} / 100`} tone={gradeTone} />
        <MetricTile
          label="Failed Controls"
          value={report.checks.filter((c) => c.status === 'fail').length}
          tone={report.checks.some((c) => c.status === 'fail') ? 'danger' : 'safe'}
        />
        <MetricTile
          label="Weak Algorithms"
          value={report.weakAlgorithmsFound.length}
          tone={report.weakAlgorithmsFound.length > 0 ? 'danger' : 'safe'}
        />
      </div>

      {report.weakAlgorithmsFound.length > 0 && (
        <InlineAlert tone="danger" title="Legacy Cryptographic Algorithms Detected">
          Remove deprecated entries from KexAlgorithms/Ciphers/MACs: <code className="font-mono">{report.weakAlgorithmsFound.join(', ')}</code>
        </InlineAlert>
      )}

      <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-surface font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                <th className="py-2.5 px-3">Directive</th>
                <th className="py-2.5 px-3">Current</th>
                <th className="py-2.5 px-3">Recommended</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {report.checks.map((chk) => (
                <tr key={chk.directive}>
                  <td className="py-2.5 px-3 font-mono text-ink whitespace-nowrap">{chk.directive}</td>
                  <td className="py-2.5 px-3 font-mono text-ink-3 break-all">{chk.currentValue}</td>
                  <td className="py-2.5 px-3 font-mono text-accent-ink whitespace-nowrap">{chk.expected}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <StatusBadge
                      tone={
                        chk.status === 'pass'
                          ? 'safe'
                          : chk.status === 'fail'
                            ? 'danger'
                            : 'warn'
                      }
                    >
                      {chk.status}
                    </StatusBadge>
                  </td>
                  <td className="py-2.5 px-3 text-ink-muted">{chk.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">
            Hardened Drop-In Template (/etc/ssh/sshd_config.d/99-hardening.conf)
          </span>
          <div className="flex gap-2">
            <CopyButton text={report.hardenedConfig} />
            <DownloadButton filename="99-hardening.conf" content={report.hardenedConfig} />
          </div>
        </div>
        <pre className="overflow-x-auto rounded border border-hairline bg-canvas p-3 font-mono text-[11px] text-ink-2 leading-relaxed">
          {report.hardenedConfig}
        </pre>
      </div>
    </div>
  );
};
