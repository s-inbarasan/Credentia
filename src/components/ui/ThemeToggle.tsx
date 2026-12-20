import React from 'react';
import { Monitor, Sun, Moon } from 'lucide-react';
import { useTheme, type ThemeMode } from '../../context/ThemeContext';
import { cn } from '../../utils/cn';

const OPTIONS: Array<{ value: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ compact = false, className }) => {
  const { mode, setMode } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Theme mode"
      className={cn(
        'inline-flex items-center rounded-md border border-hairline bg-surface-inset p-0.5 gap-0.5',
        className
      )}
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = mode === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`Use ${opt.label} theme`}
            title={`${opt.label} theme`}
            onClick={() => setMode(opt.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[4px] text-xs font-medium transition-colors cursor-pointer',
              compact ? 'w-7 h-7' : 'px-2.5 h-7',
              active
                ? 'bg-accent text-on-accent'
                : 'text-ink-muted hover:text-ink hover:bg-surface-raised'
            )}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {!compact && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};
