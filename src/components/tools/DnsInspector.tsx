import React, { useState, useRef } from 'react';
import { Globe, RefreshCw } from 'lucide-react';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  EmptyState,
  FieldLabel,
  InlineAlert,
  SkeletonBlock,
  StatusBadge,
} from '../ui/WorkbenchUI';

interface DnsRecord {
  name: string;
  type: number;
  typeName: string;
  TTL: number;
  data: string;
}

const TYPE_MAP: Record<number, string> = {
  1: 'A',
  2: 'NS',
  5: 'CNAME',
  6: 'SOA',
  12: 'PTR',
  15: 'MX',
  16: 'TXT',
  28: 'AAAA',
  33: 'SRV',
  43: 'DS',
  48: 'DNSKEY',
  257: 'CAA',
};

const RECORD_TYPES = ['A', 'AAAA', 'TXT', 'MX', 'NS', 'CAA', 'CNAME', 'SOA'];

function evaluateSpf(spf: string | null): { status: 'safe' | 'warn' | 'danger'; label: string; note: string } {
  if (!spf) {
    return { status: 'danger', label: 'Missing', note: 'No v=spf1 record published. Receivers cannot verify authorized sending hosts.' };
  }
  if (/\s\+all\b/i.test(spf)) {
    return { status: 'danger', label: 'Permissive (+all)', note: 'SPF uses "+all", allowing any server on the internet to spoof this domain.' };
  }
  if (/\s-all\b/i.test(spf)) {
    return { status: 'safe', label: 'Hard fail (-all)', note: 'Strict policy rejects mail from unauthorized sender IPs.' };
  }
  if (/\s~all\b/i.test(spf)) {
    return { status: 'warn', label: 'Soft fail (~all)', note: 'Marks unauthorized senders as suspicious without outright rejection.' };
  }
  return { status: 'warn', label: 'Neutral (?all)', note: 'Record present but does not enforce strict rejection for unauthorized mail.' };
}

function evaluateDmarc(dmarc: string | null): { status: 'safe' | 'warn' | 'danger'; label: string; note: string } {
  if (!dmarc) {
    return { status: 'danger', label: 'Missing', note: 'No _dmarc TXT policy found. Spoofed messages lack domain alignment rules.' };
  }
  const policyMatch = dmarc.match(/\bp=([a-z]+)/i);
  const policy = policyMatch ? policyMatch[1].toLowerCase() : 'none';
  if (policy === 'reject') {
    return { status: 'safe', label: 'Enforced (reject)', note: 'Strongest policy — unauthenticated spoofs are instructed to be dropped.' };
  }
  if (policy === 'quarantine') {
    return { status: 'warn', label: 'Quarantine', note: 'Failing mail is routed to spam/quarantine rather than outright rejected.' };
  }
  return { status: 'warn', label: 'Monitoring (none)', note: 'Collects reports only; does not block spoofed email delivery yet.' };
}

