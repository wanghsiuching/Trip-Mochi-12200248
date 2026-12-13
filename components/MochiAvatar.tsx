import React, { useEffect, useRef, useState } from 'react';

export type MochiVariant =
  | 'idle'
  | 'happy'
  | 'sleepy'
  | 'loading'
  | 'hello'
  | 'travel'
  | 'eat'
  | 'celebrate'
  | 'think'
  | 'surprised'
  | 'sad'
  | 'search';

export interface MochiAvatarProps {
  size?: number | string;
  variant?: MochiVariant;
  interactive?: boolean;
  label?: string;
  ariaLabel?: string;
  className?: string;
  staticMotion?: boolean;
  onClick?: () => void;
}

const DEFAULT_LABELS: Record<MochiVariant, string> = {
  idle: '待機中的 Mochi',
  happy: '開心的 Mochi',
  sleepy: '想睡的 Mochi',
  loading: '載入中的 Mochi',
  hello: '揮手的 Mochi',
  travel: '拖著行李的 Mochi',
  eat: '吃糰子的 Mochi',
  celebrate: '慶祝的 Mochi',
  think: '思考的 Mochi',
  surprised: '驚訝的 Mochi',
  sad: '難過的 Mochi',
  search: '搜尋中的 Mochi',
};

interface FloatingHeart {
  id: number;
  left: string;
  delay: string;
}

const HEART_PRESETS: Omit<FloatingHeart, 'id'>[] = [
  { left: '16%', delay: '0s' },
  { left: '46%', delay: '0.16s' },
  { left: '72%', delay: '0.3s' },
];

const BODY_PATH =
  'M14 78 C14 46 34 28 60 28 C86 28 106 46 106 78 C106 98 88 108 60 108 C32 108 14 98 14 78 Z';
const LEAF_PATH =
  'M56 30 C52 16 62 8 76 12 C76 24 70 30 56 30 Z';

