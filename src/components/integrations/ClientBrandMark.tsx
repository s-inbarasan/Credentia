import React, { useEffect, useState } from 'react';
import { cn } from '../../utils/cn';
import { useTheme } from '../../context/ThemeContext';

export interface ClientIconAsset {
  /** Path served locally from public/icons/integrations/ for light backgrounds. */
  lightSrc: string;
  /** Path served locally from public/icons/integrations/ for dark backgrounds. */
  darkSrc: string;
  /** Apply CSS invert in dark mode only for monochrome black/currentColor SVGs. */
  invertInDark?: boolean;
  /** Accessible vendor/brand name. */
  alt: string;
  /** Optional secondary logo (e.g. GitHub Copilot paired with VS Code). */
  secondary?: {
    lightSrc: string;
    darkSrc: string;
    invertInDark?: boolean;
    alt: string;
  };
  /** Inner padding override for tight or full-bleed square badges. */
  compact?: boolean;
}

/**
 * Verified local SVG brand assets sourced primarily from homarr-labs/dashboard-icons
 * (Apache-2.0), with official vendor / MIT / CC0 assets for tools absent from Dashboard Icons.
 * Bundled locally under /icons/integrations/ to preserve strict CSP (img-src 'self' data: blob:;),
 * avoid third-party CDN leaks, and prevent broken external images.
 * See /icons/integrations/ATTRIBUTION.md for full source & license details.
 */
export const CLIENT_ICON_MAP: Record<string, ClientIconAsset> = {
  'chatgpt-desktop': {
    lightSrc: '/icons/integrations/chatgpt.svg',
    darkSrc: '/icons/integrations/chatgpt.svg',
    alt: 'ChatGPT logo',
  },
  'codex-cli': {
    lightSrc: '/icons/integrations/codex-color.svg',
    darkSrc: '/icons/integrations/codex-color.svg',
    alt: 'OpenAI Codex logo',
  },
  'codex-ide': {
    lightSrc: '/icons/integrations/codex-color.svg',
    darkSrc: '/icons/integrations/codex-color.svg',
    alt: 'OpenAI Codex logo',
  },
  'claude-desktop': {
    lightSrc: '/icons/integrations/claude-ai.svg',
    darkSrc: '/icons/integrations/claude-ai.svg',
    alt: 'Claude logo',
  },
  'claude-code': {
    lightSrc: '/icons/integrations/claude-ai.svg',
    darkSrc: '/icons/integrations/claude-ai.svg',
    alt: 'Claude logo',
  },
  opencode: {
    lightSrc: '/icons/integrations/opencode-light.svg',
    darkSrc: '/icons/integrations/opencode-dark.svg',
    alt: 'OpenCode logo',
  },
  'hermes-agent': {
    lightSrc: '/icons/integrations/hermes.svg',
    darkSrc: '/icons/integrations/hermes.svg',
    invertInDark: true,
    alt: 'Hermes Agent logo',
  },
  cursor: {
    lightSrc: '/icons/integrations/cursor.svg',
    darkSrc: '/icons/integrations/cursor.svg',
    invertInDark: true,
    alt: 'Cursor logo',
  },
  windsurf: {
    lightSrc: '/icons/integrations/windsurf.svg',
    darkSrc: '/icons/integrations/windsurf.svg',
    invertInDark: true,
    alt: 'Windsurf logo',
  },
  cline: {
    lightSrc: '/icons/integrations/cline.svg',
    darkSrc: '/icons/integrations/cline.svg',
    invertInDark: true,
    alt: 'Cline logo',
  },
  'roo-code': {
    lightSrc: '/icons/integrations/roocode.svg',
    darkSrc: '/icons/integrations/roocode.svg',
    invertInDark: true,
    alt: 'Roo Code logo',
  },
  continue: {
    lightSrc: '/icons/integrations/continue-light.svg',
    darkSrc: '/icons/integrations/continue-dark.svg',
    alt: 'Continue logo',
  },
  zed: {
    lightSrc: '/icons/integrations/zed.svg',
    darkSrc: '/icons/integrations/zed.svg',
    invertInDark: true,
    alt: 'Zed logo',
  },
  'vscode-copilot': {
    lightSrc: '/icons/integrations/vscode.svg',
    darkSrc: '/icons/integrations/vscode.svg',
    alt: 'Visual Studio Code logo',
    secondary: {
      lightSrc: '/icons/integrations/github-copilot.svg',
      darkSrc: '/icons/integrations/github-copilot.svg',
      invertInDark: true,
      alt: 'GitHub Copilot logo',
    },
  },
  antigravity: {
    lightSrc: '/icons/integrations/antigravity-color.svg',
    darkSrc: '/icons/integrations/antigravity-color.svg',
    alt: 'Google Antigravity logo',
  },
  anythingllm: {
    lightSrc: '/icons/integrations/anything-llm.svg',
    darkSrc: '/icons/integrations/anything-llm-light.svg',
    alt: 'AnythingLLM logo',
    compact: true,
  },
  'lm-studio': {
    lightSrc: '/icons/integrations/lmstudio.svg',
    darkSrc: '/icons/integrations/lmstudio.svg',
    invertInDark: true,
    alt: 'LM Studio logo',
  },
  'generic-mcp': {
    lightSrc: '/icons/integrations/mcp.svg',
    darkSrc: '/icons/integrations/mcp.svg',
    invertInDark: true,
    alt: 'Model Context Protocol logo',
  },
};

