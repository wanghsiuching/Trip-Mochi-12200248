import React from 'react';

interface WashiTapeProps {
  tone?: 'sage' | 'amber' | 'blush';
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
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`pointer-events-none select-none drop-shadow-[0_1px_1px_rgba(90,77,65,0.16)] ${className}`}
    >
      {type === 'star' && (
        <>
          <path
            d="M16 3.2 19.6 11l8.4 1.1-6.2 5.8 1.6 8.3L16 22.1l-7.4 4.1 1.6-8.3L4 12.1 12.4 11 16 3.2Z"
            fill="#F7D98C"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-amber-soft, #F7D98C)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M16 3.2 19.6 11l8.4 1.1-6.2 5.8 1.6 8.3L16 22.1l-7.4 4.1 1.6-8.3L4 12.1 12.4 11 16 3.2Z"
            fill="#F7D98C"
            stroke="#5A4D41"
            strokeWidth="1.5"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-amber-soft, #F7D98C)', stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
        </>
      )}

      {type === 'heart' && (
        <>
          <path
            d="M16 26.5S5.5 19.8 5.5 12.4C5.5 8.5 8.6 5.8 12.1 5.8c2 0 3.3 1 3.9 2.2.6-1.2 1.9-2.2 3.9-2.2 3.5 0 6.6 2.7 6.6 6.6 0 7.4-10.5 14.1-10.5 14.1Z"
            fill="#F5A3A3"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-blush, #F5A3A3)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M16 26.5S5.5 19.8 5.5 12.4C5.5 8.5 8.6 5.8 12.1 5.8c2 0 3.3 1 3.9 2.2.6-1.2 1.9-2.2 3.9-2.2 3.5 0 6.6 2.7 6.6 6.6 0 7.4-10.5 14.1-10.5 14.1Z"
            fill="#F5A3A3"
            stroke="#5A4D41"
            strokeWidth="1.5"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-blush, #F5A3A3)', stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
        </>
      )}

      {type === 'plane' && (
        <>
          <path
            d="M27 5 18 26l-3.4-7.4L7 15.2 27 5Z"
            fill="#88C9A1"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-sage, #88C9A1)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M27 5 18 26l-3.4-7.4L7 15.2 27 5Z"
            fill="#88C9A1"
            stroke="#5A4D41"
            strokeWidth="1.5"
            strokeLinejoin="round"
            style={{ fill: 'var(--mochi-sage, #88C9A1)', stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
          <path
            d="M26.5 5.5 14.6 18.6"
            stroke="#5A4D41"
            strokeWidth="1.5"
            strokeLinecap="round"
            style={{ stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
        </>
      )}

      {type === 'suitcase' && (
        <>
          <rect
            x="6.5"
            y="10"
            width="19"
            height="15.5"
            rx="3.5"
            fill="#FAF5EA"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            style={{ fill: 'var(--mochi-cream-soft, #FAF5EA)', stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <path
            d="M12 10V7.5A1.5 1.5 0 0 1 13.5 6h5A1.5 1.5 0 0 1 20 7.5V10"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            style={{ stroke: 'var(--mochi-white, #FFFFFF)' }}
          />
          <rect
            x="6.5"
            y="10"
            width="19"
            height="15.5"
            rx="3.5"
            fill="#F7D98C"
            stroke="#5A4D41"
            strokeWidth="1.6"
            style={{ fill: 'var(--mochi-amber-soft, #F7D98C)', stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
          <path
            d="M12 10V7.5A1.5 1.5 0 0 1 13.5 6h5A1.5 1.5 0 0 1 20 7.5V10"
            fill="none"
            stroke="#5A4D41"
            strokeWidth="1.6"
            style={{ stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
          <line
            x1="12"
            y1="10.5"
            x2="12"
            y2="25"
            stroke="#5A4D41"
            strokeWidth="1.4"
            style={{ stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
          <line
            x1="20"
            y1="10.5"
            x2="20"
            y2="25"
            stroke="#5A4D41"
            strokeWidth="1.4"
            style={{ stroke: 'var(--mochi-cocoa, #5A4D41)' }}
          />
        </>
      )}
    </svg>
  );
};

interface TornPaperEdgeProps {
  className?: string;
}

export const TornPaperEdge: React.FC<TornPaperEdgeProps> = ({ className = '' }) => (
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
      style={{ fill: 'var(--mochi-cream, #F7F4EB)' }}
    />
    <path
      d="M0 0 L18 5 L36 1 L54 6 L72 2 L90 7 L108 1 L126 6 L144 2 L162 7 L180 2 L198 6 L216 1 L234 6 L252 2 L270 7 L288 1 L306 6 L324 2 L342 6 L360 1"
      fill="none"
      stroke="#E0E5D5"
      strokeWidth="1.3"
      style={{ stroke: 'var(--mochi-cream-dark, #E0E5D5)' }}
    />
  </svg>
);
