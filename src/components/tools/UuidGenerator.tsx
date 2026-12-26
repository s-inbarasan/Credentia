import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { generateNanoId, generateUuidV4, generateUuidV7 } from '../../utils/idAndTime';
import {
  CopyButton,
  DownloadButton,
  FieldLabel,
  MetricTile,
  SegmentedControl,
} from '../ui/WorkbenchUI';

type IdMode = 'uuid-v4' | 'uuid-v7' | 'nanoid';

export const UuidGenerator: React.FC = () => {
  const [mode, setMode] = useState<IdMode>('uuid-v4');
  const [count, setCount] = useState(5);
  const [uppercase, setUppercase] = useState(false);
  const [stripHyphens, setStripHyphens] = useState(false);
  const [wrapper, setWrapper] = useState<'plain' | 'braces' | 'urn'>('plain');
  const [nanoLen, setNanoLen] = useState(21);
  const [seed, setSeed] = useState(0);

  const ids = useMemo(() => {
    void seed;
    const total = Math.max(1, Math.min(100, count));
    const list: string[] = [];
    for (let i = 0; i < total; i++) {
      let id =
        mode === 'uuid-v4'
          ? generateUuidV4()
          : mode === 'uuid-v7'
            ? generateUuidV7(Date.now() + i)
            : generateNanoId(nanoLen);
      if (mode !== 'nanoid' && stripHyphens) id = id.replace(/-/g, '');
      if (mode !== 'nanoid' && wrapper === 'braces') id = `{${id}}`;
      if (mode !== 'nanoid' && wrapper === 'urn') id = `urn:uuid:${id}`;
      if (uppercase) id = id.toUpperCase();
      list.push(id);
    }
    return list;
  }, [mode, count, uppercase, stripHyphens, wrapper, nanoLen, seed]);

  const joined = ids.join('\n');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="ID format"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'uuid-v4', label: 'UUID v4 (Random)' },
            { value: 'uuid-v7', label: 'UUID v7 (Sortable)' },
            { value: 'nanoid', label: 'Short ID (NanoID)' },
          ]}
        />
        <button
          type="button"
          onClick={() => setSeed((s) => s + 1)}
          className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-4 py-2 cursor-pointer min-h-[40px]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Generate new batch</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-md border border-hairline bg-surface-inset p-4 items-end">
        <div className="space-y-1.5">
          <FieldLabel htmlFor="uuid-count">How many? (1–100)</FieldLabel>
          <input
            id="uuid-count"
            type="number"
            min={1}
            max={100}
            value={count}
            onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
            className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
          />
        </div>
        {mode === 'nanoid' ? (
          <div className="space-y-1.5">
            <FieldLabel htmlFor="nanoid-len">Length (8–64)</FieldLabel>
            <input
              id="nanoid-len"
              type="number"
              min={8}
              max={64}
              value={nanoLen}
              onChange={(e) => setNanoLen(Math.max(8, Math.min(64, Number(e.target.value) || 21)))}
              className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px]"
            />
          </div>
        ) : (
          <div className="space-y-1.5">
            <FieldLabel htmlFor="uuid-wrap">Format</FieldLabel>
            <select
              id="uuid-wrap"
              value={wrapper}
              onChange={(e) => setWrapper(e.target.value as 'plain' | 'braces' | 'urn')}
              className="w-full rounded border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink min-h-[38px] cursor-pointer"
            >
              <option value="plain">Plain UUID</option>
              <option value="braces">{'{Braced}'}</option>
              <option value="urn">urn:uuid:…</option>
            </select>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-1.5">
          {mode !== 'nanoid' && (
            <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stripHyphens}
                onChange={(e) => setStripHyphens(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>No hyphens</span>
            </label>
          )}
          <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
            <input
              type="checkbox"
              checked={uppercase}
              onChange={(e) => setUppercase(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Uppercase</span>
          </label>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <CopyButton text={joined} label="Copy all" />
          <DownloadButton filename={`${mode}-ids.txt`} content={joined} label="TXT" />
          <DownloadButton filename={`${mode}-ids.json`} jsonData={ids} label="JSON" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile
          label="Type"
          value={mode === 'uuid-v4' ? 'Random UUID v4' : mode === 'uuid-v7' ? 'Time-ordered UUID v7' : 'URL-safe Short ID'}
          tone="accent"
        />
        <MetricTile label="Entropy Source" value="Web Crypto CSPRNG" tone="safe" />
        <MetricTile label="Generated" value={`${ids.length} ID${ids.length === 1 ? '' : 's'}`} />
      </div>

      <div className="rounded-md border border-hairline bg-surface-inset divide-y divide-hairline">
        {ids.map((id, idx) => (
          <div key={`${id}-${idx}`} className="px-4 py-2.5 flex items-center justify-between gap-3">
            <span className="font-mono text-xs sm:text-sm text-ink break-all">{id}</span>
            <CopyButton text={id} />
          </div>
        ))}
      </div>
    </div>
  );
};
