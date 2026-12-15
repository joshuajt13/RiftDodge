import type { CSSProperties, ReactNode } from 'react';

export interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  color?: string;
  fill?: string;
}

function Base({
  size = 24,
  className,
  style,
  strokeWidth = 2,
  color = 'currentColor',
  fill = 'none',
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      style={{ flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Faceted angular life-pip (chevron-cut diamond). */
export const Heart = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 21 L3 11 L6 4 L12 8 L18 4 L21 11 Z" />
  </Base>
);

/** Angular bulwark shield. */
export const Shield = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 2 L20 5 L20 13 L12 22 L4 13 L4 5 Z" />
    <path d="M12 7 L12 16" />
  </Base>
);

export const Pause = (p: IconProps) => (
  <Base {...p}>
    <path d="M7 4 H10 V20 H7 Z" />
    <path d="M14 4 H17 V20 H14 Z" />
  </Base>
);

export const Play = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 3 L20 12 L6 21 Z" />
  </Base>
);

/** Sharp counter-clockwise restart arrow. */
export const RotateCcw = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 12 L4 4 M4 4 L11 4" />
    <path d="M4 8 L8 4" />
    <path d="M5 14 L9 20 L17 20 L20 12 L17 5" />
  </Base>
);

/** Octagonal cog with hub. */
export const Settings = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 2 H15 L16 5 L19 6 L22 9 V15 L19 18 L18 21 H6 L5 18 L2 15 V9 L5 6 L8 5 Z" />
    <path d="M10 10 H14 V14 H10 Z" />
  </Base>
);

export const X = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 5 L19 19" />
    <path d="M19 5 L5 19" />
  </Base>
);

/** Winged boot — Tier 1 boots movespeed badge. */
export const Boot = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 3 H12 V10 L19 14 V19 H5 V14 L6 10 Z" />
    <path d="M5 16 H19" />
  </Base>
);

/** X-shaped execute mark. */
export const CrossBlades = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 4 L20 20" />
    <path d="M20 4 L4 20" />
    <path d="M12 9 L15 12 L12 15 L9 12 Z" />
  </Base>
);

/** Angular victory cup. */
export const Trophy = (p: IconProps) => (
  <Base {...p}>
    <path d="M7 3 H17 V10 L12 15 L7 10 Z" />
    <path d="M7 5 H3 V8 L7 10" />
    <path d="M17 5 H21 V8 L17 10" />
    <path d="M12 15 V19" />
    <path d="M8 21 H16" />
  </Base>
);