interface ClientBrandMarkProps {
  clientId: string;
  monogram: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  /** Render purely decorative (empty alt) when adjacent to redundant vendor text. */
  decorative?: boolean;
}

const CONTAINER_SIZES: Record<NonNullable<ClientBrandMarkProps['size']>, string> = {
  xs: 'w-6 h-6 rounded text-[9px]',
  sm: 'w-8 h-8 rounded-md text-[10px]',
  md: 'w-10 h-10 rounded-md text-xs',
  lg: 'w-12 h-12 rounded-lg text-sm',
};

const IMAGE_PADDING: Record<NonNullable<ClientBrandMarkProps['size']>, string> = {
  xs: 'p-1',
  sm: 'p-1.5',
  md: 'p-2',
  lg: 'p-2.5',
};

const COMPACT_PADDING: Record<NonNullable<ClientBrandMarkProps['size']>, string> = {
  xs: 'p-0.5',
  sm: 'p-1',
  md: 'p-1.5',
  lg: 'p-2',
};

const PIXEL_SIZES: Record<NonNullable<ClientBrandMarkProps['size']>, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 48,
};

/**
 * Renders authentic official application/AI service brand logos from verified local SVG assets,
 * automatically switching variants for Light and Dark themes (via ThemeContext.resolvedTheme).
 * Falls back cleanly to a plain text monogram if an asset fails to load.
 */
export const ClientBrandMark: React.FC<ClientBrandMarkProps> = ({
  clientId,
  monogram,
  size = 'md',
  className,
  decorative = false,
}) => {
  const { resolvedTheme } = useTheme();
  const asset = CLIENT_ICON_MAP[clientId];
  const isDark = resolvedTheme === 'dark';
  const px = PIXEL_SIZES[size];
  const badgePx = size === 'lg' ? 20 : 16;

  const primarySrc = asset ? (isDark ? asset.darkSrc : asset.lightSrc) : undefined;
  const secondarySrc = asset?.secondary
    ? isDark
      ? asset.secondary.darkSrc
      : asset.secondary.lightSrc
    : undefined;

  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [secondaryFailed, setSecondaryFailed] = useState(false);

  useEffect(() => {
    setPrimaryFailed(false);
  }, [primarySrc]);

  useEffect(() => {
    setSecondaryFailed(false);
  }, [secondarySrc]);

  const showSecondaryBadge =
    Boolean(asset?.secondary && secondarySrc && !secondaryFailed) && (size === 'md' || size === 'lg');

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center border border-hairline bg-surface-raised text-ink font-mono font-semibold shrink-0 select-none',
        CONTAINER_SIZES[size],
        className
      )}
    >
      {asset && primarySrc && !primaryFailed ? (
        <img
          src={primarySrc}
          alt={decorative ? '' : asset.alt}
          aria-hidden={decorative || undefined}
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setPrimaryFailed(true)}
          className={cn(
            'w-full h-full object-contain',
            asset.compact ? COMPACT_PADDING[size] : IMAGE_PADDING[size],
            isDark && asset.invertInDark && 'brightness-0 invert'
          )}
        />
      ) : (
        <span aria-hidden={decorative || undefined}>{monogram}</span>
      )}

      {showSecondaryBadge && asset?.secondary && secondarySrc && (
        <span
          className={cn(
            'absolute -bottom-1 -right-1 inline-flex items-center justify-center rounded-full border border-hairline bg-surface p-0.5 shadow-sm',
            size === 'lg' ? 'w-5 h-5' : 'w-4 h-4'
          )}
          title={asset.secondary.alt}
        >
          <img
            src={secondarySrc}
            alt={decorative ? '' : asset.secondary.alt}
            aria-hidden={decorative || undefined}
            width={badgePx}
            height={badgePx}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setSecondaryFailed(true)}
            className={cn(
              'w-full h-full object-contain',
              isDark && asset.secondary.invertInDark && 'brightness-0 invert'
            )}
          />
        </span>
      )}
    </div>
  );
};
