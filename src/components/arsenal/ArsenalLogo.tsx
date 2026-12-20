import React, { useEffect, useState } from 'react';
import { cn } from '../../utils/cn';
import { useTheme } from '../../context/ThemeContext';
import type { ArsenalTool } from '../../data/arsenalTypes';

interface ArsenalLogoProps {
  tool: Pick<ArsenalTool, 'name' | 'monogram' | 'icon'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  decorative?: boolean;
}

const CONTAINER_SIZES: Record<NonNullable<ArsenalLogoProps['size']>, string> = {
  xs: 'w-6 h-6 rounded text-[9px]',
  sm: 'w-8 h-8 rounded-md text-[10px]',
  md: 'w-10 h-10 rounded-md text-xs',
  lg: 'w-12 h-12 rounded-lg text-sm',
};

const PAD_STANDARD: Record<NonNullable<ArsenalLogoProps['size']>, string> = {
  xs: 'p-1',
  sm: 'p-1.5',
  md: 'p-2',
  lg: 'p-2.5',
};

const PAD_COMPACT: Record<NonNullable<ArsenalLogoProps['size']>, string> = {
  xs: 'p-0.5',
  sm: 'p-1',
  md: 'p-1',
  lg: 'p-1.5',
};

const PIXEL_SIZES: Record<NonNullable<ArsenalLogoProps['size']>, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 48,
};

/**
 * Renders verified official project logos bundled under /icons/arsenal/
 * with automatic Light/Dark theme adaptation and monogram error fallback.
 */
export const ArsenalLogo: React.FC<ArsenalLogoProps> = ({
  tool,
  size = 'md',
  className,
  decorative = false,
}) => {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const [failed, setFailed] = useState(false);
  const px = PIXEL_SIZES[size];

  useEffect(() => {
    setFailed(false);
  }, [tool.icon?.src]);

  return (
    <div
      className={cn(
        'inline-flex items-center justify-center border border-hairline bg-surface-raised text-ink font-mono font-semibold shrink-0 select-none overflow-hidden',
        CONTAINER_SIZES[size],
        className
      )}
    >
      {tool.icon?.src && !failed ? (
        <img
          src={tool.icon.src}
          alt={decorative ? '' : `${tool.name} logo`}
          aria-hidden={decorative || undefined}
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className={cn(
            'w-full h-full object-contain',
            tool.icon.compact ? PAD_COMPACT[size] : PAD_STANDARD[size],
            isDark && tool.icon.invertInDark && 'brightness-0 invert'
          )}
        />
      ) : (
        <span aria-hidden={decorative || undefined}>{tool.monogram}</span>
      )}
    </div>
  );
};
