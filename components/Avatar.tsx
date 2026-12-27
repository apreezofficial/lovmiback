'use client';
import { useState, type ReactNode } from 'react';
import { faceImage } from '@/lib/faces';
import type { Draft } from '@/lib/types';

const CAP = 'M59 90 C54 54 76 38 100 38 C124 38 146 54 141 90 C136 70 124 62 100 62 C76 62 64 70 59 90Z';
const PARTED = 'M58 100 C54 60 76 42 104 46 C96 64 76 72 58 100Z M100 46 C128 42 146 62 142 100 C132 76 114 66 100 46Z';
const CURLS = [[58, 78], [64, 60], [79, 48], [97, 42], [116, 46], [132, 57], [141, 76]] as const;

function hairBack(style: string): ReactNode {
  switch (style) {
    case 'afro': return <circle cx="100" cy="74" r="61" />;
    case 'curls': return <>{[[52, 94], [148, 94], [54, 112], [146, 112], [60, 70], [140, 70], [100, 52]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="19" />)}</>;
    case 'long': return <path d="M52 95 C46 44 78 32 100 32 C122 32 154 44 148 95 L156 182 C140 192 126 186 122 172 H78 C74 186 60 192 44 182Z" />;
    case 'bob': return <path d="M52 95 C46 44 78 32 100 32 C122 32 154 44 148 95 C150 120 150 134 144 148 H56 C50 134 50 120 52 95Z" />;
    case 'braids': return <g fill="none" stroke="currentColor" strokeWidth="11" strokeLinecap="round" strokeDasharray="1 9">{[54, 64, 136, 146].map((x) => <path key={x} d={`M${x} 82 V188`} />)}</g>;
    case 'bun': return <circle cx="100" cy="30" r="21" />;
    default: return null;
  }
}

function hairFront(style: string): ReactNode {
  switch (style) {
    case 'bald': return null;
    case 'short': return <path d="M58 94 C48 52 76 32 106 36 C138 34 150 64 142 94 C140 80 134 72 126 68 C106 76 82 74 68 70 C62 76 60 84 58 94Z" />;
    case 'curls': return <>{CURLS.map(([x, y]) => <circle key={x} cx={x} cy={y} r="13" />)}</>;
    case 'long': case 'bob': return <path d={PARTED} />;
    case 'hijab': return <path fillRule="evenodd" d="M50 100 C46 40 76 30 100 30 C124 30 154 40 150 100 C152 140 152 162 166 192 H34 C48 162 48 140 50 100Z M100 54 C78 54 66 74 66 98 C66 124 82 142 100 142 C118 142 134 124 134 98 C134 74 122 54 100 54Z" />;
    default: return <path d={CAP} />;
  }
}

function neckline(outfit: string, skin: string): ReactNode {
  switch (outfit) {
    case 'hoodie': return <><path d="M72 160 Q100 196 128 160 L136 170 Q100 214 64 170Z" fill="#000" opacity=".16" /><path d="M90 186 V208 M110 186 V208" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".8" /></>;
    case 'shirt': return <><path d="M84 158 L100 184 L116 158Z" fill={skin} /><path d="M82 157 L74 176 L100 184Z M118 157 L126 176 L100 184Z" fill="#fff" opacity=".45" /></>;
    case 'dress': return <path d="M66 164 Q100 212 134 164 L116 156 H84Z" fill={skin} />;
    default: return <path d="M82 159 Q100 182 118 159Z" fill={skin} />;
  }
}

export function Avatar({ who: { look, face }, talking = false, label = '' }: { who: Pick<Draft, 'look' | 'face'>; talking?: boolean; label?: string }) {
  const [broken, setBroken] = useState('');
  const photo = faceImage(face);
  // If the picture can't load, the cartoon stands in.
  if (photo && broken !== face) return <img className="avatar" src={photo} alt={label} onError={() => setBroken(face)} />;
  return (
    <svg className={`avatar${talking ? ' talking' : ''}`} viewBox="0 0 200 220" style={{ background: look.backdrop }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <g fill={look.hairColor} color={look.hairColor}>{hairBack(look.hair)}</g>
      <rect x="84" y="128" width="32" height="44" rx="12" fill={look.skin} />
      <path d="M84 138 Q100 154 116 138 V146 Q100 162 84 146Z" fill="#000" opacity=".14" />
      <path d="M18 222 C20 182 56 166 83 159 Q100 176 117 159 C144 166 180 182 182 222Z" fill={look.outfitColor} />
      {neckline(look.outfit, look.skin)}
      <g className="head">
        {look.hair !== 'hijab' && <g fill={look.skin}><circle cx="60" cy="102" r="9" /><circle cx="140" cy="102" r="9" /></g>}
        <path d="M60 92 C60 62 78 48 100 48 C122 48 140 62 140 92 C140 124 122 146 100 146 C78 146 60 124 60 92Z" fill={look.skin} />
        <g className="eyes">
          <g fill="#fff"><ellipse cx="83" cy="100" rx="8" ry="6.5" /><ellipse cx="117" cy="100" rx="8" ry="6.5" /></g>
          <g fill="#1d1520"><circle cx="84" cy="100" r="4.6" /><circle cx="116" cy="100" r="4.6" /></g>
          <g fill="#fff"><circle cx="85.6" cy="98.4" r="1.4" /><circle cx="117.6" cy="98.4" r="1.4" /></g>
        </g>
        <g fill="none" stroke="#1d1520" strokeWidth="3" strokeLinecap="round" opacity=".75"><path d="M74 88 Q83 83 92 87" /><path d="M108 87 Q117 83 126 88" /></g>
        <path d="M100 104 Q104 114 98 115" fill="none" stroke="#000" strokeWidth="2.5" strokeLinecap="round" opacity=".25" />
        <path className="smile" d="M88 126 Q100 136 112 126" fill="none" stroke="#7a2230" strokeWidth="3.5" strokeLinecap="round" />
        <ellipse className="mouth" cx="100" cy="128" rx="9" ry="6.5" fill="#6b1b28" />
        <g fill={look.hairColor} color={look.hairColor}>{hairFront(look.hair)}</g>
        {look.glasses && <g fill="none" stroke="#1d1a22" strokeWidth="3"><circle cx="83" cy="100" r="14" /><circle cx="117" cy="100" r="14" /><path d={`M97 98 Q100 95 103 98${look.hair === 'hijab' ? '' : ' M69 98 L60 95 M131 98 L140 95'}`} /></g>}
      </g>
    </svg>
  );
}
