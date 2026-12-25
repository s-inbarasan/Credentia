import React, { useState, useEffect } from 'react';
import { ArrowLeft, Check, Copy, Download, AlertTriangle, Info, CheckCircle2, XCircle, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../../utils/cn';
import { copyToClipboard, downloadTextFile, downloadJsonFile } from '../../utils/download';
import { goBack } from '../../utils/router';

/* -------------------------------------------------------------------------- */
/* BackButton                                                                 */
/* -------------------------------------------------------------------------- */
interface BackButtonProps {
  fallback?: string;
  label?: string;
  onClick?: () => void;
  className?: string;
}

export const BackButton: React.FC<BackButtonProps> = ({
  fallback = '/',
  label = 'Back',
  onClick,
  className,
}) => (
  <button
    type="button"
    onClick={() => (onClick ? onClick() : goBack(fallback))}
    className={cn(
      'inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:border-strong hover:bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink-3 hover:text-ink transition-colors cursor-pointer min-h-[38px] shrink-0',
      className
    )}
  >
    <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
    <span>{label}</span>
  </button>
);

/* -------------------------------------------------------------------------- */
/* CopyButton                                                                 */
/* -------------------------------------------------------------------------- */
interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  className,
  size = 'sm',
  disabled = false,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!text || disabled) return;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error('Clipboard access was denied by your browser');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      disabled={!text || disabled}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md border border-hairline bg-surface-raised text-ink-2 hover:text-ink hover:border-strong transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs font-medium min-h-[32px]' : 'px-3.5 py-2 text-xs font-medium min-h-[38px]',
        className
      )}
    >
      {copied ? (
        <Check className="w-3.5 h-3.5 text-safe" />
      ) : (
        <Copy className="w-3.5 h-3.5" />
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
};

/* -------------------------------------------------------------------------- */
/* DownloadButton                                                             */
/* -------------------------------------------------------------------------- */
interface DownloadButtonProps {
  filename: string;
  content?: string;
  jsonData?: unknown;
  label?: string;
  mimeType?: string;
  className?: string;
  disabled?: boolean;
}

export const DownloadButton: React.FC<DownloadButtonProps> = ({
  filename,
  content,
  jsonData,
  label = 'Export',
  mimeType,
  className,
  disabled = false,
}) => {
  const handleDownload = () => {
    if (disabled) return;
    if (jsonData !== undefined) {
      downloadJsonFile(filename, jsonData);
      toast.success(`Exported ${filename}`);
      return;
    }
    if (content !== undefined) {
      downloadTextFile(filename, content, mimeType);
      toast.success(`Exported ${filename}`);
    }
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={disabled || (content === undefined && jsonData === undefined)}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md border border-hairline bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:text-ink hover:border-strong transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[32px] shrink-0',
        className
      )}
    >
      <Download className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );
};

/* -------------------------------------------------------------------------- */
/* ConfirmDialog                                                              */
/* -------------------------------------------------------------------------- */
interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = true,
  onConfirm,
  onCancel,
}) => {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-lg border border-strong bg-surface p-6 shadow-popover space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-ink">
              {title}
            </h3>
            <p id="confirm-dialog-desc" className="text-sm text-ink-3 leading-relaxed">
              {description}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-raised transition-colors cursor-pointer"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 rounded-md border border-hairline bg-surface-raised text-xs font-medium text-ink-2 hover:text-ink hover:border-strong transition-colors cursor-pointer min-h-[38px]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cn(
              'px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer min-h-[38px]',
              destructive
                ? 'bg-accent text-on-accent hover:bg-accent-hover'
                : 'bg-ink text-canvas hover:opacity-90'
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* StatusBadge                                                                */
/* -------------------------------------------------------------------------- */
type BadgeTone = 'neutral' | 'info' | 'safe' | 'warn' | 'danger';

export const StatusBadge: React.FC<{
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}> = ({ children, tone = 'neutral', className }) => {
  const styles: Record<BadgeTone, string> = {
    neutral: 'bg-surface-raised text-ink-2 border-hairline',
    info: 'bg-accent-soft text-accent-ink border-accent-border',
    safe: 'bg-safe-soft text-safe-ink border-safe-border',
    warn: 'bg-warn-soft text-warn-ink border-warn-border',
    danger: 'bg-danger-soft text-danger-ink border-danger-border',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-mono font-medium uppercase tracking-wider border whitespace-normal sm:whitespace-nowrap break-words max-w-full',
        styles[tone],
        className
      )}
    >
      {children}
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* InlineAlert                                                                */
/* -------------------------------------------------------------------------- */
export const InlineAlert: React.FC<{
  tone?: 'info' | 'safe' | 'warn' | 'danger';
  title?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'info', title, children, className }) => {
  const styles = {
    info: {
      wrap: 'bg-surface-inset border-hairline text-ink-2',
      icon: <Info className="w-4 h-4 text-accent-ink shrink-0 mt-0.5" />,
    },
    safe: {
      wrap: 'bg-safe-soft border-safe-border text-safe-ink',
      icon: <CheckCircle2 className="w-4 h-4 text-safe shrink-0 mt-0.5" />,
    },
    warn: {
      wrap: 'bg-warn-soft border-warn-border text-warn-ink',
      icon: <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />,
    },
    danger: {
      wrap: 'bg-danger-soft border-danger-border text-danger-ink',
      icon: <XCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />,
    },
  };

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('rounded-md border p-3.5 flex items-start gap-3 text-xs leading-relaxed', styles[tone].wrap, className)}
    >
      {styles[tone].icon}
      <div className="space-y-0.5 min-w-0 flex-1">
        {title && <p className="font-semibold text-ink">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* MetricTile                                                                 */
/* -------------------------------------------------------------------------- */
export const MetricTile: React.FC<{
  label: string;
  value: React.ReactNode;
  sublabel?: string;
  tone?: 'default' | 'accent' | 'safe' | 'warn' | 'danger';
  className?: string;
}> = ({ label, value, sublabel, tone = 'default', className }) => {
  const valueColors = {
    default: 'text-ink',
    accent: 'text-accent-ink',
    safe: 'text-safe-ink',
    warn: 'text-warn-ink',
    danger: 'text-danger-ink',
  };

  return (
    <div className={cn('rounded-md border border-hairline bg-surface-inset p-3 sm:p-3.5 space-y-1 min-w-0', className)}>
      <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted truncate">{label}</div>
      <div className={cn('font-mono text-base font-semibold tabular-nums break-words', valueColors[tone])}>
        {value}
      </div>
      {sublabel && <div className="text-[11px] text-ink-muted break-words">{sublabel}</div>}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* SegmentedControl                                                           */
/* -------------------------------------------------------------------------- */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: ReadonlyArray<{ value: NoInfer<T>; label: string; icon?: React.ReactNode }>;
  value: T;
  onChange: (value: NoInfer<T>) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex flex-nowrap sm:flex-wrap items-center gap-0.5 max-w-full overflow-x-auto rail-scroll rounded-md border border-hairline bg-surface-inset p-1',
        className
      )}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] border',
              active
                ? 'bg-surface text-ink border-strong'
                : 'text-ink-muted hover:text-ink border-transparent'
            )}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SkeletonBlock                                                              */
