import React, { useEffect, useRef, useState } from 'react';

export type MochiVariant = 'idle' | 'happy' | 'sleepy' | 'loading';

export interface MochiAvatarProps {
  size?: number;
  variant?: MochiVariant;
  interactive?: boolean;
  className?: string;
  ariaLabel?: string;
  onClick?: () => void;
}

interface BurstParticle {
  id: number;
  kind: 'heart' | 'star';
  px: string;
  py: string;
  pr: string;
  left: string;
  top: string;
  color: string;
  fallbackColor: string;
}

const PARTICLE_PRESETS: Omit<BurstParticle, 'id'>[] = [
  { kind: 'heart', px: '-18px', py: '-26px', pr: '-18deg', left: '18%', top: '24%', color: 'var(--mochi-blush, #F5A3A3)', fallbackColor: '#F5A3A3' },
  { kind: 'star', px: '20px', py: '-28px', pr: '22deg', left: '78%', top: '20%', color: 'var(--mochi-amber-soft, #F7D98C)', fallbackColor: '#F7D98C' },
  { kind: 'star', px: '-24px', py: '-14px', pr: '-25deg', left: '10%', top: '48%', color: 'var(--mochi-sage, #88C9A1)', fallbackColor: '#88C9A1' },
  { kind: 'heart', px: '22px', py: '-16px', pr: '18deg', left: '84%', top: '46%', color: 'var(--mochi-blush, #F5A3A3)', fallbackColor: '#F5A3A3' },
];

