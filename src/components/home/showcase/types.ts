import * as THREE from 'three';
import type { ResolvedTheme } from '../../../context/ThemeContext';

export type ShowcaseKind = 'media' | 'network' | 'engine';

export interface ShowcasePalette {
  base: string;
  mid: string;
  hi: string;
  accent: string;
  line: string;
  dot: string;
  keyIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
}

export const SHOWCASE_PALETTES: Record<ResolvedTheme, ShowcasePalette> = {
  dark: {
    base: '#202026',
    mid: '#52525b',
    hi: '#e4e4e7',
    accent: '#ef4444',
    line: '#3f3f46',
    dot: '#52525b',
    keyIntensity: 2.35,
    fillIntensity: 0.75,
    rimIntensity: 1.65,
    hemiSky: 0xffffff,
    hemiGround: 0x18181b,
    hemiIntensity: 0.85,
  },
  light: {
    base: '#18181b',
    mid: '#52525b',
    hi: '#a1a1aa',
    accent: '#dc2626',
    line: '#a1a1aa',
    dot: '#71717a',
    keyIntensity: 2.15,
    fillIntensity: 0.9,
    rimIntensity: 1.1,
    hemiSky: 0xffffff,
    hemiGround: 0xd4d4d0,
    hemiIntensity: 1.15,
  },
};

export interface ShowcaseController {
  root: THREE.Group;
  defaultYaw: number;
  defaultPitch: number;
  cameraZ?: number;
  update: (elapsedSec: number) => void;
  onPointer?: (nx: number, ny: number, pressed?: boolean) => void;
  onPointerAction?: (nx: number, ny: number) => void;
  applyPalette: (palette: ShowcasePalette, theme: ResolvedTheme) => void;
  dispose: () => void;
}
