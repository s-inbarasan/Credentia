import React from 'react';
import { cn } from '../../utils/cn';

interface BrandMarkProps {
  className?: string;
  size?: number;
  title?: string;
  monochrome?: boolean;
}

/**
 * Original geometric Credentia emblem:
 * chamfered monolith C framing a precision crimson directional core.
 * Adapts automatically to Light and Dark themes via CSS custom properties.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  className,
  size = 28,
  title = 'Credentia logo',
  monochrome = false,
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    width={size}
    height={size}
    role={title ? 'img' : undefined}
    aria-label={title || undefined}
    aria-hidden={title ? undefined : true}
    className={cn('shrink-0 select-none', className)}
  >
    <polygon
      points="18,6 52,6 44,18 22,18 16,24 16,40 22,46 44,46 52,58 18,58 4,44 4,20"
      fill="currentColor"
    />
    <polygon
      points="34,23 58,23 48,32 58,41 34,41 26,32"
      fill={monochrome ? 'currentColor' : 'var(--accent)'}
      opacity={monochrome ? 0.7 : 1}
    />
  </svg>
);

interface BrandLogoProps {
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  subtitle,
  size = 'md',
  className,
}) => {
  const iconSize = size === 'sm' ? 24 : size === 'lg' ? 36 : 28;
  const wordClass =
    size === 'sm'
      ? 'text-xs tracking-[0.14em]'
      : size === 'lg'
        ? 'text-lg tracking-[0.14em]'
        : 'text-sm tracking-[0.14em]';

  return (
    <span className={cn('inline-flex items-center gap-2.5 shrink-0', className)}>
      <span className="text-ink flex items-center justify-center">
        <BrandMark size={iconSize} title="" />
      </span>
      <span className="flex flex-col leading-none">
        <span className={cn('font-mono font-semibold text-ink', wordClass)}>
          CREDENTIA
        </span>
        {subtitle && (
          <span className="text-[10px] text-ink-muted tracking-wide mt-0.5 hidden xl:block whitespace-nowrap">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
};
