import React, { useEffect, useRef, useState } from 'react';
import { getRunDuration, MONKEY_RUN_SVG, MONKEY_VIEWBOX } from '../src/utils/monkeyRun';

export interface MonkeyRunLaneProps {
  className?: string;
  height?: number;
  ariaLabel?: string;
  showRoad?: boolean;
}

const RUNNER_WIDTH = 110;

export const MonkeyRunLane: React.FC<MonkeyRunLaneProps> = ({
  className,
  height = 112,
  ariaLabel = '小猴在跑道上來回跑',
  showRoad = false,
}) => {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const [laneWidth, setLaneWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );

  useEffect(() => {
    const el = laneRef.current;

    const updateWidth = (measured?: number) => {
      const next =
        measured && measured > 0
          ? measured
          : el && el.clientWidth > 0
            ? el.clientWidth
            : el && el.getBoundingClientRect().width > 0
              ? el.getBoundingClientRect().width
              : typeof window !== 'undefined'
                ? window.innerWidth
                : 390;
      setLaneWidth(next);
    };

    updateWidth();

    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const entryWidth = entries[0]?.contentRect?.width;
        updateWidth(entryWidth);
      });
      observer.observe(el);
    }

    const handleWindowResize = () => updateWidth();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', handleWindowResize);
    }

    return () => {
      observer?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleWindowResize);
      }
    };
  }, []);

  const range = Math.max(0, Math.round(laneWidth - RUNNER_WIDTH));
  const duration = getRunDuration(range);

  return (
    <div
      ref={laneRef}
      className={className ? `pk-lane ${className}` : 'pk-lane'}
      role="img"
      aria-label={ariaLabel}
      style={{ height }}
    >
      {showRoad && <div className="pk-road" />}
      <div
        className="pk-runner"
        style={{
          ['--run' as string]: `${range}px`,
          animationDuration: `${duration}s`,
        }}
      >
        <svg
          className="pk"
          viewBox={MONKEY_VIEWBOX}
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: MONKEY_RUN_SVG }}
        />
      </div>
    </div>
  );
};
