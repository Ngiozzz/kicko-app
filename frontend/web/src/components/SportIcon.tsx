import { ReactElement } from 'react';
import Svg, { Circle, Ellipse, Path, Polygon, Rect } from 'react-native-svg';
import { colors } from '@kicko/shared';

// Kicko's sport icons, drawn 2026-11-25 (source files: design/icons/sport-*.svg,
// preview in design/icons/preview.html). One line weight on a 24x24 grid, so
// they read as one family at any size. Path data copied verbatim from the SVGs.
export type Sport = 'football' | 'basketball' | 'padel' | 'tennis' | 'volleyball' | 'rugby';

function shapes(color: string): Record<Sport, ReactElement> {
  return {
    football: (
      <>
        <Circle cx={12} cy={12} r={9} />
        <Polygon fill={color} points="12.00 8.70 15.14 10.98 13.94 14.67 10.06 14.67 8.86 10.98" />
        <Path d="M12.00 8.70 L12.00 3.00" />
        <Path d="M15.14 10.98 L20.56 9.22" />
        <Path d="M13.94 14.67 L17.29 19.28" />
        <Path d="M10.06 14.67 L6.71 19.28" />
        <Path d="M8.86 10.98 L3.44 9.22" />
      </>
    ),
    basketball: (
      <>
        <Circle cx={12} cy={12} r={9} />
        <Path d="M12 3v18" />
        <Path d="M3 12h18" />
        <Path d="M5.64 5.64c2.7 3.3 2.7 9.4 0 12.72" />
        <Path d="M18.36 5.64c-2.7 3.3-2.7 9.4 0 12.72" />
      </>
    ),
    tennis: (
      <>
        <Circle cx={12} cy={12} r={9} />
        <Path d="M5.64 5.64c2.9 3.4 2.9 9.3 0 12.72" />
        <Path d="M18.36 5.64c-2.9 3.4-2.9 9.3 0 12.72" />
      </>
    ),
    padel: (
      <>
        <Circle cx={14.5} cy={10} r={6.2} />
        <Path d="M10.1 14.4 7.6 16.9" />
        <Rect x={3.1} y={17.3} width={5.6} height={2.8} rx={1.4} transform="rotate(-45 5.9 18.7)" />
        {[
          [12.2, 7.6],
          [15.2, 7.2],
          [17.2, 9.6],
          [13.3, 10.4],
          [16.2, 12.4],
          [13.8, 13.4],
        ].map(([cx, cy]) => (
          <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={0.75} fill={color} stroke="none" />
        ))}
      </>
    ),
    volleyball: (
      <>
        <Circle cx={12} cy={12} r={9} />
        <Path d="M12 12c0-4.4-1.6-7.3-4-8.3" />
        <Path d="M12 12c3.8-2.2 7.1-2.1 8.9-.6" />
        <Path d="M12 12c-3.8 2.2-5.5 5-5.3 7.8" />
        <Path d="M8 3.7c3.6 2.3 6.8 2.6 9.3 1" />
      </>
    ),
    rugby: (
      <>
        <Ellipse cx={12} cy={12} rx={9.6} ry={5.4} transform="rotate(-45 12 12)" />
        <Path d="M9.2 14.8 14.8 9.2" />
        <Path d="M9.75 12.55 l1.7 1.7" />
        <Path d="M11.15 11.15 l1.7 1.7" />
        <Path d="M12.55 9.75 l1.7 1.7" />
      </>
    ),
  };
}

export function SportIcon({ sport, size = 36, color = colors.accent }: { sport: Sport; size?: number; color?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes(color)[sport] ?? shapes(color).football}
    </Svg>
  );
}
