import React from 'react';

export function NexoraLogo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" fill={light ? '#FFFFFF' : '#173D6A'} />
        <path
          d="M9 22V10L16 17.5L23 10V22"
          stroke={light ? '#173D6A' : '#FFFFFF'}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="9" r="2" fill="#269B69" />
      </svg>
      <span
        className={`text-lg font-bold tracking-tight ${
          light ? 'text-white' : 'text-[#173D6A]'
        }`}
      >
        NEXORA
      </span>
    </span>
  );
}

export function StatusText({
  status,
  label,
}: {
  status: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
}) {
  const colors: Record<string, string> = {
    success: 'text-[#269B69]',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    info: 'text-[#3185D8]',
    neutral: 'text-slate-600',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colors[status]}`}>
      <span>{label}</span>
    </span>
  );
}

export function ImageWithFallback({
  src,
  alt,
  className = '',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [errored, setErrored] = React.useState(false);

  if (!src || errored) {
    const isSmallAvatar = /\bw-(10|11|12|14|16)\b/.test(className);
    const initials = alt
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#173D6A]/10 border border-slate-200 text-[#173D6A] shrink-0 ${className}`}
        role="img"
        aria-label={alt}
      >
        {isSmallAvatar ? (
          <span className="text-sm font-bold tracking-tight">{initials || 'NX'}</span>
        ) : (
          <>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            </svg>
            <span className="mt-1.5 text-xs font-medium text-slate-600 px-3 text-center">{alt}</span>
          </>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
    />
  );
}
