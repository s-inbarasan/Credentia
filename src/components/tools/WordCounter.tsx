import React, { useEffect, useMemo, useState } from 'react';
import { analyzeText } from '../../utils/textTools';
import { formatBytes } from '../../utils/fileDetect';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  EmptyState,
  FieldLabel,
  MetricTile,
} from '../ui/WorkbenchUI';
import { FileText } from 'lucide-react';

const SAMPLE_TEXT = `Credentia processes your text directly inside your browser. No documents, notes, or drafts leave your device.

Use this tool to check word counts, character lengths, reading time, paragraph structure, and your most repeated words before publishing or sharing.`;

export const WordCounter: React.FC = () => {
  const { consumeForTool } = useFileDrop();
  const [text, setText] = useState(SAMPLE_TEXT);

  useEffect(() => {
    const dropped = consumeForTool('word-counter');
    if (dropped) {
      if (dropped.text !== undefined) {
        setText(dropped.text);
      } else if (dropped.file) {
        dropped.file.text().then((t) => setText(t)).catch(() => {});
      }
    }
  }, [consumeForTool]);

  const stats = useMemo(() => analyzeText(text), [text]);
  const maxKeywordCount = stats.topKeywords[0]?.count || 1;

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((t) => setText(t)).catch(() => {});
    e.target.value = '';
  };

  const summaryText = `Words: ${stats.words}\nCharacters: ${stats.characters}\nCharacters (no spaces): ${stats.charactersNoSpaces}\nSentences: ${stats.sentences}\nParagraphs: ${stats.paragraphs}\nLines: ${stats.lines}\nSize: ${formatBytes(stats.bytes)}\nReading time: ~${stats.readingTimeMin} min\nSpeaking time: ~${stats.speakingTimeMin} min`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="rounded-md border border-hairline bg-surface-inset hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink cursor-pointer min-h-[34px] inline-flex items-center">
            <span>Open text file</span>
            <input
              type="file"
              accept=".txt,.md,.csv,.log,.json,text/*"
              onChange={handleUpload}
              className="sr-only"
            />
          </label>
          <CopyButton text={summaryText} label="Copy stats" />
        </div>
        <ClearAction onConfirmClear={() => setText('')} disabled={!text} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricTile label="Words" value={stats.words.toLocaleString()} tone="accent" />
        <MetricTile label="Characters" value={stats.characters.toLocaleString()} />
        <MetricTile label="No spaces" value={stats.charactersNoSpaces.toLocaleString()} />
        <MetricTile label="Size (UTF-8)" value={formatBytes(stats.bytes)} />
        <MetricTile label="Sentences" value={stats.sentences.toLocaleString()} />
        <MetricTile label="Paragraphs" value={stats.paragraphs.toLocaleString()} />
        <MetricTile label="Read time" value={`${stats.readingTimeMin} min`} sublabel="~220 words/min" />
        <MetricTile label="Speak time" value={`${stats.speakingTimeMin} min`} sublabel="~130 words/min" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-1.5">
          <FieldLabel htmlFor="word-counter-input">Your Text</FieldLabel>
          <textarea
            id="word-counter-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={13}
            placeholder="Paste, type, or open any text document to count words, sentences, and reading time…"
            className="w-full rounded-md border border-hairline bg-surface-inset px-3.5 py-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none leading-relaxed"
          />
        </div>

        <div className="space-y-1.5">
          <FieldLabel>Top Repeated Words</FieldLabel>
          <div className="rounded-md border border-hairline bg-surface-inset p-4 min-h-[260px]">
            {stats.topKeywords.length === 0 ? (
              <EmptyState
                icon={<FileText className="w-4 h-4" />}
                title="No keywords yet"
                description="Enter text with words of 3 or more characters to see frequency breakdown."
                className="border-0 bg-transparent py-8 px-2"
              />
            ) : (
              <ul className="space-y-3">
                {stats.topKeywords.map((kw) => {
                  const pct = Math.max(8, Math.round((kw.count / maxKeywordCount) * 100));
                  return (
                    <li key={kw.word} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-ink truncate">{kw.word}</span>
                        <span className="font-mono text-ink-muted tabular-nums">{kw.count}×</span>
                      </div>
                      <div className="h-1.5 w-full rounded bg-surface-hover overflow-hidden">
                        <div
                          className="h-full rounded bg-accent"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