export const MochiAvatar: React.FC<MochiAvatarProps> = ({
  size = 48,
  variant = 'idle' as MochiVariant,
  interactive,
  className = '',
  ariaLabel = 'Trip Mochi 吉祥物',
  onClick,
}) => {
  const isInteractive = interactive ?? (variant === 'idle' || variant === 'happy');
  const [isHovered, setIsHovered] = useState(false);
  const [isClickedHappy, setIsClickedHappy] = useState(false);
  const [bounceKey, setBounceKey] = useState(0);
  const [particles, setParticles] = useState<BurstParticle[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const particleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (particleTimerRef.current) clearTimeout(particleTimerRef.current);
    };
  }, []);

  const triggerHappyReaction = () => {
    if (!isInteractive) return;
    setBounceKey((k) => k + 1);
    setIsClickedHappy(true);

    const stamp = Date.now();
    setParticles(
      PARTICLE_PRESETS.map((p, idx) => ({
        ...p,
        id: stamp + idx,
      }))
    );

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setIsClickedHappy(false);
    }, 1100);

    if (particleTimerRef.current) clearTimeout(particleTimerRef.current);
    particleTimerRef.current = setTimeout(() => {
      setParticles([]);
    }, 900);

    onClick?.();
  };

  const activeExpression: MochiVariant =
    isInteractive && (isHovered || isClickedHappy) ? ('happy' as const) : variant;

  const bodyAnimClass =
    bounceKey > 0 && isClickedHappy
      ? 'mochi-anim-bounce'
      : variant === 'loading'
      ? 'mochi-anim-loading'
      : variant === 'sleepy'
      ? 'mochi-anim-sleepy'
      : 'mochi-anim-idle';

  const svgContent = (
    <span
      className={`relative inline-flex items-center justify-center select-none ${
        isInteractive ? 'mochi-interactive' : ''
      }`}
      style={{ width: size, height: size }}
    >
      {/* Click particle burst (pure CSS + SVG, auto-clears after animation) */}
      {particles.map((particle) => (
        <span
          key={particle.id}
          aria-hidden="true"
          className="pointer-events-none absolute z-20 mochi-anim-particle"
          style={
            {
              left: particle.left,
              top: particle.top,
              '--px': particle.px,
              '--py': particle.py,
              '--pr': particle.pr,
            } as React.CSSProperties
          }
        >
          {particle.kind === 'heart' ? (
            <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 14s-5.5-3.4-5.5-7.4C2.5 4.4 4.2 3 6 3c1 0 1.7.5 2 1.2C8.3 3.5 9 3 10 3c1.8 0 3.5 1.4 3.5 3.6C13.5 10.6 8 14 8 14Z"
                fill={particle.fallbackColor}
                stroke="#FFFFFF"
                strokeWidth="1.5"
                style={{ fill: particle.color, stroke: 'var(--mochi-white, #FFFFFF)' }}
              />
            </svg>
          ) : (
            <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 1.5 9.8 5.6l4.2.5-3.1 2.9.8 4.2L8 11.1 4.3 13.2l.8-4.2L2 6.1l4.2-.5L8 1.5Z"
                fill={particle.fallbackColor}
                stroke="#FFFFFF"
                strokeWidth="1.4"
                strokeLinejoin="round"
                style={{ fill: particle.color, stroke: 'var(--mochi-white, #FFFFFF)' }}
              />
            </svg>
          )}
        </span>
      ))}

      <svg
        key={bounceKey > 0 && isClickedHappy ? `b-${bounceKey}` : 'steady'}
        viewBox="0 0 96 96"
        width={size}
        height={size}
        fill="none"
        className={`overflow-visible transition-transform duration-200 mochi-hover-target ${bodyAnimClass}`}
        aria-hidden="true"
        focusable="false"
      >
        {/* Ground shadow */}
        <ellipse
          cx="48"
          cy="86"
          rx="27"
          ry="4.5"
          fill="#E0E5D5"
          opacity="0.65"
          style={{ fill: 'var(--mochi-cream-dark, #E0E5D5)' }}
        />

        {/* Mochi plump body */}
        <path
          d="M12 62 C12 36 28 22 48 22 C68 22 84 36 84 62 C84 76 70 84 48 84 C26 84 12 76 12 62 Z"
          fill="#FFFFFF"
          stroke="#3A2A22"
          strokeWidth="3.2"
          strokeLinejoin="round"
          style={{
            fill: 'var(--mochi-white, #FFFFFF)',
            stroke: 'var(--mochi-cocoa-dark, #3A2A22)',
          }}
        />

        {/* Subtle warm highlight */}
        <path
          d="M24 44 C26 36 33 31 41 29"
          fill="none"
          stroke="#FAF5EA"
          strokeWidth="3.2"
          strokeLinecap="round"
          style={{ stroke: 'var(--mochi-cream-soft, #FAF5EA)' }}
        />

        {/* Head leaf */}
        <path
          d="M41 24 C39 12 49 6 59 10 C59 18 53 24 41 24 Z"
          fill="#8EC8A5"
          stroke="#3A2A22"
          strokeWidth="3"
          strokeLinejoin="round"
          style={{
            fill: 'var(--mochi-leaf, #8EC8A5)',
            stroke: 'var(--mochi-cocoa-dark, #3A2A22)',
          }}
        />
        <path
          d="M44 21 Q50 16 55 13"
          fill="none"
          stroke="#4A6F52"
          strokeWidth="1.6"
          strokeLinecap="round"
          style={{ stroke: 'var(--mochi-sage-dark, #4A6F52)' }}
        />

        {/* IDLE / LOADING expressions (with blink) */}
        {(activeExpression === 'idle' || activeExpression === 'loading') && (
          <>
            <g className={activeExpression === 'idle' ? 'mochi-anim-blink' : ''}>
              <circle
                cx="36"
                cy="57"
                r="3.6"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="60"
                cy="57"
                r="3.6"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="34.9"
                cy="55.6"
                r="1.1"
                fill="#FFFFFF"
                style={{ fill: 'var(--mochi-white, #FFFFFF)' }}
              />
              <circle
                cx="58.9"
                cy="55.6"
                r="1.1"
                fill="#FFFFFF"
                style={{ fill: 'var(--mochi-white, #FFFFFF)' }}
              />
            </g>
            <ellipse
              cx="27.5"
              cy="66.5"
              rx="6.2"
              ry="4"
              fill="#F5A3A3"
              className="mochi-anim-blush"
              style={{ fill: 'var(--mochi-blush, #F5A3A3)' }}
            />
            <ellipse
              cx="68.5"
              cy="66.5"
              rx="6.2"
              ry="4"
              fill="#F5A3A3"
              className="mochi-anim-blush"
              style={{ fill: 'var(--mochi-blush, #F5A3A3)' }}
            />
            <path
              d="M43 65.5 Q48 70.5 53 65.5"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3"
              strokeLinecap="round"
              style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
            />
            {activeExpression === 'loading' && (
              <>
                <circle
                  cx="13"
                  cy="28"
                  r="2.6"
                  fill="#88C9A1"
                  opacity="0.85"
                  style={{ fill: 'var(--mochi-sage, #88C9A1)' }}
                />
                <circle
                  cx="83"
                  cy="30"
                  r="2.2"
                  fill="#F7D98C"
                  opacity="0.9"
                  style={{ fill: 'var(--mochi-amber-soft, #F7D98C)' }}
                />
              </>
            )}
          </>
        )}

        {/* HAPPY expression (^ ^ eyes + open joyful smile) */}
        {activeExpression === 'happy' && (
          <>
            <path
              d="M31 58 Q36 51.5 41 58"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3.1"
              strokeLinecap="round"
              style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
            />
            <path
              d="M55 58 Q60 51.5 65 58"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3.1"
              strokeLinecap="round"
              style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
            />
            <ellipse
              cx="27"
              cy="66.5"
              rx="6.6"
              ry="4.3"
              fill="#F5A3A3"
              opacity="0.9"
              style={{ fill: 'var(--mochi-blush, #F5A3A3)' }}
            />
            <ellipse
              cx="69"
              cy="66.5"
              rx="6.6"
              ry="4.3"
              fill="#F5A3A3"
              opacity="0.9"
              style={{ fill: 'var(--mochi-blush, #F5A3A3)' }}
            />
            <path
              d="M41.5 64.5 Q48 74 54.5 64.5 Z"
              fill="#F5A3A3"
              stroke="#3A2A22"
              strokeWidth="2.6"
              strokeLinejoin="round"
              style={{
                fill: 'var(--mochi-blush, #F5A3A3)',
                stroke: 'var(--mochi-cocoa-dark, #3A2A22)',
              }}
            />
          </>
        )}

        {/* SLEEPY expression (closed eyes + floating Zzz) */}
        {activeExpression === 'sleepy' && (
          <>
            <path
              d="M31 58 Q36 62 41 58"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3"
              strokeLinecap="round"
              style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
            />
            <path
              d="M55 58 Q60 62 65 58"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3"
              strokeLinecap="round"
              style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
            />
            <ellipse
              cx="27.5"
              cy="67"
              rx="5.8"
              ry="3.8"
              fill="#F5A3A3"
              opacity="0.55"
              style={{ fill: 'var(--mochi-blush, #F5A3A3)' }}
            />
            <ellipse
              cx="68.5"
              cy="67"
              rx="5.8"
              ry="3.8"
              fill="#F5A3A3"
              opacity="0.55"
              style={{ fill: 'var(--mochi-blush, #F5A3A3)' }}
            />
            <path
              d="M44.5 67.5 Q48 70.5 51.5 67.5"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="2.8"
              strokeLinecap="round"
              style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
            />
            <text
              x="68"
              y="31"
              fill="#5A4D41"
              fontSize="11"
              fontWeight="900"
              className="mochi-anim-zzz"
              style={{ fill: 'var(--mochi-cocoa, #5A4D41)' }}
            >
              z
            </text>
            <text
              x="77"
              y="20"
              fill="#5A4D41"
              fontSize="14"
              fontWeight="900"
              className="mochi-anim-zzz-delayed"
              style={{ fill: 'var(--mochi-cocoa, #5A4D41)' }}
            >
              Z
            </text>
          </>
        )}
      </svg>
    </span>
  );

  if (!isInteractive) {
    return (
      <span
        role="img"
        aria-label={ariaLabel}
        className={`inline-flex items-center justify-center shrink-0 ${className}`}
      >
        {svgContent}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={triggerHappyReaction}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      aria-label={ariaLabel}
      title="點一下跟 Mochi 打招呼"
      className={`inline-flex items-center justify-center shrink-0 bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[color:var(--mochi-sage-deep,#2D4A3A)] focus-visible:outline-offset-2 rounded-full ${className}`}
    >
      {svgContent}
    </button>
  );
};
