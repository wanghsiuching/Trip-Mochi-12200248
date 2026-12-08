import { useState } from 'react';
import { Member, TripLimits } from '../types';
import { defaultAvatarId, parseAvatarId } from '../src/avatar/avatarSvg';
import { addTripItem, updateTripField } from '../services/tripService';
import { formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import { hasDuplicateMemberName, resolveParticipantIds } from '../src/utils/participants';
import { randomId, randomInt } from '../utils/secureRandom';

export const useMembersData = (
  currentTripId: string,
  onError?: (message: string) => void,
  tripLimits?: TripLimits | null
) => {
  const [members, setMembers] = useState<Member[]>([]);

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onError?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const handleAddMember = (name: string, avatar?: string | null): boolean => {
    if (!ensureEditable()) return false;
    const trimmed = name.trim();
    if (!trimmed) {
      onError?.('請輸入成員姓名');
      return false;
    }
    if (hasDuplicateMemberName(trimmed, members)) {
      onError?.('成員名稱不可重複，請使用不同姓名');
      return false;
    }
    const fruits = [
      '🍎', '🍏', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐',
      '🍈', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅', '🥑', '🍆',
      '🥕', '🌽', '🌶️', '🫑', '🥒', '🥬', '🥦', '🍄', '栗', '🌰'
    ];
    const randomFruit = fruits[randomInt(fruits.length)];
    const parsed = parseAvatarId(avatar);
    const finalAvatar = parsed ? avatar! : defaultAvatarId(trimmed || randomId('member'));
    addTripItem(currentTripId, 'members', {
      id: randomId(),
      name: trimmed,
      avatar: finalAvatar,
      fruit: randomFruit
    }).catch((err) => {
      console.error('Failed to add member:', err);
      onError?.(formatTripErrorMessage(err));
    });
    return true;
  };

  const handleUpdateMember = (updated: Member): boolean => {
    if (!ensureEditable()) return false;
    const trimmed = updated.name.trim();
    if (!trimmed) {
      onError?.('請輸入成員姓名');
      return false;
    }
    if (hasDuplicateMemberName(trimmed, members, updated.id)) {
      onError?.('成員名稱不可重複，請使用不同姓名');
      return false;
    }
    const normalized = { ...updated, name: trimmed };
    updateTripField(currentTripId, 'members', members.map(m => m.id === normalized.id ? normalized : m)).catch((err) => {
      console.error('Failed to update member:', err);
      onError?.(formatTripErrorMessage(err));
    });
    return true;
  };

  const handleDeleteMember = (id: string) => {
    if (!ensureEditable()) return;
    if (members.length > 1) {
      updateTripField(currentTripId, 'members', members.filter(m => m.id !== id)).catch((err) => {
        console.error('Failed to delete member:', err);
        onError?.(formatTripErrorMessage(err));
      });
    }
  };

  const getMemberNames = (ids?: string[]) => {
    if (!ids || ids.length === 0) return '';
    return resolveParticipantIds(ids, members).participantNames.join(', ');
  };

  return {
    members,
    setMembers,
    handleAddMember,
    handleUpdateMember,
    handleDeleteMember,
    getMemberNames
  };
};
