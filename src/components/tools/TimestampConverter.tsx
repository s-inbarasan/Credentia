import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Calendar, RefreshCw } from 'lucide-react';
import { explainCron, formatRelativeTime } from '../../utils/idAndTime';
import {
  CopyButton,
  FieldLabel,
  InlineAlert,
  MetricTile,
  SegmentedControl,
} from '../ui/WorkbenchUI';

const CRON_PRESETS = [
  { label: 'Every 15 min', value: '*/15 * * * *' },
  { label: 'Hourly', value: '0 * * * *' },
  { label: 'Daily 09:00', value: '0 9 * * *' },
  { label: 'Weekdays 08:30', value: '30 8 * * 1-5' },
  { label: 'Weekly Sun midnight', value: '0 0 * * 0' },
  { label: 'Monthly 1st', value: '0 0 1 * *' },
];

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const TimestampConverter: React.FC = () => {
  const [tab, setTab] = useState<'timestamp' | 'cron'>('timestamp');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [epochInput, setEpochInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [dateInput, setDateInput] = useState(() => toDatetimeLocalValue(Date.now()));
  const [cronInput, setCronInput] = useState('*/15 * * * *');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const parsedEpoch = useMemo(() => {
    const trimmed = epochInput.trim();
    if (!trimmed) return { valid: false as const, error: '' };
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return { valid: false as const, error: 'Enter a valid numeric Unix timestamp in seconds or milliseconds.' };
    }
    const isMs = Math.abs(num) >= 1e11;
    const ms = isMs ? num : num * 1000;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) {
      return { valid: false as const, error: 'Timestamp is out of the valid JavaScript Date range.' };
    }
    return {
      valid: true as const,
      unit: isMs ? 'Milliseconds' : 'Seconds',
      ms,
      seconds: Math.floor(ms / 1000),
      iso: date.toISOString(),
      utc: date.toUTCString(),
      local: date.toLocaleString(),
      relative: formatRelativeTime(ms, nowMs),
    };
  }, [epochInput, nowMs]);

  const parsedDate = useMemo(() => {
    if (!dateInput.trim()) return null;
    const date = new Date(dateInput);
    if (Number.isNaN(date.getTime())) return null;
    const ms = date.getTime();
    return {
      ms,
      seconds: Math.floor(ms / 1000),
      iso: date.toISOString(),
      utc: date.toUTCString(),
      relative: formatRelativeTime(ms, nowMs),
    };
  }, [dateInput, nowMs]);

  const cronInfo = useMemo(() => explainCron(cronInput, new Date(nowMs)), [cronInput, nowMs]);

  const useNow = () => {
    const t = Date.now();
    setNowMs(t);
    setEpochInput(String(Math.floor(t / 1000)));
    setDateInput(toDatetimeLocalValue(t));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Time converter mode"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'timestamp', label: 'Unix Timestamp', icon: <Clock className="w-3.5 h-3.5" /> },
            { value: 'cron', label: 'Cron Explainer', icon: <Calendar className="w-3.5 h-3.5" /> },
          ]}
        />

        <div className="flex items-center gap-2 text-xs text-ink-3">
          <span className="font-mono text-accent-ink tabular-nums">
            Now: {Math.floor(nowMs / 1000)}
          </span>
          <CopyButton text={String(Math.floor(nowMs / 1000))} label="Copy now" />
          <button
            type="button"
            onClick={useNow}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-2.5 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[32px]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync to now</span>
          </button>
        </div>
      </div>

      {tab === 'timestamp' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Epoch -> Date */}
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink">Unix Timestamp to Date</h3>
              <p className="text-xs text-ink-muted">
                Supports both 10-digit seconds and 13-digit milliseconds automatically.
              </p>
            </div>

            <div className="space-y-1.5">
              <FieldLabel htmlFor="epoch-input">Unix Timestamp</FieldLabel>
              <input
                id="epoch-input"
                type="text"
                inputMode="numeric"
                value={epochInput}
                onChange={(e) => setEpochInput(e.target.value)}
                placeholder="e.g. 1766160000"
                className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {!parsedEpoch.valid && parsedEpoch.error && (
              <InlineAlert tone="danger">{parsedEpoch.error}</InlineAlert>
            )}

            {parsedEpoch.valid && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <MetricTile label="Detected unit" value={parsedEpoch.unit} tone="accent" />
                  <MetricTile label="Relative" value={parsedEpoch.relative} />
                </div>

                <div className="space-y-2 rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
                  {[
                    { label: 'ISO 8601 (UTC)', value: parsedEpoch.iso },
                    { label: 'UTC String', value: parsedEpoch.utc },
                    { label: 'Your Local Time', value: parsedEpoch.local },
                    { label: 'Milliseconds', value: String(parsedEpoch.ms) },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-wider text-ink-muted">{row.label}</div>
                        <div className="font-mono text-xs text-ink break-all">{row.value}</div>
                      </div>
                      <CopyButton text={row.value} label="Copy" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Date -> Epoch */}
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink">Date & Time to Unix Timestamp</h3>
              <p className="text-xs text-ink-muted">
                Pick a local date and time to convert into Unix seconds, milliseconds, and UTC.
              </p>
            </div>

            <div className="space-y-1.5">
              <FieldLabel htmlFor="local-date-input">Local Date & Time</FieldLabel>
              <input
                id="local-date-input"
                type="datetime-local"
                step="1"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {parsedDate ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <MetricTile label="Seconds" value={parsedDate.seconds} tone="accent" />
                  <MetricTile label="Relative" value={parsedDate.relative} />
                </div>

                <div className="space-y-2 rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
                  {[
                    { label: 'Unix Seconds', value: String(parsedDate.seconds) },
                    { label: 'Unix Milliseconds', value: String(parsedDate.ms) },
                    { label: 'ISO 8601 (UTC)', value: parsedDate.iso },
                    { label: 'UTC String', value: parsedDate.utc },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-wider text-ink-muted">{row.label}</div>
                        <div className="font-mono text-xs text-ink break-all">{row.value}</div>
                      </div>
                      <CopyButton text={row.value} label="Copy" />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <InlineAlert tone="warn">Select a valid date and time to generate Unix timestamps.</InlineAlert>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
            <div className="space-y-1.5">
              <FieldLabel
                htmlFor="cron-expr-input"
                right={<CopyButton text={cronInput} label="Copy schedule" />}
              >
                5-Field Cron Expression (minute hour day month weekday)
              </FieldLabel>
              <input
                id="cron-expr-input"
                type="text"
                value={cronInput}
                onChange={(e) => setCronInput(e.target.value)}
                spellCheck={false}
                placeholder="*/15 * * * *"
                className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-2.5 font-mono text-base text-accent-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {CRON_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setCronInput(preset.value)}
                  className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised hover:border-strong px-2.5 py-1.5 text-xs text-ink-3 hover:text-ink transition-colors cursor-pointer min-h-[34px]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {!cronInfo.valid ? (
            <InlineAlert tone="danger" title="Invalid cron expression">
              {cronInfo.error}
            </InlineAlert>
          ) : (
            <>
              <InlineAlert tone="safe" title="Schedule summary">
                {cronInfo.summary}
              </InlineAlert>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-lg border border-hairline bg-surface-inset overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-hairline text-xs font-medium text-ink-2">
                    Field Breakdown
                  </div>
                  <div className="divide-y divide-hairline">
                    {cronInfo.fields.map((f) => (
                      <div key={f.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                        <div>
                          <div className="text-ink font-medium">{f.name}</div>
                          <div className="text-ink-muted">{f.description}</div>
                        </div>
                        <code className="rounded bg-surface-raised border border-hairline px-2 py-0.5 font-mono text-accent-ink">
                          {f.value}
                        </code>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-hairline bg-surface-inset overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-hairline text-xs font-medium text-ink-2">
                    Next 5 Scheduled Runs (Local Time)
                  </div>
                  {cronInfo.nextRuns.length > 0 ? (
                    <ol className="divide-y divide-hairline">
                      {cronInfo.nextRuns.map((run, idx) => (
                        <li key={idx} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs font-mono">
                          <span className="text-ink-muted">#{idx + 1}</span>
                          <span className="text-ink">{run}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="px-4 py-6 text-xs text-ink-muted">
                      No matching runs found within the next 12 months.
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
