import React from 'react';
import { MochiAvatar } from './MochiAvatar';
import { getMochiVariantLabel, parseMochiDayIcon } from '../src/utils/dayIcon';

interface DayIconDisplayProps {
  value?: string | null;
  size?: number;
  fallback?: string;
  staticMotion?: boolean;
  className?: string;
}

export const DayIconDisplay: React.FC<DayIconDisplayProps> = ({
  value,
  size = 20,
  fallback = '📍',
  staticMotion = false,
  className = '',
}) => {
  const variant = parseMochiDayIcon(value);

  if (variant) {
    return (
      <MochiAvatar
        variant={variant}
        size={size}
        interactive={false}
        staticMotion={staticMotion}
        label={`Mochi（${getMochiVariantLabel(variant)}）`}
        className={className}
      />
    );
  }

  return (
    <span aria-hidden="true" className={`inline-flex items-center justify-center leading-none ${className}`}>
      {value || fallback}
    </span>
  );
};
