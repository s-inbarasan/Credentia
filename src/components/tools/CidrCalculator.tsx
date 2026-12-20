import React, { useState, useMemo } from 'react';
import {
  calculateIpv4Subnet,
  isIpInIpv4Subnet,
  splitIpv4Subnet,
  summarizeIpv6Prefix,
} from '../../utils/cidr';
import {
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const IPV4_PRESETS = [
  '192.168.10.0/24',
  '10.20.30.42/22',
  '172.16.0.0/28',
  '203.0.113.0/30',
  '198.51.100.10/31',
];

const IPV6_PRESETS = [
  '2001:db8:abcd::/48',
  'fd00:1234::/64',
  '2001:db8::/32',
];

export const CidrCalculator: React.FC = () => {
  const [family, setFamily] = useState<'ipv4' | 'ipv6'>('ipv4');
  const [cidrInput, setCidrInput] = useState('192.168.10.0/24');
  const [ipv6Input, setIpv6Input] = useState('2001:db8:abcd::/48');
  const [testIp, setTestIp] = useState('192.168.10.42');
  const [splitPrefix, setSplitPrefix] = useState<number>(26);

  const ipv4Result = useMemo(() => calculateIpv4Subnet(cidrInput), [cidrInput]);
  const info = ipv4Result.info;

  const effectiveSplitPrefix = useMemo(() => {
    if (!info) return splitPrefix;
    if (splitPrefix <= info.prefix) return Math.min(32, info.prefix + 2);
    return Math.min(32, splitPrefix);
  }, [info, splitPrefix]);

  const splitResult = useMemo(() => {
    if (!info || info.prefix >= 32) return null;
    return splitIpv4Subnet(info, effectiveSplitPrefix, 64);
  }, [info, effectiveSplitPrefix]);

  const membershipResult = useMemo(() => {
    if (!info || !testIp.trim()) return null;
    return isIpInIpv4Subnet(testIp, cidrInput);
  }, [info, testIp, cidrInput]);

  const ipv6Result = useMemo(() => summarizeIpv6Prefix(ipv6Input), [ipv6Input]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="IP address version"
          value={family}
          onChange={setFamily}
          options={[
            { value: 'ipv4', label: 'IPv4 CIDR & Splitter' },
            { value: 'ipv6', label: 'IPv6 Prefix Summary' },
          ]}
        />
        <span className="text-[11px] font-mono text-ink-muted">
          Bitwise calculation · Strictly offline
        </span>
      </div>

      {family === 'ipv4' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
              Presets:
            </span>
            {IPV4_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCidrInput(preset)}
                className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised hover:border-strong px-2.5 py-1.5 font-mono text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <FieldLabel htmlFor="cidr-ipv4-input">IPv4 CIDR Block</FieldLabel>
            <input
              id="cidr-ipv4-input"
              type="text"
              value={cidrInput}
              onChange={(e) => setCidrInput(e.target.value)}
              spellCheck={false}
              placeholder="e.g. 10.0.0.0/24"
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
            />
          </div>

          {ipv4Result.error && (
            <InlineAlert tone="danger" title="Invalid CIDR block">
              {ipv4Result.error}
            </InlineAlert>
          )}

          {info && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge tone={info.scope.startsWith('Public') ? 'warn' : 'info'}>
                  {info.scope}
                </StatusBadge>
                <div className="flex items-center gap-2">
                  <CopyButton text={JSON.stringify(info, null, 2)} label="Copy JSON" />
                  <DownloadButton
                    filename={`cidr-${info.network}-${info.prefix}.json`}
                    jsonData={{ ...info, splitSubnets: splitResult?.entries || [] }}
                    label="Export"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <MetricTile label="Network Address" value={info.network} sublabel={`/${info.prefix} prefix`} tone="accent" />
                <MetricTile label="Broadcast Address" value={info.broadcast} sublabel={`Wildcard ${info.wildcardMask}`} />
                <MetricTile label="Usable Host Range" value={`${info.firstUsable}`} sublabel={`to ${info.lastUsable}`} tone="safe" />
                <MetricTile
                  label="Usable Hosts"
                  value={info.usableHosts.toLocaleString()}
                  sublabel={`${info.totalAddresses.toLocaleString()} total addresses`}
                />
              </div>

              {/* Binary Mask Visualization */}
              <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-ink-2">Binary Bit Alignment</span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Netmask: {info.netmask}
                  </span>
                </div>
                <div className="space-y-1.5 font-mono text-[11px] sm:text-xs overflow-x-auto">
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4 min-w-0">
                    <span className="text-ink-muted shrink-0 w-20">Input IP</span>
                    <span className="text-ink tracking-wide">{info.ipBinary}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4 min-w-0">
                    <span className="text-ink-muted shrink-0 w-20">Netmask</span>
                    <span className="text-accent-ink tracking-wide">{info.maskBinary}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4 min-w-0">
                    <span className="text-ink-muted shrink-0 w-20">Network</span>
                    <span className="text-safe-ink tracking-wide">{info.networkBinary}</span>
                  </div>
                </div>
              </div>

              {/* IP Membership Checker */}
              <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-3">
                <FieldLabel htmlFor="cidr-membership-ip">Check IP Membership</FieldLabel>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="cidr-membership-ip"
                    type="text"
                    value={testIp}
                    onChange={(e) => setTestIp(e.target.value)}
                    spellCheck={false}
                    placeholder="Enter IPv4 address to test against this subnet…"
                    className="flex-1 rounded-md border border-hairline bg-surface px-3.5 py-2 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[40px]"
                  />
                </div>
                {membershipResult === true && (
                  <InlineAlert tone="safe">
                    <span className="font-mono">{testIp.trim()}</span> falls inside <span className="font-mono">{info.network}/{info.prefix}</span>.
                  </InlineAlert>
                )}
                {membershipResult === false && (
                  <InlineAlert tone="warn">
                    <span className="font-mono">{testIp.trim()}</span> is outside <span className="font-mono">{info.network}/{info.prefix}</span>.
                  </InlineAlert>
                )}
                {testIp.trim() && membershipResult === null && (
                  <InlineAlert tone="danger">Enter a valid dotted-decimal IPv4 address to check membership.</InlineAlert>
                )}
              </div>

              {/* Subnet Splitter */}
              {info.prefix < 32 && (
                <div className="rounded-md border border-hairline bg-surface-inset overflow-hidden">
                  <div className="px-4 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-ink">Subnet Splitter</h3>
                      <p className="text-[11px] text-ink-muted">
                        Divide {info.network}/{info.prefix} into smaller child blocks
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="cidr-split-select" className="text-xs text-ink-3">
                        Child prefix:
                      </label>
                      <select
                        id="cidr-split-select"
                        value={effectiveSplitPrefix}
                        onChange={(e) => setSplitPrefix(Number(e.target.value))}
                        className="rounded-md border border-strong bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none min-h-[34px]"
                      >
                        {Array.from({ length: 32 - info.prefix }, (_, idx) => info.prefix + 1 + idx).map((p) => (
                          <option key={p} value={p}>
                            /{p} ({Math.pow(2, p - info.prefix).toLocaleString()} subnets)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {splitResult && (
                    <div className="overflow-x-auto max-h-72">
                      <table className="w-full text-left text-xs border-collapse font-mono">
                        <thead className="sticky top-0 bg-surface border-b border-hairline text-[11px] uppercase tracking-wider text-ink-muted">
                          <tr>
                            <th className="py-2.5 px-4 font-medium">CIDR Block</th>
                            <th className="py-2.5 px-4 font-medium">Usable Range</th>
                            <th className="py-2.5 px-4 font-medium">Broadcast</th>
                            <th className="py-2.5 px-4 font-medium text-right">Hosts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {splitResult.entries.map((entry) => (
                            <tr key={entry.cidr} className="hover:bg-surface-raised/60">
                              <td className="py-2 px-4 text-accent-ink whitespace-nowrap">{entry.cidr}</td>
                              <td className="py-2 px-4 text-ink-2 whitespace-nowrap">
                                {entry.firstUsable} – {entry.lastUsable}
                              </td>
                              <td className="py-2 px-4 text-ink-muted whitespace-nowrap">{entry.broadcast}</td>
                              <td className="py-2 px-4 text-ink text-right tabular-nums">
                                {entry.usableHosts.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {splitResult.truncated && (
                        <div className="px-4 py-2 text-[11px] text-ink-muted border-t border-hairline bg-surface">
                          Showing first 64 of {splitResult.totalSubnets.toLocaleString()} child subnets.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
              Presets:
            </span>
            {IPV6_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setIpv6Input(preset)}
                className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised hover:border-strong px-2.5 py-1.5 font-mono text-xs text-ink-2 transition-colors cursor-pointer min-h-[34px]"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <FieldLabel htmlFor="cidr-ipv6-input">IPv6 Prefix</FieldLabel>
            <input
              id="cidr-ipv6-input"
              type="text"
              value={ipv6Input}
              onChange={(e) => setIpv6Input(e.target.value)}
              spellCheck={false}
              placeholder="e.g. 2001:db8::/32"
              className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
            />
          </div>

          {ipv6Result.error && <InlineAlert tone="danger">{ipv6Result.error}</InlineAlert>}

          {ipv6Result.summary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <MetricTile label="Prefix Scope" value={ipv6Result.summary.scope} tone="accent" />
              <MetricTile label="Host Bits" value={`${ipv6Result.summary.hostBits} bits`} sublabel={`/${ipv6Result.summary.normalizedPrefix} network prefix`} />
              <MetricTile label="Total Addresses" value={ipv6Result.summary.totalAddressesLabel} />
              <MetricTile label="/64 Subnets Available" value={ipv6Result.summary.slash64SubnetsLabel} tone="safe" />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
