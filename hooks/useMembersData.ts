import { useState } from 'react';
import { Member } from '../types';
import { defaultAvatarId, parseAvatarId } from '../src/avatar/avatarSvg';
import { addTripItem, updateTripField } from '../services/tripService';
import { formatTripErrorMessage } from '../src/utils/tripLimits';

export const useMembersData = (
  currentTripId: string,
  onError?: (message: string) => void
) => {
  const [members, setMembers] = useState<Member[]>([]);

  const handleAddMember = (name: string, avatar?: string | null) => {
    const fruits = [
      '🍎', '🍏', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', 
      '🍈', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅', '🥑', '🍆',
      '🥕', '🌽', '🌶️', '🫑', '🥒', '🥬', '🥦', '🍄', '栗', '🌰'
    ];
    const randomFruit = fruits[Math.floor(Math.random() * fruits.length)];
    const parsed = parseAvatarId(avatar);
    const finalAvatar = parsed ? avatar! : defaultAvatarId(name || `member-${Date.now()}`);
    addTripItem(currentTripId, 'members', { 
      id: Date.now().toString(), 
      name, 
      avatar: finalAvatar, 
      fruit: randomFruit 
    }).catch((err) => {
      console.error('Failed to add member:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleUpdateMember = (updated: Member) => {
    updateTripField(currentTripId, 'members', members.map(m => m.id === updated.id ? updated : m)).catch((err) => {
      console.error('Failed to update member:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleDeleteMember = (id: string) => {
    if (members.length > 1) {
      updateTripField(currentTripId, 'members', members.filter(m => m.id !== id)).catch((err) => {
        console.error('Failed to delete member:', err);
        onError?.(formatTripErrorMessage(err));
      });
    }
  };

  const getMemberNames = (ids?: string[]) => {
    if (!ids || ids.length === 0) return '';
    return ids.map(id => members.find(m => m.id === id)?.name).filter(Boolean).join(', ');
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