export const DnsInspector: React.FC = () => {
  const [domain, setDomain] = useState('cloudflare.com');
  const [selectedType, setSelectedType] = useState('TXT');
  const [records, setRecords] = useState<DnsRecord[] | null>(null);
  const [lastDomain, setLastDomain] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [spfRecord, setSpfRecord] = useState<string | null>(null);
  const [dmarcRecord, setDmarcRecord] = useState<string | null>(null);
  const [caaRecords, setCaaRecords] = useState<string[]>([]);

  const abortRef = useRef<AbortController | null>(null);

  const queryDns = async (type = selectedType, e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .split(':')[0]
      .replace(/\.+$/, '');

    if (!clean) {
      setError('Enter a valid domain name (e.g. cloudflare.com).');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSelectedType(type);
    setIsLoading(true);
    setError(null);

    try {
      // Run primary query + security posture checks in parallel
      const [mainSettled, txtSettled, dmarcSettled, caaSettled] = await Promise.allSettled([
        fetch(`/api/dns?name=${encodeURIComponent(clean)}&type=${encodeURIComponent(type)}`, { signal: controller.signal }),
        fetch(`/api/dns?name=${encodeURIComponent(clean)}&type=TXT`, { signal: controller.signal }),
        fetch(`/api/dns?name=${encodeURIComponent(`_dmarc.${clean}`)}&type=TXT`, { signal: controller.signal }),
        fetch(`/api/dns?name=${encodeURIComponent(clean)}&type=CAA`, { signal: controller.signal }),
      ]);

      if (mainSettled.status !== 'fulfilled') {
        if ((mainSettled.reason as { name?: string })?.name === 'AbortError') return;
        throw new Error('Failed to reach DNS resolver proxy.');
      }

      const mainRes = mainSettled.value;
      const mainData = await mainRes.json();
      if (!mainRes.ok) {
        throw new Error(mainData.error || `DNS query failed (HTTP ${mainRes.status}).`);
      }

      const parsedMain: DnsRecord[] = (mainData.Answer || []).map(
        (ans: { name: string; type: number; TTL: number; data: string }) => ({
          name: ans.name,
          type: ans.type,
          typeName: TYPE_MAP[ans.type] || `TYPE${ans.type}`,
          TTL: ans.TTL,
          data: ans.data,
        })
      );

      let foundSpf: string | null = null;
      if (txtSettled.status === 'fulfilled' && txtSettled.value.ok) {
        const txtData = await txtSettled.value.json();
        const txtAnswers: string[] = (txtData.Answer || []).map((a: { data: string }) => a.data || '');
        foundSpf = txtAnswers.find((t) => t.toLowerCase().includes('v=spf1')) || null;
      }

      let foundDmarc: string | null = null;
      if (dmarcSettled.status === 'fulfilled' && dmarcSettled.value.ok) {
        const dmarcData = await dmarcSettled.value.json();
        const dmarcAnswers: string[] = (dmarcData.Answer || []).map((a: { data: string }) => a.data || '');
        foundDmarc = dmarcAnswers.find((t) => t.toLowerCase().includes('v=dmarc1')) || null;
      }

      let foundCaa: string[] = [];
      if (caaSettled.status === 'fulfilled' && caaSettled.value.ok) {
        const caaData = await caaSettled.value.json();
        foundCaa = (caaData.Answer || []).map((a: { data: string }) => a.data || '');
      }

      setLastDomain(clean);
      setRecords(parsedMain);
      setSpfRecord(foundSpf ? foundSpf.replace(/^"|"$/g, '') : null);
      setDmarcRecord(foundDmarc ? foundDmarc.replace(/^"|"$/g, '') : null);
      setCaaRecords(foundCaa);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setError((err as Error)?.message || 'DNS lookup failed.');
      setRecords(null);
    } finally {
      setIsLoading(false);
    }
  };

  const spfEval = evaluateSpf(spfRecord);
  const dmarcEval = evaluateDmarc(dmarcRecord);

  const exportPayload = records
    ? {
        domain: lastDomain,
        recordType: selectedType,
        auditedAt: new Date().toISOString(),
        emailSecurity: {
          spf: { record: spfRecord, ...spfEval },
          dmarc: { record: dmarcRecord, ...dmarcEval },
          caaRecords,
        },
        records,
      }
    : undefined;

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => queryDns(selectedType, e)} className="space-y-3">
        <FieldLabel
          htmlFor="dns-domain-input"
          right={
            records && (
              <ClearAction
                onConfirmClear={() => {
                  setRecords(null);
                  setSpfRecord(null);
                  setDmarcRecord(null);
                  setCaaRecords([]);
                  setError(null);
                }}
                label="Clear results"
              />
            )
          }
        >
          Target Domain Name
        </FieldLabel>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="dns-domain-input"
            type="text"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="example.com"
            className="flex-1 rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
          />
          <button
            type="submit"
            disabled={isLoading || !domain.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-accent px-5 py-2.5 text-xs font-semibold text-on-accent hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50 min-h-[42px] shrink-0"
          >
            {isLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
            <span>Resolve DNS</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="DNS record type">
          {RECORD_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => queryDns(t)}
              className={`px-3 py-1.5 rounded-md font-mono text-xs border transition-colors cursor-pointer min-h-[34px] ${
                selectedType === t
                  ? 'bg-surface-hover border-accent-border text-accent-ink font-semibold'
                  : 'bg-surface-inset border-hairline text-ink-muted hover:text-ink hover:border-strong'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <InlineAlert tone="danger" title="DNS resolution failed">
          {error}
        </InlineAlert>
      )}

      {isLoading && (
        <div className="space-y-3" aria-busy="true">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <SkeletonBlock className="h-24" />
            <SkeletonBlock className="h-24" />
            <SkeletonBlock className="h-24" />
          </div>
          <SkeletonBlock className="h-44" />
        </div>
      )}

      {!isLoading && records !== null && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
            <p className="text-xs font-mono text-ink-3">
              Domain: <span className="text-ink font-semibold">{lastDomain}</span> · Query: {selectedType} · Resolver: Cloudflare DoH
            </p>
            <div className="flex items-center gap-2">
              <CopyButton text={JSON.stringify(exportPayload, null, 2)} label="Copy JSON" />
              <DownloadButton filename={`dns-${lastDomain}-${selectedType}.json`} jsonData={exportPayload} label="Export" />
            </div>
          </div>

          {/* Email & CA Security Checks */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">SPF (RFC 7208)</span>
                <StatusBadge tone={spfEval.status}>{spfEval.label}</StatusBadge>
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed">{spfEval.note}</p>
              {spfRecord && (
                <div className="rounded bg-surface border border-hairline p-2 font-mono text-[11px] text-ink-2 break-all select-all">
                  {spfRecord}
                </div>
              )}
            </div>

            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">DMARC (RFC 7489)</span>
                <StatusBadge tone={dmarcEval.status}>{dmarcEval.label}</StatusBadge>
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed">{dmarcEval.note}</p>
              {dmarcRecord && (
                <div className="rounded bg-surface border border-hairline p-2 font-mono text-[11px] text-ink-2 break-all select-all">
                  {dmarcRecord}
                </div>
              )}
            </div>

            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">CAA (RFC 8659)</span>
                <StatusBadge tone={caaRecords.length > 0 ? 'safe' : 'neutral'}>
                  {caaRecords.length > 0 ? `${caaRecords.length} record${caaRecords.length > 1 ? 's' : ''}` : 'Open'}
                </StatusBadge>
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed">
                {caaRecords.length > 0
                  ? 'Restricts which Certificate Authorities may issue TLS certificates for this domain.'
                  : 'No CAA records published. Any publicly trusted CA can issue certificates if domain control is verified.'}
              </p>
              {caaRecords.length > 0 && (
                <div className="rounded bg-surface border border-hairline p-2 font-mono text-[11px] text-ink-2 break-all space-y-1">
                  {caaRecords.slice(0, 3).map((rec, i) => (
                    <div key={i}>{rec}</div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Records Table */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-mono uppercase tracking-wider text-ink-3">
              {selectedType} Answer Section ({records.length})
            </h3>
            {records.length > 0 ? (
              <div className="rounded-md border border-hairline overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-surface-raised text-ink-muted border-b border-hairline">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Name</th>
                      <th className="py-2.5 px-3 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium">TTL</th>
                      <th className="py-2.5 px-3 font-medium">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline bg-surface-inset">
                    {records.map((rec, i) => (
                      <tr key={i} className="hover:bg-surface">
                        <td className="py-2.5 px-3 text-ink-3 whitespace-nowrap">{rec.name}</td>
                        <td className="py-2.5 px-3 text-accent-ink font-medium whitespace-nowrap">{rec.typeName}</td>
                        <td className="py-2.5 px-3 text-ink-muted tabular-nums whitespace-nowrap">{rec.TTL}s</td>
                        <td className="py-2.5 px-3 text-ink break-all select-all">{rec.data}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={<Globe className="w-5 h-5" />}
                title={`No ${selectedType} records returned`}
                description={`Cloudflare DoH returned an empty answer section for ${lastDomain} (${selectedType}). Try another record type above.`}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