export const MochiAvatar: React.FC<MochiAvatarProps> = ({
  size = 120,
  variant = 'idle' as MochiVariant,
  interactive,
  label,
  ariaLabel,
  className = '',
  staticMotion = false,
  onClick,
}) => {
  const isInteractive = interactive ?? (variant === 'idle' || variant === 'happy');
  const [isHovered, setIsHovered] = useState(false);
  const [isClickedHappy, setIsClickedHappy] = useState(false);
  const [bounceKey, setBounceKey] = useState(0);
  const [hearts, setHearts] = useState<FloatingHeart[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
    };
  }, []);

  const triggerHappyReaction = () => {
    if (!isInteractive) return;
    setBounceKey((k) => k + 1);
    setIsClickedHappy(true);

    const stamp = Date.now();
    setHearts(
      HEART_PRESETS.map((preset, idx) => ({
        ...preset,
        id: stamp + idx,
      }))
    );

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setIsClickedHappy(false);
    }, 1800);

    if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
    heartTimerRef.current = setTimeout(() => {
      setHearts([]);
    }, 1450);

    onClick?.();
  };

  const activeVariant: MochiVariant =
    isInteractive && (isClickedHappy || isHovered) ? ('happy' as const) : variant;
  const resolvedLabel = label || ariaLabel || DEFAULT_LABELS[activeVariant];
  const numericWidth = typeof size === 'number' ? size : parseFloat(String(size)) || 120;
  const isCompact = numericWidth < 40;

  const renderStandardBodyAndLeaf = () => (
    <>
      <path
        d={BODY_PATH}
        fill="#FFFFFF"
        stroke="#4A3024"
        strokeWidth="4"
        strokeLinejoin="round"
        style={{ stroke: 'var(--tm-brown, #4A3024)' }}
      />
      <g className="mo-leaf">
        <path
          d={LEAF_PATH}
          fill="#8EC8A5"
          stroke="#4A3024"
          strokeWidth="4"
          strokeLinejoin="round"
          style={{ fill: 'var(--tm-leaf, #8EC8A5)', stroke: 'var(--tm-brown, #4A3024)' }}
        />
      </g>
    </>
  );

  const renderShadow = () => (
    <ellipse
      className="mo-shadow"
      cx="60"
      cy="113"
      rx="34"
      ry="5"
      fill="#4A3024"
      opacity="0.14"
      style={{ fill: 'var(--tm-brown, #4A3024)' }}
    />
  );

  const renderSvg = () => {
    switch (activeVariant) {
      case 'happy':
        return (
          <svg
            key={bounceKey > 0 && isClickedHappy ? `once-${bounceKey}` : 'happy'}
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className={isClickedHappy ? 'mo-once' : 'mo-hop'}>
              {renderStandardBodyAndLeaf()}
              <path
                d="M38 72 Q44 62 50 72 M70 72 Q76 62 82 72"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="4"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="32"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="88"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <path
                d="M52 78 Q60 96 68 78 Z"
                fill="#8A3F35"
                stroke="#3A2A22"
                strokeWidth="2.5"
                strokeLinejoin="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <ellipse cx="60" cy="85" rx="4" ry="2.2" fill="#F08A8A" />
            </g>
          </svg>
        );

      case 'sleepy':
        return (
          <svg
            className="mo"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-slow">
              {renderStandardBodyAndLeaf()}
              <path
                d="M38 70 Q44 77 50 70 M70 70 Q76 77 82 70"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="3.6"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="32"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="88"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <path
                d="M56 83 Q60 86 64 83"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="3"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
            </g>
            <text
              className="mo-z"
              x="92"
              y="40"
              fontSize="12"
              fontWeight="900"
              fill="#47634F"
              fontFamily="Zen Maru Gothic, sans-serif"
              style={{ fill: 'var(--tm-sage-d, #47634F)' }}
            >
              z
            </text>
            <text
              className="mo-z mo-z2"
              x="101"
              y="28"
              fontSize="15"
              fontWeight="900"
              fill="#47634F"
              fontFamily="Zen Maru Gothic, sans-serif"
              style={{ fill: 'var(--tm-sage-d, #47634F)' }}
            >
              z
            </text>
            <text
              className="mo-z mo-z3"
              x="110"
              y="14"
              fontSize="19"
              fontWeight="900"
              fill="#47634F"
              fontFamily="Zen Maru Gothic, sans-serif"
              style={{ fill: 'var(--tm-sage-d, #47634F)' }}
            >
              Z
            </text>
          </svg>
        );

      case 'loading':
        return (
          <div className="inline-flex flex-col items-center gap-1 w-full">
            <svg
              className="mo"
              viewBox="-14 -16 148 140"
              role="img"
              aria-label={resolvedLabel}
              focusable="false"
            >
              {renderShadow()}
              <g className="mo-wobble">
                {renderStandardBodyAndLeaf()}
                <ellipse
                  className="mo-eye"
                  cx="48"
                  cy="70"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <ellipse
                  className="mo-eye"
                  cx="80"
                  cy="70"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <circle
                  cx="32"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <circle
                  cx="88"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <circle
                  cx="64"
                  cy="83"
                  r="3.2"
                  fill="none"
                  stroke="#3A2A22"
                  strokeWidth="3"
                  style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
              </g>
            </svg>
            {!isCompact && (
              <span aria-hidden="true" className="inline-flex items-center gap-1.5 leading-none">
                <span className="mo-dot" />
                <span className="mo-dot" />
                <span className="mo-dot" />
              </span>
            )}
          </div>
        );

      case 'hello':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-float">
              <g className="mo-wave">
                <ellipse
                  cx="108"
                  cy="70"
                  rx="9"
                  ry="13"
                  fill="#FFFFFF"
                  stroke="#4A3024"
                  strokeWidth="4"
                  style={{ stroke: 'var(--tm-brown, #4A3024)' }}
                />
              </g>
              {renderStandardBodyAndLeaf()}
              <ellipse
                className="mo-eye"
                cx="44"
                cy="70"
                rx="4.6"
                ry="5.2"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <ellipse
                className="mo-eye"
                cx="76"
                cy="70"
                rx="4.6"
                ry="5.2"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="32"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="88"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <path
                d="M52 78 Q60 94 68 78 Z"
                fill="#8A3F35"
                stroke="#3A2A22"
                strokeWidth="2.5"
                strokeLinejoin="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
            </g>
          </svg>
        );

      case 'travel':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-walk">
              {renderStandardBodyAndLeaf()}
              <ellipse
                className="mo-eye"
                cx="44"
                cy="68"
                rx="4.6"
                ry="5.2"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <ellipse
                className="mo-eye"
                cx="76"
                cy="68"
                rx="4.6"
                ry="5.2"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="32"
                cy="78"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="88"
                cy="78"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <path
                d="M53 77 Q60 84 67 77"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="3.2"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <path
                d="M22 92 Q60 104 98 92 L96 102 Q60 114 24 102 Z"
                fill="#F6B7B7"
                stroke="#4A3024"
                strokeWidth="3.4"
                strokeLinejoin="round"
                style={{ fill: 'var(--tm-blush, #F6B7B7)', stroke: 'var(--tm-brown, #4A3024)' }}
              />
            </g>
            <g className="mo-swing" style={{ transformOrigin: '112px 70px' }}>
              <path
                d="M112 70 V84"
                stroke="#4A3024"
                strokeWidth="3.4"
                strokeLinecap="round"
                fill="none"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <rect
                x="100"
                y="84"
                width="24"
                height="22"
                rx="5"
                fill="#F7C948"
                stroke="#4A3024"
                strokeWidth="3.4"
                style={{ fill: 'var(--tm-yellow, #F7C948)', stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <path
                d="M108 84 V106 M116 84 V106"
                stroke="#4A3024"
                strokeWidth="2.4"
                fill="none"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
            </g>
          </svg>
        );

      case 'eat':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-float">
              {renderStandardBodyAndLeaf()}
              <path
                d="M38 70 Q44 62 50 70 M70 70 Q76 62 82 70"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="4"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="32"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="88"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <g className="mo-chew">
                <ellipse
                  cx="60"
                  cy="82"
                  rx="6"
                  ry="5"
                  fill="#8A3F35"
                  stroke="#3A2A22"
                  strokeWidth="2.4"
                  style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
              </g>
              <path
                d="M112 62 L84 96"
                stroke="#4A3024"
                strokeWidth="3.4"
                strokeLinecap="round"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <circle
                cx="108"
                cy="67"
                r="7.5"
                fill="#F6B7B7"
                stroke="#4A3024"
                strokeWidth="3.2"
                style={{ fill: 'var(--tm-blush, #F6B7B7)', stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <circle
                cx="100"
                cy="77"
                r="7.5"
                fill="#FFFFFF"
                stroke="#4A3024"
                strokeWidth="3.2"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <circle
                cx="92"
                cy="87"
                r="7.5"
                fill="#8EC8A5"
                stroke="#4A3024"
                strokeWidth="3.2"
                style={{ fill: 'var(--tm-leaf, #8EC8A5)', stroke: 'var(--tm-brown, #4A3024)' }}
              />
            </g>
          </svg>
        );

      case 'celebrate':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g aria-hidden="true">
              <rect
                className="mo-fall"
                x="8"
                y="0"
                width="7"
                height="12"
                rx="2"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <rect
                className="mo-fall"
                style={{ animationDelay: '.4s', fill: 'var(--tm-yellow, #F7C948)' }}
                x="34"
                y="-8"
                width="7"
                height="12"
                rx="2"
                fill="#F7C948"
              />
              <rect
                className="mo-fall"
                style={{ animationDelay: '.9s', fill: 'var(--tm-sage, #9DB8A3)' }}
                x="64"
                y="-4"
                width="7"
                height="12"
                rx="2"
                fill="#9DB8A3"
              />
              <rect
                className="mo-fall"
                style={{ animationDelay: '.2s', fill: 'var(--tm-sky, #BFE3F2)' }}
                x="92"
                y="-6"
                width="7"
                height="12"
                rx="2"
                fill="#BFE3F2"
              />
              <rect
                className="mo-fall"
                style={{ animationDelay: '1.2s', fill: 'var(--tm-blush, #F6B7B7)' }}
                x="112"
                y="2"
                width="7"
                height="12"
                rx="2"
                fill="#F6B7B7"
              />
              <circle
                className="mo-fall"
                style={{ animationDelay: '.7s' }}
                cx="50"
                cy="-6"
                r="4"
                fill="#F08A8A"
              />
              <circle
                className="mo-fall"
                style={{ animationDelay: '1.5s', fill: 'var(--tm-yellow, #F7C948)' }}
                cx="104"
                cy="-8"
                r="4"
                fill="#F7C948"
              />
            </g>
            <g className="mo-hop">
              {renderStandardBodyAndLeaf()}
              <path
                d="M38 72 Q44 62 50 72 M70 72 Q76 62 82 72"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="4"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="32"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="88"
                cy="80"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <path
                d="M50 78 Q60 98 70 78 Z"
                fill="#8A3F35"
                stroke="#3A2A22"
                strokeWidth="2.5"
                strokeLinejoin="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <ellipse cx="60" cy="87" rx="4.5" ry="2.4" fill="#F08A8A" />
            </g>
          </svg>
        );

      case 'think':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-float">
              <g className="mo-squash">
                {renderStandardBodyAndLeaf()}
                <ellipse
                  className="mo-eye"
                  cx="49"
                  cy="64"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <ellipse
                  className="mo-eye"
                  cx="81"
                  cy="64"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <circle
                  cx="32"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <circle
                  cx="88"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <path
                  d="M56 84 Q62 80 68 84"
                  fill="none"
                  stroke="#3A2A22"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
              </g>
            </g>
            <g className="mo-pop">
              <ellipse
                cx="112"
                cy="14"
                rx="15"
                ry="13"
                fill="#FFFFFF"
                stroke="#4A3024"
                strokeWidth="3.2"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <circle
                cx="98"
                cy="30"
                r="3.4"
                fill="#FFFFFF"
                stroke="#4A3024"
                strokeWidth="2.6"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <text
                x="112"
                y="21"
                textAnchor="middle"
                fontSize="19"
                fontWeight="900"
                fill="#47634F"
                fontFamily="Zen Maru Gothic, sans-serif"
                style={{ fill: 'var(--tm-sage-d, #47634F)' }}
              >
                ?
              </text>
            </g>
          </svg>
        );

      case 'surprised':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-shake">
              {renderStandardBodyAndLeaf()}
              <ellipse
                cx="44"
                cy="68"
                rx="7"
                ry="8.5"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <ellipse
                cx="76"
                cy="68"
                rx="7"
                ry="8.5"
                fill="#3A2A22"
                style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle cx="46" cy="65" r="2.4" fill="#FFFFFF" />
              <circle cx="78" cy="65" r="2.4" fill="#FFFFFF" />
              <circle
                cx="30"
                cy="82"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="90"
                cy="82"
                r="6.5"
                fill="#F6B7B7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <ellipse
                cx="60"
                cy="88"
                rx="5"
                ry="6.5"
                fill="#8A3F35"
                stroke="#3A2A22"
                strokeWidth="2.4"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <path
                d="M100 40 q6 8 0 14 q-6-6 0-14z"
                fill="#BFE3F2"
                stroke="#4A3024"
                strokeWidth="2.6"
                strokeLinejoin="round"
                style={{ fill: 'var(--tm-sky, #BFE3F2)', stroke: 'var(--tm-brown, #4A3024)' }}
              />
            </g>
            <text
              x="116"
              y="14"
              fontSize="26"
              fontWeight="900"
              fill="#F08A8A"
              fontFamily="Zen Maru Gothic, sans-serif"
            >
              !
            </text>
          </svg>
        );

      case 'sad':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g
              className="mo-slow"
              style={{ animation: 'moSquash 5s ease-in-out infinite', transformOrigin: '50% 100%' }}
            >
              <path
                d="M14 80 C14 50 34 34 60 34 C86 34 106 50 106 80 C106 99 88 108 60 108 C32 108 14 99 14 80 Z"
                fill="#FFFFFF"
                stroke="#4A3024"
                strokeWidth="4"
                strokeLinejoin="round"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <g className="mo-sag">
                <path
                  d="M56 36 C52 22 62 14 76 18 C76 30 70 36 56 36 Z"
                  fill="#8EC8A5"
                  stroke="#4A3024"
                  strokeWidth="4"
                  strokeLinejoin="round"
                  style={{ fill: 'var(--tm-leaf, #8EC8A5)', stroke: 'var(--tm-brown, #4A3024)' }}
                />
              </g>
              <path
                d="M37 72 Q44 66 51 72 M69 72 Q76 66 83 72"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="3.8"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <circle
                cx="32"
                cy="84"
                r="6.5"
                fill="#F6B7B7"
                opacity="0.7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <circle
                cx="88"
                cy="84"
                r="6.5"
                fill="#F6B7B7"
                opacity="0.7"
                style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
              />
              <path
                d="M53 92 Q60 85 67 92"
                fill="none"
                stroke="#3A2A22"
                strokeWidth="3.2"
                strokeLinecap="round"
                style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
              />
              <path
                className="mo-tear"
                d="M44 78 q4 6 0 9 q-4-3 0-9z"
                fill="#BFE3F2"
                stroke="#4A3024"
                strokeWidth="2.2"
                strokeLinejoin="round"
                style={{ fill: 'var(--tm-sky, #BFE3F2)', stroke: 'var(--tm-brown, #4A3024)' }}
              />
            </g>
          </svg>
        );

      case 'search':
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-float">
              <g className="mo-squash">
                {renderStandardBodyAndLeaf()}
                <ellipse
                  className="mo-eye"
                  cx="44"
                  cy="70"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <ellipse
                  className="mo-eye"
                  cx="76"
                  cy="70"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <circle
                  cx="32"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <circle
                  cx="88"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <path
                  d="M54 82 Q60 86 66 82"
                  fill="none"
                  stroke="#3A2A22"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
              </g>
            </g>
            <g className="mo-search">
              <circle
                cx="60"
                cy="66"
                r="19"
                fill="#BFE3F2"
                fillOpacity="0.45"
                stroke="#4A3024"
                strokeWidth="4"
                style={{ fill: 'var(--tm-sky, #BFE3F2)', stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <path
                d="M74 80 L92 98"
                stroke="#4A3024"
                strokeWidth="7"
                strokeLinecap="round"
                style={{ stroke: 'var(--tm-brown, #4A3024)' }}
              />
              <path
                d="M49 58 Q53 53 59 53"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          </svg>
        );

      case 'idle':
      default:
        return (
          <svg
            className="mo mochi-hover-target"
            viewBox="-14 -16 148 140"
            role="img"
            aria-label={resolvedLabel}
            focusable="false"
          >
            {renderShadow()}
            <g className="mo-float">
              <g className="mo-squash">
                {renderStandardBodyAndLeaf()}
                <ellipse
                  className="mo-eye"
                  cx="44"
                  cy="70"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <ellipse
                  className="mo-eye"
                  cx="76"
                  cy="70"
                  rx="4.6"
                  ry="5.2"
                  fill="#3A2A22"
                  style={{ fill: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
                <circle
                  className="mo-cheek"
                  cx="32"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <circle
                  className="mo-cheek"
                  cx="88"
                  cy="80"
                  r="6.5"
                  fill="#F6B7B7"
                  style={{ fill: 'var(--tm-blush, #F6B7B7)' }}
                />
                <path
                  d="M54 80 Q60 86 66 80"
                  fill="none"
                  stroke="#3A2A22"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  style={{ stroke: 'var(--mochi-cocoa-dark, #3A2A22)' }}
                />
              </g>
            </g>
          </svg>
        );
    }
  };

  const widthStyle = typeof size === 'number' ? `${size}px` : size;

  const content = (
    <span
      className={`relative inline-flex items-center justify-center select-none ${
        isInteractive ? 'mochi-interactive' : ''
      } ${staticMotion ? 'mochi-static' : ''}`}
      style={{ width: widthStyle }}
    >
      {hearts.map((heart) => (
        <svg
          key={heart.id}
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          className="heart z-20"
          style={{ left: heart.left, animationDelay: heart.delay }}
        >
          <path
            d="M12 21s-7.5-4.8-9.5-9.7C.9 7.3 3.4 3.5 7.4 3.5c2.2 0 3.9 1.2 4.6 2.7.7-1.5 2.4-2.7 4.6-2.7 4 0 6.5 3.8 4.9 7.8C19.5 16.2 12 21 12 21Z"
            fill="#F6B7B7"
            stroke="#4A3024"
            strokeWidth="1.8"
            style={{ fill: 'var(--tm-blush, #F6B7B7)', stroke: 'var(--tm-brown, #4A3024)' }}
          />
        </svg>
      ))}
      {renderSvg()}
    </span>
  );

  if (!isInteractive) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`}>
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={triggerHappyReaction}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      aria-label={resolvedLabel}
      title="點一下跟 Mochi 打招呼"
      className={`inline-flex items-center justify-center shrink-0 bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[color:var(--tm-sage-d,#47634F)] focus-visible:outline-offset-2 rounded-full ${className}`}
    >
      {content}
    </button>
  );
};
