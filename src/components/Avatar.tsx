const LOOKS = [
  { hair: '#3b2416', shirt: '#dc2626', skin: '#f3c6a5', hat: '#f59e0b' },
  { hair: '#1e293b', shirt: '#2563eb', skin: '#d89b74', glasses: true },
  { hair: '#b45309', shirt: '#16a34a', skin: '#f7d5bc', hat: '#7c3aed' },
  { hair: '#312e81', shirt: '#db2777', skin: '#e8b490', hat: '#06b6d4' },
  { hair: '#5c3a21', shirt: '#ca8a04', skin: '#f3c6a5', glasses: true },
];

export function Avatar({ seat }: { seat: number }) {
  const look = LOOKS[(seat + LOOKS.length - 1) % LOOKS.length];
  return (
    // Offsets the blink so opponents do not move in unison.
    <svg className="avatar" viewBox="0 0 80 86" aria-hidden="true" style={{ '--offset': `${seat * -1.3}s` } as React.CSSProperties}>
      <rect x="6" y="52" width="68" height="46" rx="20" fill={look.shirt} />
      <g className="head">
        <circle cx="40" cy="34" r="22" fill={look.skin} />
        <path d="M18 32a22 22 0 0 1 44 0q-22-14-44 0z" fill={look.hair} />
        {look.hat && <path d="M14 20h52v8H14zM24 6h32v16H24z" fill={look.hat} />}
        <g className="eyes" fill="#0f172a">
          <circle cx="32" cy="37" r="3" />
          <circle cx="48" cy="37" r="3" />
        </g>
        {look.glasses && <path d="M25 31h13v12H25zM42 31h13v12H42zM38 36h4" fill="none" stroke="#fbbf24" strokeWidth="2" />}
      </g>
    </svg>
  );
}
