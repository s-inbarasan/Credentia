import React, { useEffect, useMemo, useState } from 'react';
import { useFileDrop } from '../../context/FileDropContext';
import {
  defangFreeText,
  extractIocs,
  formatIocsCsv,
  formatIocsStixBundle,
  refangText,
  type IocType,
} from '../../utils/ioc';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const SAMPLE_REPORT = `Observed beaconing from 203.0.113.45 and 198[.]51[.]100[.]22 toward hxxps://cdn-update[.]bad-actor[.]example/payload.bin
Sender: billing[@]spoofed-vendor[.]example
Hash (SHA-256): e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
Hash (MD5): d41d8cd98f00b204e9800998ecf8427e
Tracked flaws: CVE-2024-3094, CVE-2021-44228
Techniques: T1059.001, T1071.001
Wallet: bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4`;

export const IocExtractor: React.FC = () => {
  const [input, setInput] = useState(SAMPLE_REPORT);
  const [mode, setMode] = useState<'extract' | 'defang' | 'refang'>('extract');
  const { consumeForTool } = useFileDrop();
  const [typeFilter, setTypeFilter] = useState<'all' | IocType>('all');

  useEffect(() => {
    const dropped = consumeForTool('ioc-extractor');
    if (!dropped) return;
    if (dropped.text !== undefined) {
      setInput(dropped.text);
    } else if (dropped.file) {
      dropped.file.text().then((t) => setInput(t)).catch(() => {});
    }
  }, [consumeForTool]);

  const report = useMemo(() => extractIocs(input), [input]);
  const transformedText = useMemo(
    () => (mode === 'defang' ? defangFreeText(input) : mode === 'refang' ? refangText(input) : ''),
    [input, mode]
  );

  const visibleItems = useMemo(
    () =>
      typeFilter === 'all'
        ? report.items
        : report.items.filter((i) => i.type === typeFilter),
    [report.items, typeFilter]
  );

  const csvContent = useMemo(() => formatIocsCsv(visibleItems), [visibleItems]);
  const stixJson = useMemo(() => formatIocsStixBundle(visibleItems), [visibleItems]);
  const activeTypes = (Object.keys(report.counts) as IocType[]).filter((t) => report.counts[t] > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="IOC tool mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'extract', label: 'Bulk Extractor' },
            { value: 'defang', label: 'Defang Text' },
            { value: 'refang', label: 'Refang Text' },
          ]}
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setInput(SAMPLE_REPORT)}
            className="rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs text-ink cursor-pointer min-h-[34px]"
          >
            Load sample report
          </button>
          <ClearAction onConfirmClear={() => setInput('')} disabled={!input} />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel htmlFor="ioc-input">Incident Notes, Alert Text, or Mixed Logs</FieldLabel>
        <textarea
          id="ioc-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={7}
          spellCheck={false}
          placeholder="Paste raw threat reports, email logs, or defanged indicators…"
          className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      </div>

      {mode !== 'extract' ? (
        <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">
              {mode === 'defang' ? 'Defanged Output (safe for tickets & reports)' : 'Refanged Output (normalized indicators)'}
            </span>
            <CopyButton text={transformedText} />
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded border border-hairline bg-canvas p-3 font-mono text-xs text-ink-2">
            {transformedText || '(empty)'}
          </pre>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Unique IOCs" value={report.totalUnique} tone="accent" />
            <MetricTile label="Network (IP/URL/Domain)" value={report.counts.ipv4 + report.counts.ipv6 + report.counts.url + report.counts.domain} />
            <MetricTile label="File Hashes" value={report.counts.md5 + report.counts.sha1 + report.counts.sha256 + report.counts.sha512} />
            <MetricTile label="CVEs & ATT&CK" value={report.counts.cve + report.counts.mitre} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={typeFilter === 'all'}
                onClick={() => setTypeFilter('all')}
                className={`rounded border px-2.5 py-1.5 font-mono text-[11px] cursor-pointer min-h-[32px] ${
                  typeFilter === 'all'
                    ? 'border-accent-border bg-accent-soft text-accent-ink'
                    : 'border-hairline bg-surface-inset text-ink-muted hover:text-ink'
                }`}
              >
                ALL ({report.totalUnique})
              </button>
              {activeTypes.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={typeFilter === t}
                  onClick={() => setTypeFilter(t)}
                  className={`rounded border px-2.5 py-1.5 font-mono text-[11px] uppercase cursor-pointer min-h-[32px] ${
                    typeFilter === t
                      ? 'border-accent-border bg-accent-soft text-accent-ink'
                      : 'border-hairline bg-surface-inset text-ink-muted hover:text-ink'
                  }`}
                >
                  {t} ({report.counts[t]})
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <DownloadButton filename="iocs.csv" content={csvContent} mimeType="text/csv" label="Export CSV" disabled={visibleItems.length === 0} />
              <DownloadButton filename="iocs-stix.json" jsonData={stixJson} label="STIX 2.1 JSON" disabled={visibleItems.length === 0} />
            </div>
          </div>

          <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-hairline bg-surface font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Defanged Indicator</th>
                    <th className="py-2.5 px-3 text-right">Count</th>
                    <th className="py-2.5 px-3 text-right">Copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {visibleItems.map((item) => (
                    <tr key={`${item.type}:${item.value}`}>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusBadge tone={item.type === 'cve' || item.type === 'mitre' ? 'warn' : 'info'}>
                          {item.type}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-ink break-all">{item.defanged}</td>
                      <td className="py-2.5 px-3 font-mono text-right text-ink-3 tabular-nums">{item.count}</td>
                      <td className="py-2.5 px-3 text-right">
                        <CopyButton text={item.defanged} label="Copy" />
                      </td>
                    </tr>
                  ))}
                  {visibleItems.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 px-3 text-center text-ink-muted">
                        No indicators detected in the current input.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
