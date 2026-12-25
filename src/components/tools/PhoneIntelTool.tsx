import React, { useEffect, useState } from 'react';
import {
  Phone,
  CheckCircle2,
  Globe,
  AlertCircle,
  Layers,
} from 'lucide-react';
import type { CountryCode } from 'libphonenumber-js/max';
import { useEngine } from '../../context/EngineContext';
import { useFileDrop } from '../../context/FileDropContext';
import { enginePhoneIntel } from '../../utils/engineClient';
import {
  analyzePhoneBatch,
  analyzePhoneNumber,
  buildPhoneIntelCsv,
  type PhoneIntelligenceResult,
} from '../../utils/phoneIntelligence';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  EmptyState,
  FieldLabel,
  InlineAlert,
  MetricTile,
  PanelCard,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const COUNTRY_HINTS: Array<{ code: '' | CountryCode; label: string }> = [
  { code: '', label: 'Auto (+ International)' },
  { code: 'US', label: 'United States (+1)' },
  { code: 'CA', label: 'Canada (+1)' },
  { code: 'GB', label: 'United Kingdom (+44)' },
  { code: 'IN', label: 'India (+91)' },
  { code: 'DE', label: 'Germany (+49)' },
  { code: 'FR', label: 'France (+33)' },
  { code: 'AU', label: 'Australia (+61)' },
  { code: 'JP', label: 'Japan (+81)' },
  { code: 'SG', label: 'Singapore (+65)' },
  { code: 'BR', label: 'Brazil (+55)' },
];

