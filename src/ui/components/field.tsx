/** 2D field strip. Everything is drawn in yards; the away team attacks to the right, the home team to the left. */
import { memo } from 'react';
import type { TLite } from '@/worker/views';
import { useApp } from '@/store/app';
import { onColor } from '../theme';

interface Props { ball: number; dist: number; down: number; poss: 0 | 1; start: number; away: TLite; home: TLite; play: boolean }
export const Field = memo(function Field({ ball, dist, down, poss, start, away, home, play }: Props) {
  const sp = useApp((s) => s.prefs.speed);
  const bat = useApp((s) => s.prefs.battery);
  const X = (b: number): number => 10 + (poss === 0 ? b : 100 - b);
  const x = X(ball);
  const first = Math.min(100, ball + dist);
  const dir = poss === 0 ? 1 : -1;
  const tr = { transition: bat || sp === 2 ? 'none' : `transform ${sp === 0 ? 900 : 450}ms cubic-bezier(.3,.7,.3,1)` };
  const lo = Math.min(X(start), x);
  return (
    <svg viewBox="0 0 120 34" className="block w-full" role="img" aria-label={`${play ? Math.round(ball) : ''}`} preserveAspectRatio="none" style={{ aspectRatio: '120 / 34' }}>
      <rect width="120" height="34" fill="#1f7040" />
      {Array.from({ length: 5 }, (_, i) => <rect key={i} x={10 + i * 20} width="10" height="34" fill="#247a47" />)}
      <rect width="10" height="34" fill={away.c1} /><rect x="110" width="10" height="34" fill={home.c1} />
      <text x="5" y="17" transform="rotate(-90 5 17)" textAnchor="middle" dominantBaseline="central" fontSize="6.500" fontWeight="800" fontFamily="Barlow Condensed" fill={onColor(away.c1)}>{away.abbr}</text>
      <text x="115" y="17" transform="rotate(90 115 17)" textAnchor="middle" dominantBaseline="central" fontSize="6.500" fontWeight="800" fontFamily="Barlow Condensed" fill={onColor(home.c1)}>{home.abbr}</text>
      {Array.from({ length: 21 }, (_, i) => <line key={i} x1={10 + i * 5} x2={10 + i * 5} y1="0" y2="34" stroke="#fff" strokeOpacity={i % 2 ? 0.28 : 0.6} strokeWidth="0.300" />)}
      {[10, 20, 30, 40, 50, 40, 30, 20, 10].map((n, i) => <text key={i} x={20 + i * 10} y="31" textAnchor="middle" fontSize="4.500" fontWeight="700" fontFamily="Barlow Condensed" fill="#fff" fillOpacity="0.8">{n}</text>)}
      {play && (
        <>
          <rect x={lo} y="15.500" width={Math.abs(X(start) - x)} height="3" fill="#fff" fillOpacity="0.35" />
          {first < 100 && <line x1={X(first)} x2={X(first)} y1="0" y2="34" stroke="#ffd23f" strokeWidth="0.700" />}
          <g style={{ transform: `translateX(${x}px)`, ...tr }}>
            <line y1="0" y2="34" stroke="#3aa0ff" strokeWidth="0.700" />
            <path d={`M${dir * 3.500} 17l${dir * -2} -2.200v4.400z`} fill="#fff" />
            <ellipse cx="0" cy="17" rx="2.100" ry="1.400" fill="#8a4b22" stroke="#fff" strokeWidth="0.350" />
          </g>
          {down === 4 && <rect x="0" y="0" width="120" height="34" fill="none" stroke="#ffd23f" strokeWidth="0.600" />}
        </>
      )}
    </svg>
  );
});
