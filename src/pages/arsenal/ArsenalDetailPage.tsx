import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Link2,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  getArsenalCategoryById,
  getArsenalToolBySlug,
} from '../../data/arsenalRegistry';
import { navigate } from '../../utils/router';
import { copyToClipboard } from '../../utils/download';
import { ArsenalLogo } from '../../components/arsenal/ArsenalLogo';
import { ENGINE_STATE_META, EngineToolPanel } from '../../components/arsenal/EngineToolPanel';
import { OsintgramWorkspace } from '../../components/arsenal/OsintgramWorkspace';
import { useEngine } from '../../context/EngineContext';
import {
  BackButton,
  CopyButton,
  InlineAlert,
  StatusBadge,
} from '../../components/ui/WorkbenchUI';

interface ArsenalDetailPageProps {
  slug: string;
}

const UNSAFE_SHELL_CHARS = /[;&|`$<>(){}\\\n\r]/;

export const ArsenalDetailPage: React.FC<ArsenalDetailPageProps> = ({ slug }) => {
  const tool = getArsenalToolBySlug(slug);
  const { connected, toolsById } = useEngine();
  const engineStatus = tool ? toolsById[tool.slug] : undefined;
  const [target, setTarget] = useState('');
  const [authorized, setAuthorized] = useState(false);

  const sanitizedCheck = useMemo(() => {
    const trimmed = target.trim();
    if (!trimmed) return { valid: false, reason: 'Enter a single authorized hostname, IP, or URL.' };
    if (UNSAFE_SHELL_CHARS.test(trimmed) || /\s/.test(trimmed)) {
      return { valid: false, reason: 'Spaces and shell metacharacters are blocked for safety.' };
    }
    if (trimmed.length > 253) {
      return { valid: false, reason: 'Target value is too long.' };
    }
    return { valid: true, value: trimmed };
  }, [target]);

  if (!tool) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 space-y-4">
        <BackButton fallback="/arsenal" label="Back to Arsenal" />
        <h1 className="text-2xl font-semibold text-ink">Project not found</h1>
        <p className="text-sm text-ink-3">No verified project matches &ldquo;{slug}&rdquo;.</p>
      </div>
    );
  }

  const category = getArsenalCategoryById(tool.category);
  const builtCommand =
    tool.safeCommandTemplate && sanitizedCheck.valid && authorized
      ? tool.safeCommandTemplate.replace('{{TARGET}}', sanitizedCheck.value!)
      : '';

  const handleShare = async () => {
    const ok = await copyToClipboard(`${window.location.origin}/arsenal/${tool.slug}`);
    if (ok) toast.success(`Copied link to ${tool.name} guide`);
  };

  return (
    <div className="fluid-container max-w-[1100px] py-8 lg:py-14 space-y-8">
      {/* Header */}
      <header className="space-y-5 border-b border-hairline pb-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <BackButton fallback="/arsenal" label="Back" />
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
              <button type="button" onClick={() => navigate('/arsenal')} className="hover:text-ink cursor-pointer">
                Security Arsenal
              </button>
              {category && (
                <>
                  <span>/</span>
                  <span className="hidden sm:inline">{category.shortLabel}</span>
                </>
              )}
              <span>/</span>
              <span className="text-ink">{tool.name}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong px-3 py-1.5 text-xs text-ink-2 hover:text-ink cursor-pointer min-h-[38px]"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <ArsenalLogo tool={tool} size="lg" />
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="fluid-page-title font-semibold text-ink">{tool.name}</h1>
              {tool.emerging2027 && <StatusBadge tone="danger">2027 Landscape</StatusBadge>}
              <StatusBadge tone="neutral">{tool.license}</StatusBadge>
              {connected && engineStatus ? (
                <StatusBadge tone={ENGINE_STATE_META[engineStatus.state].tone}>
                  Engine: {ENGINE_STATE_META[engineStatus.state].label}
                </StatusBadge>
              ) : (
                <StatusBadge tone="info">External Runtime</StatusBadge>
              )}
            </div>
            <p className="text-sm text-ink-3 leading-relaxed">{tool.description}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono text-ink-muted pt-1">
              <a
                href={tool.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-accent-ink hover:underline"
              >
                <span>{tool.repoSlug}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <span>★ {tool.starsLabel}</span>
              <span>Active: {tool.lastActivity}</span>
              <span>{tool.platforms.join(' / ')}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={tool.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold px-4 py-2 min-h-[38px]"
          >
            <span>Official Repository</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          {tool.websiteUrl && (
            <a
              href={tool.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface hover:bg-surface-raised text-ink text-xs font-medium px-3.5 py-2 min-h-[38px]"
            >
              <span>Documentation</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {tool.pairedBrowserToolId && tool.pairedBrowserToolLabel && (
            <button
              type="button"
              onClick={() => navigate(`/tools/${tool.pairedBrowserToolId}`)}
              className="inline-flex items-center gap-1.5 rounded-md border border-safe-border bg-safe-soft text-safe-ink text-xs font-medium px-3.5 py-2 min-h-[38px] cursor-pointer"
            >
              <span>Open {tool.pairedBrowserToolLabel} (In Browser)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Core Metadata */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-md border border-hairline bg-surface p-5 space-y-2">
          <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">Primary Capability</h2>
          <p className="text-xs sm:text-sm text-ink-2 leading-relaxed">{tool.primaryCapability}</p>
        </div>
        <div className="rounded-md border border-accent-border bg-surface p-5 space-y-2">
          <h2 className="font-mono text-[11px] uppercase tracking-wider text-accent-ink">Distinguishing Strength</h2>
          <p className="text-xs sm:text-sm text-ink-2 leading-relaxed">{tool.distinguishingStrength}</p>
        </div>
      </section>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="rounded-md border border-hairline bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase text-ink-muted">Tech Stack</div>
          <div className="font-medium text-ink mt-1">{tool.techStack.join(', ')}</div>
        </div>
        <div className="rounded-md border border-hairline bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase text-ink-muted">Execution Mode</div>
          <div className="font-medium text-ink mt-1">{tool.executionLabel}</div>
        </div>
        <div className="rounded-md border border-hairline bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase text-ink-muted">License</div>
          <div className="font-medium text-ink mt-1">{tool.license}</div>
        </div>
        <div className="rounded-md border border-hairline bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase text-ink-muted">Browser Execution</div>
          <div className="font-medium text-ink mt-1">No (external runtime)</div>
        </div>
      </section>

      {/* Honest runtime distinction */}
      {tool.slug === 'osintgram' ? (
        <OsintgramWorkspace />
      ) : (
        <>
          <InlineAlert tone="info" title="External runtime — never simulated">
            {tool.name} is an authentic open-source project executed directly on your workstation, lab VM, or CI runner. Credentia provides verified setup guidance and Local Engine controls without fabricating scan results in the browser.
          </InlineAlert>

          {/* Live Credentia Local Engine panel */}
          <EngineToolPanel toolId={tool.slug} toolName={tool.name} />
        </>
      )}

      {/* Authorized-Use Safe Command Builder */}
      {tool.requiresTargetAuth && tool.safeCommandTemplate && (
        <section className="rounded-lg border border-warn-border bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-warn-ink" />
            <h2 className="text-base font-semibold text-ink">Authorized-Use Safe Command Builder</h2>
          </div>
          <p className="text-xs text-ink-3 leading-relaxed">
            Active scanning commands stay locked until you specify an explicit target scope and confirm written authorization. Commands default to rate-limited, non-destructive flags.
          </p>

          <div className="space-y-3">
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={tool.defaultScopeHint || 'staging.example.com'}
              aria-label="Authorized target scope"
              className="w-full rounded-md border border-hairline bg-surface-inset px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-strong"
            />
            {target.trim() && !sanitizedCheck.valid && (
              <p className="text-xs text-danger-ink">{sanitizedCheck.reason}</p>
            )}

            <label className="flex items-start gap-2.5 text-xs text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={authorized}
                onChange={(e) => setAuthorized(e.target.checked)}
                className="accent-red-600 mt-0.5"
              />
              <span>
                I confirm I own this target or hold explicit written authorization covering active requests against it.
              </span>
            </label>

            {builtCommand ? (
              <div className="rounded-md border border-hairline bg-surface-inset p-3.5 flex items-center justify-between gap-3">
                <code className="font-mono text-xs text-ink break-all">{builtCommand}</code>
                <CopyButton text={builtCommand} />
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-hairline bg-surface-inset p-3 text-xs font-mono text-ink-muted">
                Command locked — enter a valid target scope and confirm authorization above.
              </div>
            )}
          </div>
        </section>
      )}

      {/* Install */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-accent-ink" />
          <h2 className="text-base font-semibold text-ink">Installation Methods</h2>
        </div>
        <div className="space-y-2.5">
          {tool.install.map((inst) => (
            <div key={inst.label} className="rounded-md border border-hairline bg-surface overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2 border-b border-hairline bg-surface-inset">
                <span className="text-xs font-medium text-ink-2">{inst.label}</span>
                <CopyButton text={inst.command} />
              </div>
              <pre className="p-3.5 font-mono text-xs text-ink overflow-x-auto">
                <code>{inst.command}</code>
              </pre>
            </div>
          ))}
        </div>
      </section>

      {/* Optional Config */}
      {tool.configSnippet && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink">Recommended Safe Configuration</h2>
          <div className="rounded-md border border-hairline bg-surface overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-hairline bg-surface-inset">
              <span className="text-xs font-medium text-ink-2">{tool.configSnippet.title}</span>
              <CopyButton text={tool.configSnippet.code} />
            </div>
            <pre className="p-3.5 font-mono text-xs text-ink overflow-x-auto leading-relaxed">
              <code>{tool.configSnippet.code}</code>
            </pre>
          </div>
        </section>
      )}

      {/* Usage Examples */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Usage Examples</h2>
        <div className="space-y-2.5">
          {tool.usageExamples.map((ex) => (
            <div key={ex.label} className="rounded-md border border-hairline bg-surface overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2 border-b border-hairline bg-surface-inset">
                <span className="text-xs font-medium text-ink-2">{ex.label}</span>
                <CopyButton text={ex.command} />
              </div>
              <pre className="p-3.5 font-mono text-xs text-ink overflow-x-auto">
                <code>{ex.command}</code>
              </pre>
            </div>
          ))}
        </div>
      </section>

      {/* Prerequisites & Limitations */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-md border border-hairline bg-surface p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-ink">Prerequisites</h2>
          <ul className="list-disc pl-4 space-y-1.5 text-xs text-ink-3 leading-relaxed">
            {tool.prerequisites.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-md border border-hairline bg-surface p-5 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-warn-ink" />
            <h2 className="text-sm font-semibold text-ink">Known Limitations</h2>
          </div>
          <ul className="list-disc pl-4 space-y-1.5 text-xs text-ink-3 leading-relaxed">
            {tool.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
};
