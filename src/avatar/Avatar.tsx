import React, { useMemo } from 'react';
import { avatarSvg, defaultAvatarId, parseAvatarId } from './avatarSvg';

interface AvatarProps {
  /** 資料庫存的代碼，例如 "mini-13"。空值或格式錯誤時，用 seed 算出固定的預設頭像。 */
  id?: string | null;
  /** 沒有 id 時用來算預設頭像的字串，通常是成員名字。 */
  seed: string;
  /** 邊長，單位 px。 */
  size?: number;
  className?: string;
}

/** 成員頭像。內容是程式畫出來的 SVG，不含使用者輸入，所以可以安全地用 dangerouslySetInnerHTML。 */
export function Avatar({ id, seed, size = 40, className }: AvatarProps) {
  const svg = useMemo(() => {
    const parsed = parseAvatarId(id) ?? parseAvatarId(defaultAvatarId(seed));
    return parsed ? avatarSvg(parsed.style, parsed.index) : '';
  }, [id, seed]);

  return (
    <span
      className={className}
      style={{ display: 'inline-block', width: size, height: size, flex: 'none', lineHeight: 0 }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
