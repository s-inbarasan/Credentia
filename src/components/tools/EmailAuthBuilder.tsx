import React, { useMemo, useState } from 'react';
import {
  auditSpfRecord,
  buildDmarcRecord,
  buildMtaStsPolicy,
  gradeDmarcRecord,
  type DmarcConfig,
} from '../../utils/emailAuth';
import {
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

export const EmailAuthBuilder: React.FC = () => {
  const [tab, setTab] = useState<'spf' | 'dmarc' | 'mta-sts'>('spf');

  // SPF state
  const [spfInput, setSpfInput] = useState(
    'v=spf1 include:_spf.google.com include:sendgrid.net ip4:198.51.100.0/24 ~all'
  );
  const spfAudit = useMemo(() => auditSpfRecord(spfInput), [spfInput]);

  // DMARC state
  const [dmarcCfg, setDmarcCfg] = useState<DmarcConfig>({
    policy: 'reject',
    subdomainPolicy: 'reject',
    pct: 100,
    adkim: 's',
    aspf: 's',
    rua: 'dmarc-reports@example.com',
    ruf: '',
    fo: '1',
    ri: '86400',
  });
  const dmarcRecord = useMemo(() => buildDmarcRecord(dmarcCfg), [dmarcCfg]);
  const dmarcGrade = useMemo(() => gradeDmarcRecord(dmarcRecord), [dmarcRecord]);

  // MTA-STS state
  const [stsMode, setStsMode] = useState<'testing' | 'enforce'>('enforce');
  const [stsMx, setStsMx] = useState('mail.example.com\n*.mail.protection.outlook.com');
  const [stsDays, setStsDays] = useState('14');
  const stsPolicy = useMemo(
    () => buildMtaStsPolicy(stsMode, stsMx.split(/\r?\n/), Number(stsDays) || 14),
    [stsMode, stsMx, stsDays]
  );

  return (
    <div className="space-y-6">
      <SegmentedControl
        ariaLabel="Email authentication protocol"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'spf', label: 'SPF Validator (RFC 7208)' },
          { value: 'dmarc', label: 'DMARC Builder (RFC 7489)' },
          { value: 'mta-sts', label: 'MTA-STS Generator' },
        ]}
      />

      {tab === 'spf' && (
        <div className="space-y-5">
          <div className="space-y-1.5">
            <FieldLabel
              htmlFor="spf-record-input"
              right={<CopyButton text={spfInput} label="Copy TXT" />}
            >
              SPF TXT Record
            </FieldLabel>
            <input
              id="spf-record-input"
              type="text"
              value={spfInput}
              onChange={(e) => setSpfInput(e.target.value)}
              spellCheck={false}
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile
              label="Syntax Status"
              value={spfAudit.valid ? 'Valid' : 'Critical Issues'}
              tone={spfAudit.valid ? 'safe' : 'danger'}
            />
            <MetricTile
              label="Direct DNS Lookups"
              value={`${spfAudit.dnsLookups} / ${spfAudit.maxLookups}`}
              sublabel="Nested includes count further"
              tone={spfAudit.dnsLookups > 10 ? 'danger' : spfAudit.dnsLookups >= 8 ? 'warn' : 'safe'}
            />
            <MetricTile label="Terminating Policy" value={spfAudit.allPolicy} tone="accent" />
          </div>

          {spfAudit.issues.map((issue, i) => (
            <InlineAlert
              key={i}
              tone={issue.severity === 'critical' || issue.severity === 'high' ? 'danger' : issue.severity === 'medium' ? 'warn' : 'info'}
            >
              {issue.message}
            </InlineAlert>
          ))}

          {spfAudit.terms.length > 0 && (
            <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-hairline bg-surface font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 px-3">Term</th>
                      <th className="py-2.5 px-3">DNS Lookup?</th>
                      <th className="py-2.5 px-3">Evaluation Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {spfAudit.terms.map((term, idx) => (
                      <tr key={`${term.raw}-${idx}`}>
                        <td className="py-2.5 px-3 font-mono text-ink whitespace-nowrap">{term.raw}</td>
                        <td className="py-2.5 px-3">
                          <StatusBadge tone={term.countsAsLookup ? 'warn' : 'safe'}>
                            {term.countsAsLookup ? 'Yes (+1)' : 'No (0)'}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 px-3 text-ink-3">{term.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'dmarc' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 space-y-4 rounded-md border border-hairline bg-surface-inset p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <FieldLabel htmlFor="dmarc-p">Domain Policy (p=)</FieldLabel>
                <select
                  id="dmarc-p"
                  value={dmarcCfg.policy}
                  onChange={(e) => setDmarcCfg({ ...dmarcCfg, policy: e.target.value as DmarcConfig['policy'] })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink min-h-[38px]"
                >
                  <option value="none">none (Monitor only)</option>
                  <option value="quarantine">quarantine (Spam folder)</option>
                  <option value="reject">reject (Block delivery)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="dmarc-sp">Subdomain Policy (sp=)</FieldLabel>
                <select
                  id="dmarc-sp"
                  value={dmarcCfg.subdomainPolicy}
                  onChange={(e) => setDmarcCfg({ ...dmarcCfg, subdomainPolicy: e.target.value as DmarcConfig['subdomainPolicy'] })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink min-h-[38px]"
                >
                  <option value="">Inherit p=</option>
                  <option value="none">none</option>
                  <option value="quarantine">quarantine</option>
                  <option value="reject">reject</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <FieldLabel htmlFor="dmarc-pct">Percent (pct=)</FieldLabel>
                <input
                  id="dmarc-pct"
                  type="number"
                  min={0}
                  max={100}
                  value={dmarcCfg.pct}
                  onChange={(e) => setDmarcCfg({ ...dmarcCfg, pct: Number(e.target.value) })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="dmarc-adkim">DKIM Align</FieldLabel>
                <select
                  id="dmarc-adkim"
                  value={dmarcCfg.adkim}
                  onChange={(e) => setDmarcCfg({ ...dmarcCfg, adkim: e.target.value as 'r' | 's' })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink min-h-[38px]"
                >
                  <option value="r">Relaxed (r)</option>
                  <option value="s">Strict (s)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="dmarc-aspf">SPF Align</FieldLabel>
                <select
                  id="dmarc-aspf"
                  value={dmarcCfg.aspf}
                  onChange={(e) => setDmarcCfg({ ...dmarcCfg, aspf: e.target.value as 'r' | 's' })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink min-h-[38px]"
                >
                  <option value="r">Relaxed (r)</option>
                  <option value="s">Strict (s)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <FieldLabel htmlFor="dmarc-rua">Aggregate Reports Email (rua=)</FieldLabel>
              <input
                id="dmarc-rua"
                type="text"
                value={dmarcCfg.rua}
                onChange={(e) => setDmarcCfg({ ...dmarcCfg, rua: e.target.value })}
                placeholder="dmarc@example.com"
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
              />
            </div>

            <div className="space-y-1.5">
              <FieldLabel htmlFor="dmarc-ruf">Forensic Reports Email (ruf= optional)</FieldLabel>
              <input
                id="dmarc-ruf"
                type="text"
                value={dmarcCfg.ruf}
                onChange={(e) => setDmarcCfg({ ...dmarcCfg, ruf: e.target.value })}
                placeholder="forensic@example.com"
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
              />
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <MetricTile
              label="DMARC Enforcement Grade"
              value={dmarcGrade.grade}
              tone={dmarcGrade.grade === 'A' || dmarcGrade.grade === 'B' ? 'safe' : dmarcGrade.grade === 'C' ? 'warn' : 'danger'}
            />

            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  TXT record for _dmarc.yourdomain.com
                </span>
                <CopyButton text={dmarcRecord} />
              </div>
              <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded border border-hairline bg-canvas p-3 font-mono text-xs text-accent-ink">
                {dmarcRecord}
              </pre>
            </div>

            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
              <div className="text-xs font-semibold text-ink">Evaluation Notes</div>
              <ul className="list-disc pl-5 text-xs text-ink-3 space-y-1">
                {dmarcGrade.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {tab === 'mta-sts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 space-y-4 rounded-md border border-hairline bg-surface-inset p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <FieldLabel htmlFor="sts-mode">Mode</FieldLabel>
                <select
                  id="sts-mode"
                  value={stsMode}
                  onChange={(e) => setStsMode(e.target.value as 'testing' | 'enforce')}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink min-h-[38px]"
                >
                  <option value="testing">testing (Report only)</option>
                  <option value="enforce">enforce (Require TLS)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="sts-days">Max Age (days)</FieldLabel>
                <input
                  id="sts-days"
                  type="number"
                  min={1}
                  max={365}
                  value={stsDays}
                  onChange={(e) => setStsDays(e.target.value)}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="sts-mx">Authorized MX Patterns (one per line)</FieldLabel>
              <textarea
                id="sts-mx"
                rows={4}
                value={stsMx}
                onChange={(e) => setStsMx(e.target.value)}
                spellCheck={false}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  /.well-known/mta-sts.txt
                </span>
                <div className="flex gap-2">
                  <CopyButton text={stsPolicy} />
                  <DownloadButton filename="mta-sts.txt" content={stsPolicy} />
                </div>
              </div>
              <pre className="rounded border border-hairline bg-canvas p-3 font-mono text-xs text-ink-2">
                {stsPolicy}
              </pre>
            </div>
            <InlineAlert tone="info" title="DNS Activation Record">
              Host the policy file over HTTPS at <code className="font-mono">https://mta-sts.yourdomain/.well-known/mta-sts.txt</code> and publish <code className="font-mono">_mta-sts TXT &quot;v=STSv1; id=YYYYMMDDHHMM&quot;</code>.
            </InlineAlert>
          </div>
        </div>
      )}
    </div>
  );
};
