import React from 'react';

export type MochiMood = 'happy' | 'sleepy' | 'sad';

interface MochiLogoProps {
  mood?: MochiMood;
  size?: number;
  className?: string;
}

export const MochiLogo: React.FC<MochiLogoProps> = ({
  mood = 'happy',
  size = 96,
  className = '',
}) => {
  const leafFill = mood === 'sad' ? '#C9C2B4' : '#8EC8A5';

  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* 麻糬本體 */}
      <path
        d="M12 62 C12 36 28 22 48 22 C68 22 84 36 84 62 C84 76 70 84 48 84 C26 84 12 76 12 62 Z"
        fill="#FFFFFF"
        stroke="#5B3A29"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* 頭頂葉片 */}
      <path
        d="M40 24 C38 12 48 6 58 10 C58 18 52 24 40 24 Z"
        fill={leafFill}
        stroke="#5B3A29"
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {mood === 'happy' && (
        <>
          <circle cx="36" cy="58" r="3.6" fill="#3A2A22" />
          <circle cx="60" cy="58" r="3.6" fill="#3A2A22" />
          <ellipse cx="28" cy="67" rx="6" ry="4" fill="#F5A3A3" opacity="0.7" />
          <ellipse cx="68" cy="67" rx="6" ry="4" fill="#F5A3A3" opacity="0.7" />
          <path
            d="M43 66 Q48 71 53 66"
            fill="none"
            stroke="#3A2A22"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      )}

      {mood === 'sleepy' && (
        <>
          <path
            d="M31 58 Q36 62 41 58"
            fill="none"
            stroke="#3A2A22"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M55 58 Q60 62 65 58"
            fill="none"
            stroke="#3A2A22"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <ellipse cx="28" cy="67" rx="6" ry="4" fill="#F5A3A3" opacity="0.55" />
          <ellipse cx="68" cy="67" rx="6" ry="4" fill="#F5A3A3" opacity="0.55" />
          <path
            d="M44 68 Q48 71 52 68"
            fill="none"
            stroke="#3A2A22"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <text
            x="69"
            y="29"
            fill="#5B3A29"
            fontSize="11"
            fontWeight="700"
            fontFamily="'Noto Sans TC', system-ui, sans-serif"
          >
            z
          </text>
          <text
            x="78"
            y="19"
            fill="#5B3A29"
            fontSize="14"
            fontWeight="700"
            fontFamily="'Noto Sans TC', system-ui, sans-serif"
          >
            z
          </text>
        </>
      )}

      {mood === 'sad' && (
        <>
          <circle cx="36" cy="58" r="3.6" fill="#3A2A22" />
          <circle cx="60" cy="58" r="3.6" fill="#3A2A22" />
          <path
            d="M42 70 Q48 64 54 70"
            fill="none"
            stroke="#3A2A22"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
};