export const PhoneIntelTool: React.FC = () => {
  const { connected, engineUrl, token } = useEngine();
  const { consumeForTool } = useFileDrop();
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [phoneInput, setPhoneInput] = useState('+1 415 555 2671');
  const [batchInput, setBatchInput] = useState('+1 415 555 2671\n+44 20 7946 0958\n+91 98200 98200\n+1 800 555 0199');
  const [defaultCountry, setDefaultCountry] = useState<'' | CountryCode>('');
  const [useEngineSync, setUseEngineSync] = useState(false);
  const [engineResults, setEngineResults] = useState<PhoneIntelligenceResult[] | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  useEffect(() => {
    const dropped = consumeForTool('phone-intelligence');
    if (dropped?.text) {
      const cleaned = dropped.text.trim();
      if (cleaned.includes('\n')) {
        setMode('batch');
        setBatchInput(cleaned);
      } else if (cleaned) {
        setMode('single');
        setPhoneInput(cleaned);
      }
    }
  }, [consumeForTool]);

  const dc = defaultCountry || undefined;
  const localSingle = analyzePhoneNumber(phoneInput, dc);
  const localBatch = analyzePhoneBatch(batchInput, dc);
  const activeResults =
    useEngineSync && engineResults
      ? engineResults
      : mode === 'single'
      ? [localSingle]
      : localBatch;

  const verifyViaLocalEngine = async () => {
    if (!connected || !token) return;
    setEngineError(null);
    try {
      const res = await enginePhoneIntel(engineUrl, token, {
        ...(mode === 'single' ? { phone: phoneInput } : { batchText: batchInput }),
        ...(defaultCountry ? { defaultCountry } : {}),
      });
      if (res.mode === 'batch' && res.results) {
        setEngineResults(res.results);
      } else if (res.result) {
        setEngineResults([res.result]);
      }
      setUseEngineSync(true);
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : 'Local Engine request failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Phone Analysis Mode"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setUseEngineSync(false);
            setEngineResults(null);
          }}
          options={[
            { value: 'single', label: 'Single Number' },
            { value: 'batch', label: 'Batch List (up to 25)' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="safe">
            {useEngineSync ? 'Local Engine Verified' : '100% Browser-Native (Zero Network)'}
          </StatusBadge>
          {connected && (
            <button
              type="button"
              onClick={verifyViaLocalEngine}
              className="rounded border border-hairline bg-surface-inset hover:bg-surface-hover px-3 py-1.5 text-xs font-medium text-ink transition-colors cursor-pointer min-h-[36px]"
            >
              Run in Local Engine
            </button>
          )}
          {activeResults.length > 0 && (
            <>
              <DownloadButton
                filename="phone-intelligence.csv"
                content={buildPhoneIntelCsv(activeResults)}
                label="Export CSV"
              />
              <DownloadButton
                filename="phone-intelligence.json"
                jsonData={mode === 'single' ? activeResults[0] : activeResults}
                label="Export JSON"
              />
            </>
          )}
          <ClearAction
            disabled={mode === 'single' ? !phoneInput : !batchInput}
            onConfirmClear={() => {
              if (mode === 'single') setPhoneInput('');
              else setBatchInput('');
              setEngineResults(null);
              setEngineError(null);
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div className="lg:col-span-8 space-y-1.5 min-w-0">
          {mode === 'single' ? (
            <>
              <FieldLabel htmlFor="phone-single-input">Phone Number (E.164 or National Format)</FieldLabel>
              <div className="relative">
                <Phone aria-hidden="true" className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="phone-single-input"
                  type="text"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    setUseEngineSync(false);
                  }}
                  placeholder="+1 415 555 2671"
                  spellCheck={false}
                  className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[44px]"
                />
              </div>
            </>
          ) : (
            <>
              <FieldLabel htmlFor="phone-batch-input">Phone Numbers (One per line, max 25)</FieldLabel>
              <textarea
                id="phone-batch-input"
                rows={4}
                value={batchInput}
                onChange={(e) => {
                  setBatchInput(e.target.value);
                  setUseEngineSync(false);
                }}
                placeholder="+1 415 555 2671&#10;+44 20 7946 0958"
                spellCheck={false}
                className="w-full rounded-md border border-hairline bg-surface-inset p-3 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
            </>
          )}
        </div>

        <div className="lg:col-span-4 space-y-1.5">
          <FieldLabel htmlFor="phone-default-country">Default Region (for numbers without +)</FieldLabel>
          <select
            id="phone-default-country"
            value={defaultCountry}
            onChange={(e) => {
              setDefaultCountry(e.target.value as '' | CountryCode);
              setUseEngineSync(false);
            }}
            className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none min-h-[44px]"
          >
            {COUNTRY_HINTS.map((c) => (
              <option key={c.label} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <InlineAlert tone="info" title="Accuracy, Cost &amp; Data-Sharing Disclosure (Zero External Calls)">
        Cost: $0 · No API keys · No rate limits. Powered entirely on-device (or in your Local Engine) by ITU numbering plan rules (libphonenumber-js/max). Numbers never leave your device. Line type &amp; region reflect original prefix/area-code assignments only—live GPS tracking or Mobile Number Portability (MNP) HLR carrier overrides cannot be inferred from numbering metadata alone.
      </InlineAlert>

      {engineError && (
        <InlineAlert tone="warn" title="Local Engine Notice">
          {engineError}
        </InlineAlert>
      )}

      {mode === 'single' && !phoneInput.trim() && (
        <EmptyState
          icon={<Phone className="w-8 h-8" />}
          title="Enter any national or international phone number"
          description="Validates syntax and numbering ranges offline using libphonenumber-js metadata without sending numbers to external servers."
        />
      )}

      {mode === 'single' && phoneInput.trim() && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Validation Status"
              value={activeResults[0].valid ? 'VALID' : activeResults[0].possible ? 'POSSIBLE ONLY' : 'INVALID'}
              sublabel={activeResults[0].valid ? 'Matches official length & prefix rules' : activeResults[0].error || 'Outside valid numbering range'}
              tone={activeResults[0].valid ? 'safe' : activeResults[0].possible ? 'warn' : 'danger'}
            />
            <MetricTile
              label="Country & Code"
              value={activeResults[0].countryCode ? `${activeResults[0].countryCode} (${activeResults[0].callingCode})` : activeResults[0].callingCode || '—'}
              sublabel={activeResults[0].countryName || 'Country undetermined'}
              tone="default"
            />
            <MetricTile
              label="Line Type"
              value={activeResults[0].lineType}
              sublabel={activeResults[0].lineTypeLabel}
              tone="accent"
            />
            <MetricTile
              label="E.164 Canonical"
              value={activeResults[0].e164 || '—'}
              sublabel={activeResults[0].internationalFormat || 'Not formattable'}
              tone="default"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PanelCard
              title="Standard Formats & Prefix Region"
              subtitle="ITU-T E.164, RFC 3966, and area-code prefix attribution"
              actions={
                activeResults[0].e164 ? (
                  <CopyButton text={activeResults[0].e164} label="Copy E.164" />
                ) : undefined
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  ['E.164', activeResults[0].e164 || '—'],
                  ['International', activeResults[0].internationalFormat || '—'],
                  ['National Format', activeResults[0].nationalFormat || '—'],
                  ['RFC 3966 URI', activeResults[0].rfc3966 || '—'],
                  ['Prefix Region Hint', activeResults[0].regionHint],
                  ['Timezones (Regional)', activeResults[0].timezones.join(', ') || 'Unavailable'],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-md border border-hairline bg-surface-inset p-3 space-y-1 min-w-0">
                    <div className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                      <Globe className="w-3 h-3 shrink-0" />
                      <span>{k}</span>
                    </div>
                    <div className="font-mono text-xs text-ink break-all">{v}</div>
                  </div>
                ))}
              </div>
            </PanelCard>

            <PanelCard title="Carrier Attribution & Safety Caveats" subtitle="Numbering-plan boundaries & portability awareness">
              <div className="space-y-3 text-xs">
                <div className="rounded-md border border-hairline bg-surface-inset p-3.5 space-y-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Carrier / Block Classification</div>
                  <div className="text-ink font-medium leading-relaxed">{activeResults[0].carrierHint}</div>
                </div>
                <div className="rounded-md border border-hairline bg-surface-inset p-3.5 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
                  <p className="text-ink-2 leading-relaxed">{activeResults[0].carrierPortabilityNote}</p>
                </div>
                <div className="rounded-md border border-hairline bg-surface-inset p-3.5 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-safe shrink-0 mt-0.5" />
                  <p className="text-ink-2 leading-relaxed">{activeResults[0].locationDisclaimer}</p>
                </div>
              </div>
            </PanelCard>
          </div>
        </div>
      )}

      {mode === 'batch' && (
        <PanelCard
          title={`Batch Number Evaluation (${activeResults.length} parsed)`}
          subtitle="Processed instantaneously in local memory (up to 25 lines)"
          actions={<Layers className="w-4 h-4 text-ink-muted" />}
        >
          {activeResults.length === 0 ? (
            <p className="text-xs text-ink-muted">Paste one or more phone numbers above to inspect them.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-hairline text-ink-muted font-mono text-[10px] uppercase">
                    <th className="py-2 pr-3">Input</th>
                    <th className="py-2 pr-3">Valid</th>
                    <th className="py-2 pr-3">E.164</th>
                    <th className="py-2 pr-3">Country</th>
                    <th className="py-2 pr-3">Line Type</th>
                    <th className="py-2">Prefix Region Hint</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono">
                  {activeResults.map((r, i) => (
                    <tr key={`${r.input}-${i}`}>
                      <td className="py-2 pr-3 text-ink break-all">{r.input}</td>
                      <td className="py-2 pr-3">
                        <StatusBadge tone={r.valid ? 'safe' : r.possible ? 'warn' : 'danger'}>
                          {r.valid ? 'Valid' : r.possible ? 'Possible' : 'Invalid'}
                        </StatusBadge>
                      </td>
                      <td className="py-2 pr-3 text-ink-2">{r.e164 || '—'}</td>
                      <td className="py-2 pr-3 text-ink-2">{r.countryCode || '—'}</td>
                      <td className="py-2 pr-3 text-ink-2">{r.lineType}</td>
                      <td className="py-2 text-ink-3 font-sans">{r.regionHint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PanelCard>
      )}
    </div>
  );
};
