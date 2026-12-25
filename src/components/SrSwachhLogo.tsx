import React from 'react';

interface SrSwachhLogoProps {
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
}

export const SrSwachhLogo: React.FC<SrSwachhLogoProps> = ({
  size = 'md',
  light = false,
}) => {
  const iconDims =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textSize =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl sm:text-3xl'
        : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDims} shrink-0`}
        aria-hidden="true"
      >
        <rect
          width="48"
          height="48"
          rx="12"
          className={light ? 'fill-emerald-700' : 'fill-emerald-50 dark:fill-emerald-950'}
        />
        {/* Stylized green campus building & twin eco leaves */}
        <path
          d="M11 35V22L19 18V35M19 35V14L29 18V35M29 35V23L37 26V35"
          stroke={light ? '#bbf7d0' : '#16a34a'}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15 24C11 19 12 11 21 9C21 15 19 20 15 24Z"
          fill="#22c55e"
        />
        <path
          d="M23 20C21 15 25 9 33 10C32 16 28 19 23 20Z"
          fill={light ? '#86efac' : '#15803d'}
        />
        <line
          x1="9"
          y1="35.5"
          x2="39"
          y2="35.5"
          stroke={light ? '#86efac' : '#16a34a'}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <div className="min-w-0 leading-none">
        <div
          className={`${textSize} font-bold tracking-tight whitespace-nowrap ${
            light ? 'text-white' : 'text-slate-900 dark:text-slate-100'
          }`}
        >
          SR{' '}
          <span className={light ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-400'}>
            Swachh
          </span>
        </div>
      </div>
    </div>
  );
};