/* -------------------------------------------------------------------------- */
export const SkeletonBlock: React.FC<{ className?: string }> = ({ className }) => (
  <div
    aria-hidden="true"
    className={cn('rounded-md bg-surface-raised animate-pulse border border-hairline', className)}
  />
);

/* -------------------------------------------------------------------------- */
/* EmptyState                                                                 */
/* -------------------------------------------------------------------------- */
export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, action, className }) => (
  <div
    className={cn(
      'rounded-lg border border-hairline bg-surface-inset px-6 py-12 text-center space-y-3',
      className
    )}
  >
    {icon && (
      <div className="text-ink-muted flex items-center justify-center mx-auto">
        {icon}
      </div>
    )}
    <h3 className="text-sm font-semibold text-ink">{title}</h3>
    <p className="text-xs text-ink-3 max-w-md mx-auto leading-relaxed">{description}</p>
    {action && <div className="pt-2">{action}</div>}
  </div>
);

/* -------------------------------------------------------------------------- */
/* FieldLabel                                                                 */
/* -------------------------------------------------------------------------- */
export const FieldLabel: React.FC<{
  htmlFor?: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}> = ({ htmlFor, children, right }) => (
  <div className="flex items-center justify-between gap-2">
    <label htmlFor={htmlFor} className="text-xs font-medium text-ink-2 tracking-tight">
      {children}
    </label>
    {right}
  </div>
);

/* -------------------------------------------------------------------------- */
/* ClearAction (uses reusable ConfirmDialog)                                  */
/* -------------------------------------------------------------------------- */
export const ClearAction: React.FC<{
  onConfirmClear: () => void;
  label?: string;
  title?: string;
  description?: string;
  disabled?: boolean;
}> = ({
  onConfirmClear,
  label = 'Clear',
  title = 'Clear current input?',
  description = 'This will remove the text or results currently loaded in this workspace. Nothing is stored on any server.',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="text-xs text-ink-muted hover:text-accent-ink transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed font-medium"
      >
        {label}
      </button>
      <ConfirmDialog
        open={open}
        title={title}
        description={description}
        confirmLabel="Clear workspace"
        onConfirm={() => {
          setOpen(false);
          onConfirmClear();
        }}
        onCancel={() => setOpen(false)}
      />
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* PanelCard                                                                  */
/* -------------------------------------------------------------------------- */
export const PanelCard: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, className, children }) => (
  <section className={cn('rounded-md border border-hairline bg-surface overflow-hidden min-w-0', className)}>
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-4 sm:py-3 border-b border-hairline bg-surface-inset">
      <div className="min-w-0 space-y-0.5">
        <h2 className="text-xs sm:text-sm font-semibold text-ink">{title}</h2>
        {subtitle && <p className="text-[11px] text-ink-muted leading-snug">{subtitle}</p>}
      </div>
      {actions && <div className="shrink-0 max-w-full">{actions}</div>}
    </div>
    <div className="p-3 sm:p-4 min-w-0">{children}</div>
  </section>
);

