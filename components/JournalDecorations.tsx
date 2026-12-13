import React from 'react';

interface WashiTapeProps {
  tone?: 'sage' | 'amber' | 'blush' | 'sky';
  className?: string;
}

export const WashiTape: React.FC<WashiTapeProps> = ({
  tone = 'sage',
  className = '',
}) => {
  const toneClass =
    tone === 'amber'
      ? 'mochi-washi-tape--amber'
      : tone === 'blush'
      ? 'mochi-washi-tape--blush'
      : tone === 'sky'
      ? 'mochi-washi-tape--sky'
      : '';

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none select-none inline-block h-3.5 w-14 mochi-washi-tape ${toneClass} ${className}`}
    />
  );
};

export type StickerType = 'star' | 'heart' | 'plane' | 'suitcase';

interface JournalStickerProps {
  type: StickerType;
  size?: number;
  className?: string;
}

export const JournalSticker: React.FC<JournalStickerProps> = ({
  type,
  size = 20,
  className = '',
}) => {
  return (
    <svg
      viewBox="0 0 36 36"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`pointer-events-none select-none drop-shadow-[0_2px_2px_rgba(90,77,65,0.18)] overflow-visible ${className}`}
    >
      {type === 'star' && (
        <>
          <path
            d="M18 4.2 21.8 12.2l8.8 1.2-6.5 6.1 1.7 8.7L18 24l-7.8 4.2 1.7-8.7-6.5-6.1 8.8-1.2L18 4.2Z"
            fill="#F2CA4E"
            stroke="#FFFFFF"
            strokeWidth="5.4"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-sticker-gold, #F2CA4E)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M18 4.2 21.8 12.2l8.8 1.2-6.5 6.1 1.7 8.7L18 24l-7.8 4.2 1.7-8.7-6.5-6.1 8.8-1.2L18 4.2Z"
            fill="#F2CA4E"
            stroke="#3A2A22"
            strokeWidth="1.8"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-sticker-gold, #F2CA4E)', stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
        </>
      )}

      {type === 'heart' && (
        <>
          <path
            d="M18 29.5S6.5 22.2 6.5 14C6.5 9.8 9.9 6.8 13.7 6.8c2.2 0 3.7 1.1 4.3 2.5.6-1.4 2.1-2.5 4.3-2.5 3.8 0 7.2 3 7.2 7.2 0 8.2-11.5 15.5-11.5 15.5Z"
            fill="#F5A3A3"
            stroke="#FFFFFF"
            strokeWidth="5.4"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-blush, #F5A3A3)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M18 29.5S6.5 22.2 6.5 14C6.5 9.8 9.9 6.8 13.7 6.8c2.2 0 3.7 1.1 4.3 2.5.6-1.4 2.1-2.5 4.3-2.5 3.8 0 7.2 3 7.2 7.2 0 8.2-11.5 15.5-11.5 15.5Z"
            fill="#F5A3A3"
            stroke="#3A2A22"
            strokeWidth="1.8"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-blush, #F5A3A3)', stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
        </>
      )}

      {type === 'plane' && (
        <>
          <path
            d="M30.5 6 20.5 29.5l-3.9-8.3L8.5 17.4 30.5 6Z"
            fill="#B8DFF0"
            stroke="#FFFFFF"
            strokeWidth="5.4"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-sticker-sky, #B8DFF0)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M30.5 6 20.5 29.5l-3.9-8.3L8.5 17.4 30.5 6Z"
            fill="#B8DFF0"
            stroke="#3A2A22"
            strokeWidth="1.8"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-sticker-sky, #B8DFF0)', stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
          <path
            d="M30 6.5 16.6 21.2"
            stroke="#3A2A22"
            strokeWidth="1.7"
            strokeLinecap="round"
            style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
        </>
      )}

      {type === 'suitcase' && (
        <>
          <rect
            x="7"
            y="11"
            width="22"
            height="17.5"
            rx="4"
            fill="#9DBFAE"
            stroke="#FFFFFF"
            strokeWidth="5.4"
            style={{ fill: 'var(--mochi-sticker-sage, #9DBFAE)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M13.5 11V8A1.8 1.8 0 0 1 15.3 6.2h5.4A1.8 1.8 0 0 1 22.5 8v3"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="5.4"
            style={{ stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <rect
            x="7"
            y="11"
            width="22"
            height="17.5"
            rx="4"
            fill="#9DBFAE"
            stroke="#3A2A22"
            strokeWidth="1.8"
            style={{ fill: 'var(--mochi-sticker-sage, #9DBFAE)', stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
          <path
            d="M13.5 11V8A1.8 1.8 0 0 1 15.3 6.2h5.4A1.8 1.8 0 0 1 22.5 8v3"
            fill="none"
            stroke="#3A2A22"
            strokeWidth="1.8"
            style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
          <line
            x1="13.5"
            y1="11.5"
            x2="13.5"
            y2="28"
            stroke="#3A2A22"
            strokeWidth="1.5"
            style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
          <line
            x1="22.5"
            y1="11.5"
            x2="22.5"
            y2="28"
            stroke="#3A2A22"
            strokeWidth="1.5"
            style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
          />
        </>
      )}
    </svg>
  );
};

interface TornPaperEdgeProps {
  className?: string;
  fillColor?: string;
  strokeColor?: string;
}

export const TornPaperEdge: React.FC<TornPaperEdgeProps> = ({
  className = '',
  fillColor = 'var(--mochi-cream, #F7F4EB)',
  strokeColor = 'var(--mochi-cream-dark, #E0E5D5)',
}) => (
  <svg
    viewBox="0 0 360 12"
    preserveAspectRatio="none"
    fill="none"
    aria-hidden="true"
    focusable="false"
    className={`w-full h-2.5 block pointer-events-none select-none ${className}`}
  >
    <path
      d="M0 0 L18 5 L36 1 L54 6 L72 2 L90 7 L108 1 L126 6 L144 2 L162 7 L180 2 L198 6 L216 1 L234 6 L252 2 L270 7 L288 1 L306 6 L324 2 L342 6 L360 1 L360 12 L0 12 Z"
      fill="#F7F4EB"
      style={{ fill: fillColor }}
    />
    <path
      d="M0 0 L18 5 L36 1 L54 6 L72 2 L90 7 L108 1 L126 6 L144 2 L162 7 L180 2 L198 6 L216 1 L234 6 L252 2 L270 7 L288 1 L306 6 L324 2 L342 6 L360 1"
      fill="none"
      stroke="#E0E5D5"
      strokeWidth="1.3"
      style={{ stroke: strokeColor }}
    />
  </svg>
);

export type WordmarkSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface TripMochiWordmarkProps {
  size?: WordmarkSize;
  className?: string;
  as?: 'span' | 'h1';
}

const WORDMARK_SIZE_CLASSES: Record<WordmarkSize, { text: string; wave: string }> = {
  xs: { text: 'text-xs tracking-[0.08em]', wave: 'h-[5px] mt-[1px]' },
  sm: { text: 'text-[15px] sm:text-base tracking-[0.07em]', wave: 'h-[6px] mt-[1px]' },
  md: { text: 'text-xl tracking-[0.07em]', wave: 'h-[7px] mt-0.5' },
  lg: { text: 'text-[28px] sm:text-[30px] tracking-[0.06em]', wave: 'h-[8px] mt-0.5' },
  xl: { text: 'text-4xl tracking-[0.06em]', wave: 'h-[9px] mt-1' },
};

export const TripMochiWordmark: React.FC<TripMochiWordmarkProps> = ({
  size = 'sm',
  className = '',
  as = 'span',
}) => {
  const Tag = as;
  const { text, wave } = WORDMARK_SIZE_CLASSES[size];

  return (
    <Tag
      className={`inline-flex flex-col items-start leading-none font-bold select-none whitespace-nowrap ${text} ${className}`}
      style={{ fontFamily: "'Zen Maru Gothic', sans-serif" }}
    >
      <span>
        <span style={{ color: 'var(--mochi-cocoa-dark, #3A2A22)' }}>Trip</span>{' '}
        <span style={{ color: 'var(--mochi-sage-deep, #2D4A3A)' }}>Mochi</span>
      </span>
      <svg
        viewBox="0 0 116 10"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={`w-full block ${wave}`}
      >
        <path
          d="M 2 5.5 Q 9 1.5, 16 5.5 T 30 5.5 T 44 5.5 T 58 5.5 T 72 5.5 T 86 5.5 T 100 5.5 T 114 5.5"
          fill="none"
          stroke="#F5A3A3"
          strokeWidth="2.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{ stroke: 'var(--mochi-blush, #F5A3A3)' }}
        />
      </svg>
    </Tag>
  );
};

