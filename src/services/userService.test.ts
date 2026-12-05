import { describe, it, expect } from 'vitest';
import { getInitials, mapFirebaseAuthError } from './userService';

describe('userService helpers', () => {
  it('maps Firebase auth error codes to expected Traditional Chinese messages', () => {
    expect(mapFirebaseAuthError({ code: 'auth/invalid-credential' })).toBe('Email 或密碼不正確');
    expect(mapFirebaseAuthError({ code: 'auth/wrong-password' })).toBe('Email 或密碼不正確');
    expect(mapFirebaseAuthError({ code: 'auth/user-not-found' })).toBe('Email 或密碼不正確');
    expect(mapFirebaseAuthError({ code: 'auth/email-already-in-use' })).toBe('這個 Email 已經註冊過');
    expect(mapFirebaseAuthError({ code: 'auth/weak-password' })).toBe('密碼至少需要 6 個字元');
    expect(mapFirebaseAuthError({ code: 'auth/too-many-requests' })).toBe('嘗試次數過多，請稍後再試');
    expect(mapFirebaseAuthError({ code: 'auth/account-exists-with-different-credential' })).toBe(
      '這個 Email 已用其他登入方式註冊，請改用原本的方式登入'
    );
  });

  it('returns null when user cancels Google popup', () => {
    expect(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' })).toBeNull();
    expect(mapFirebaseAuthError({ code: 'auth/cancelled-popup-request' })).toBeNull();
  });

  it('extracts uppercase initials from displayName or email', () => {
    expect(getInitials('Anita Lin', 'anita@example.com')).toBe('AN');
    expect(getInitials('', 'show760525@gmail.com')).toBe('SH');
    expect(getInitials('', '')).toBe('TM');
  });
});
