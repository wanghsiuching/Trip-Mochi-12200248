import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../contexts/AuthContext';
import { CONTACT_TEXT, SUPPORT_EMAIL } from '../../constants/contact';
import { isSuperAdminUid } from '../../constants/admin';
import { getInitials } from '../../services/userService';
import { MochiLogo } from '../MochiLogo';
import { MochiAvatar } from '../../../components/MochiAvatar';
import { JournalSticker, WashiTape } from '../../../components/JournalDecorations';

const FONT_STYLE = { fontFamily: "'Noto Sans TC', system-ui, sans-serif" };
const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-[#2D4A3A] focus-visible:outline-offset-2';

const GoogleGIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="flex-shrink-0">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const EyeOpenIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const EyeClosedIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
    <line x1="2" x2="22" y1="2" y2="22" />
  </svg>
);

const InfoCircleIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-shrink-0 mt-0.5">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4" />
    <path d="M12 8h.01" />
  </svg>
);

const AlertCircleIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-shrink-0 mt-0.5">
    <circle cx="12" cy="12" r="10" />
    <line x1="12" x2="12" y1="8" y2="12" />
    <line x1="12" x2="12.01" y1="16" y2="16" />
  </svg>
);

const RefreshIcon: React.FC<{ spinning?: boolean }> = ({ spinning }) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={`flex-shrink-0 ${spinning ? 'animate-spin' : ''}`}
  >
    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
    <path d="M16 16h5v5" />
  </svg>
);


const CloseSvgIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

const MochiSupportMailIcon: React.FC = () => (
  <svg
    viewBox="0 0 40 34"
    width="28"
    height="24"
    aria-hidden="true"
    focusable="false"
    className="flex-shrink-0"
  >
    {/* 頭頂小葉片 */}
    <path
      d="M17.5 8.5 C16.8 3.2 21.5 1.2 25.5 3 C25.2 6.5 22.2 8.8 17.5 8.5 Z"
      fill="#8EC8A5"
      stroke="#5B3A29"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    {/* 麻糬信封本體 */}
    <rect
      x="3"
      y="8"
      width="34"
      height="23"
      rx="9"
      fill="#FFFFFF"
      stroke="#5B3A29"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    {/* 信封折線 */}
    <path
      d="M7 13 L20 22 L33 13"
      fill="none"
      stroke="#5B3A29"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* 麻糬腮紅小圓點 */}
    <ellipse cx="9.5" cy="24.5" rx="2.6" ry="1.7" fill="#F5A3A3" opacity="0.85" />
    <ellipse cx="30.5" cy="24.5" rx="2.6" ry="1.7" fill="#F5A3A3" opacity="0.85" />
    {/* 粉色信封小封蠟 */}
    <circle cx="20" cy="22" r="2.3" fill="#F5A3A3" stroke="#5B3A29" strokeWidth="1.4" />
  </svg>
);

export const AuthLoadingScreen: React.FC = () => (
  <div
    style={FONT_STYLE}
    className="min-h-screen bg-[color:var(--mochi-cream,#F7F4EB)] mochi-dot-grid flex flex-col items-center justify-center px-6 py-10 text-center"
  >
    <div className="w-full max-w-[390px] flex flex-col items-center">
      <MochiAvatar variant="loading" interactive={false} size={96} className="mb-4" ariaLabel="Trip Mochi 載入中" />
      <h1 className="text-[30px] font-bold text-[color:var(--mochi-sage-deep,#2D4A3A)] tracking-[0.06em] leading-tight">Trip Mochi</h1>
      <p className="text-[16px] text-[#5E554C] mt-2">正在確認帳號狀態...</p>
    </div>
  </div>
);

export const AuthErrorScreen: React.FC = () => {
  const { authError, recheckUserStatus, signOutUser, isRechecking } = useAuth();
  return (
    <div
      style={FONT_STYLE}
      className="min-h-screen bg-[#FAF5EA] flex flex-col items-center justify-center px-5 py-8"
    >
      <main className="w-full max-w-[390px] flex flex-col items-center text-center">
        <MochiLogo mood="sad" size={112} className="mb-4" />
        <span className="inline-flex items-center h-[26px] px-3 rounded-full text-[13px] font-bold bg-[#F6DEDE] text-[#8A2A2A] mb-3">
          連線異常
        </span>
        <h1 className="text-[26px] font-bold text-[#2D4A3A] leading-snug mb-2">
          暫時無法讀取帳號資料
        </h1>
        <p className="text-[16px] text-[#5E554C] mb-6 leading-relaxed">
          {authError || '請檢查網路連線與 Firestore 安全規則設定後再試。'}
        </p>
        <div className="w-full space-y-3">
          <button
            type="button"
            onClick={recheckUserStatus}
            disabled={isRechecking}
            className={`w-full h-[48px] rounded-[12px] bg-[#2D4A3A] text-white font-bold text-[16px] flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer ${FOCUS_RING}`}
          >
            <RefreshIcon spinning={isRechecking} />
            <span>{isRechecking ? '檢查中...' : '重試讀取'}</span>
          </button>
          <button
            type="button"
            onClick={signOutUser}
            className={`w-full h-[48px] rounded-[12px] bg-white text-[#2D4A3A] border-[1.5px] border-[#2D4A3A] font-bold text-[16px] cursor-pointer ${FOCUS_RING}`}
          >
            登出
          </button>
        </div>
      </main>
    </div>
  );
};

export const LoginRegisterScreen: React.FC = () => {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, sendPasswordReset, authError, clearAuthError } =
    useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [isForgotMode, setIsForgotMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSentMessage, setResetSentMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const displayedError = localError || authError;

  const handleModeSwitch = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setIsForgotMode(false);
    setLocalError(null);
    setResetSentMessage(null);
    clearAuthError();
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setResetSentMessage(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      if (err instanceof Error && err.message) {
        setLocalError(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSentMessage(null);

    if (!email.trim()) {
      setLocalError('請輸入 Email');
      return;
    }

    if (isForgotMode) {
      setSubmitting(true);
      try {
        await sendPasswordReset(email);
        setResetSentMessage('若此 Email 已註冊，會收到重設密碼的信');
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : '寄送失敗，請稍後再試');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setLocalError('請輸入密碼');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        await registerWithEmail(email, password);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '操作失敗，請稍後再試');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={FONT_STYLE}
      className="min-h-screen bg-[color:var(--mochi-cream,#F7F4EB)] mochi-dot-grid flex flex-col items-center justify-center px-5 py-8 text-[#2B2420]"
    >
      <main className="w-full max-w-[390px] flex flex-col items-center">
        {/* Header Logo & Titles */}
        <div className="relative mb-3 flex items-center justify-center">
          <MochiAvatar variant="idle" size={96} ariaLabel="Trip Mochi 吉祥物" />
          <JournalSticker type="plane" size={20} className="absolute -top-1 -right-4 rotate-12 opacity-90" />
        </div>
        <h1 className="text-[30px] font-bold text-[color:var(--mochi-sage-deep,#2D4A3A)] tracking-[0.06em] leading-tight text-center">
          Trip Mochi
        </h1>
        <p className="text-[16px] text-[#5E554C] mt-1 mb-6 text-center">
          和朋友一起規劃旅程
        </p>

        {/* Main White Card */}
        <div className="relative w-full bg-[color:var(--mochi-white,#FFFFFF)] border border-[#E2D8C4] rounded-[20px] p-5 shadow-sm">
          <WashiTape tone="sage" className="absolute -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
          {/* Segmented Toggle: 登入｜註冊 */}
          <div className="bg-[#EFE7D6] p-1 rounded-[12px] grid grid-cols-2 gap-1 mb-4">
            <button
              type="button"
              aria-pressed={mode === 'login' && !isForgotMode}
              onClick={() => handleModeSwitch('login')}
              className={`min-h-[44px] rounded-[10px] text-[15px] font-bold transition-colors cursor-pointer ${FOCUS_RING} ${
                mode === 'login' && !isForgotMode
                  ? 'bg-[#2D4A3A] text-white shadow-xs'
                  : 'bg-transparent text-[#2B2420] hover:bg-white/50'
              }`}
            >
              登入
            </button>
            <button
              type="button"
              aria-pressed={mode === 'register' && !isForgotMode}
              onClick={() => handleModeSwitch('register')}
              className={`min-h-[44px] rounded-[10px] text-[15px] font-bold transition-colors cursor-pointer ${FOCUS_RING} ${
                mode === 'register' && !isForgotMode
                  ? 'bg-[#2D4A3A] text-white shadow-xs'
                  : 'bg-transparent text-[#2B2420] hover:bg-white/50'
              }`}
            >
              註冊
            </button>
          </div>

          {!isForgotMode && (
            <>
              {/* Google Login Button */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={submitting}
                className={`w-full h-[48px] bg-white border-[1.5px] border-[#8F8473] rounded-[12px] px-4 flex items-center justify-center gap-2.5 text-[16px] font-bold text-[#2B2420] hover:bg-[#FAF5EA] active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer ${FOCUS_RING}`}
              >
                <GoogleGIcon />
                <span>使用 Google 登入</span>
              </button>

              {/* Reserved slot for future social login (e.g. Facebook) - hidden in Phase 1 */}

              {/* Divider */}
              <div className="relative my-4 flex items-center justify-center">
                <div className="border-t border-[#E2D8C4] w-full" />
                <span className="bg-white px-3 text-[13px] font-medium text-[#5E554C] whitespace-nowrap">
                  或使用 Email
                </span>
                <div className="border-t border-[#E2D8C4] w-full" />
              </div>
            </>
          )}

          {isForgotMode && (
            <div className="mb-4">
              <h2 className="text-[18px] font-bold text-[#2D4A3A]">重設密碼</h2>
              <p className="text-[14px] text-[#5E554C] mt-1">
                請輸入你註冊時使用的 Email，我們會寄送重設密碼連結。
              </p>
            </div>
          )}

          {/* Error Notice */}
          {displayedError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-[12px] bg-[#F6DEDE] text-[#8A2A2A] text-[14px] font-bold flex items-start gap-2"
            >
              <AlertCircleIcon />
              <span>{displayedError}</span>
            </div>
          )}

          {/* Password Reset Notice */}
          {resetSentMessage && (
            <div
              role="status"
              className="mb-4 p-3 rounded-[12px] bg-[#DCEFE2] text-[#1E5A38] text-[14px] font-bold flex items-start gap-2"
            >
              <InfoCircleIcon />
              <span>{resetSentMessage}</span>
            </div>
          )}

          <form onSubmit={handleEmailSubmit} noValidate className="space-y-3.5">
            <div>
              <label htmlFor="auth-email" className="block text-[14px] font-bold text-[#2B2420] mb-1.5">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className={`w-full h-[48px] px-3.5 rounded-[12px] border-[1.5px] border-[#8F8473] bg-white text-[16px] text-[#2B2420] placeholder-[#8F8473]/70 ${FOCUS_RING}`}
              />
            </div>

            {!isForgotMode && (
              <div>
                <label htmlFor="auth-password" className="block text-[14px] font-bold text-[#2B2420] mb-1.5">
                  密碼
                </label>
                <div className="relative flex items-center">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? '至少 6 個字元' : '請輸入密碼'}
                    className={`w-full h-[48px] pl-3.5 pr-12 rounded-[12px] border-[1.5px] border-[#8F8473] bg-white text-[16px] text-[#2B2420] placeholder-[#8F8473]/70 ${FOCUS_RING}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                    aria-pressed={showPassword}
                    className={`absolute right-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[10px] text-[#5E554C] hover:text-[#2B2420] cursor-pointer ${FOCUS_RING}`}
                  >
                    {showPassword ? <EyeClosedIcon /> : <EyeOpenIcon />}
                  </button>
                </div>
              </div>
            )}

            {!isForgotMode ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotMode(true);
                    setLocalError(null);
                    setResetSentMessage(null);
                    clearAuthError();
                  }}
                  className={`min-h-[44px] px-2 text-[14px] font-bold text-[#2D4A3A] underline underline-offset-4 hover:opacity-80 cursor-pointer ${FOCUS_RING}`}
                >
                  忘記密碼？
                </button>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotMode(false);
                    setLocalError(null);
                    setResetSentMessage(null);
                  }}
                  className={`min-h-[44px] px-2 text-[14px] font-bold text-[#2D4A3A] underline underline-offset-4 hover:opacity-80 cursor-pointer ${FOCUS_RING}`}
                >
                  返回登入
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`w-full h-[48px] rounded-[12px] bg-[#2D4A3A] text-white text-[16px] font-bold hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer ${FOCUS_RING}`}
            >
              {submitting
                ? '處理中...'
                : isForgotMode
                ? '寄送重設密碼信'
                : mode === 'login'
                ? '登入'
                : '註冊'}
            </button>
          </form>
        </div>

        {/* Bottom Yellow Info Banner */}
        <div className="w-full mt-4 p-3.5 rounded-[14px] bg-[#FFF0C7] text-[#7A4E00] text-[14px] font-medium flex items-start gap-2.5 leading-relaxed">
          <InfoCircleIcon />
          <span>新帳號需經管理員核准後才能使用。註冊後請等候核准通知再回來登入。</span>
        </div>
      </main>
    </div>
  );
};

export const PendingApprovalScreen: React.FC = () => {
  const { userProfile, firebaseUser, isRechecking, recheckNotice, recheckUserStatus, signOutUser } =
    useAuth();

  const email = userProfile?.email || firebaseUser?.email || '';
  const displayName = userProfile?.displayName || firebaseUser?.displayName || email;
  const provider =
    userProfile?.provider ||
    (firebaseUser?.providerData?.some((p) => p?.providerId === 'google.com') ? 'google' : 'password');
  const initials = getInitials(displayName, email);

  return (
    <div
      style={FONT_STYLE}
      className="min-h-screen bg-[color:var(--mochi-cream,#F7F4EB)] mochi-dot-grid flex flex-col items-center justify-center px-5 py-8 text-[#2B2420]"
    >
      <main className="w-full max-w-[390px] flex flex-col items-center text-center">
        <MochiAvatar variant="sleepy" interactive={false} size={116} className="mb-4" ariaLabel="等待核准中的 Mochi" />

        <span className="inline-flex items-center h-[26px] px-3 rounded-full text-[13px] font-bold bg-[#FFF0C7] text-[#7A4E00] mb-3">
          待審核
        </span>

        <h1 className="text-[26px] font-bold text-[#2D4A3A] leading-snug mb-2">
          等待管理員核准
        </h1>
        <p className="text-[16px] text-[#5E554C] leading-relaxed mb-6">
          我們已收到你的註冊。核准後，就能輸入行程碼加入朋友的行程。
        </p>

        {/* Account Card */}
        <div className="w-full bg-white border border-[#E2D8C4] rounded-[18px] p-4 mb-6 flex items-center gap-3.5 text-left shadow-xs">
          <div
            aria-hidden="true"
            className="w-11 h-11 rounded-full bg-[#E3EEE6] text-[#2D4A3A] font-bold text-[15px] flex items-center justify-center flex-shrink-0"
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-bold text-[#2B2420] truncate">{email || displayName}</p>
            <p className="text-[14px] text-[#5E554C] mt-0.5">
              {provider === 'google' ? '以 Google 登入' : '以 Email 登入'}
            </p>
          </div>
        </div>

        {recheckNotice && (
          <div
            role="status"
            className="w-full mb-4 p-3 rounded-[12px] bg-[#EFE7D6] text-[#2B2420] text-[14px] font-medium"
          >
            {recheckNotice}
          </div>
        )}

        <div className="w-full space-y-3">
          <button
            type="button"
            onClick={recheckUserStatus}
            disabled={isRechecking}
            className={`w-full h-[48px] rounded-[12px] bg-[#2D4A3A] text-white text-[16px] font-bold flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer ${FOCUS_RING}`}
          >
            <RefreshIcon spinning={isRechecking} />
            <span>{isRechecking ? '檢查中...' : '重新檢查'}</span>
          </button>

          <button
            type="button"
            onClick={signOutUser}
            className={`w-full h-[48px] rounded-[12px] bg-white text-[#2D4A3A] border-[1.5px] border-[#2D4A3A] text-[16px] font-bold hover:bg-[#E3EEE6]/40 active:scale-[0.99] transition-all cursor-pointer ${FOCUS_RING}`}
          >
            登出
          </button>
        </div>

        <p className="text-[13px] text-[#5E554C] mt-4 leading-relaxed">
          按「重新檢查」才會更新狀態，不需要一直停在這個畫面。
        </p>
      </main>
    </div>
  );
};

export const DisabledOrClosedScreen: React.FC<{ variant: 'disabled' | 'signup-closed' }> = ({
  variant,
}) => {
  const { signOutUser } = useAuth();
  const isDisabled = variant === 'disabled';

  return (
    <div
      style={FONT_STYLE}
      className="min-h-screen bg-[#FAF5EA] flex flex-col items-center justify-center px-5 py-8 text-[#2B2420]"
    >
      <main className="w-full max-w-[390px] flex flex-col items-center text-center">
        <MochiLogo mood="sad" size={120} className="mb-4" />

        <span
          className={`inline-flex items-center h-[26px] px-3 rounded-full text-[13px] font-bold mb-3 ${
            isDisabled ? 'bg-[#F6DEDE] text-[#8A2A2A]' : 'bg-[#EFE7D6] text-[#2B2420]'
          }`}
        >
          {isDisabled ? '已停用' : '暫停註冊'}
        </span>

        <h1 className="text-[26px] font-bold text-[#2D4A3A] leading-snug mb-2">
          {isDisabled ? '這個帳號目前無法使用' : '目前暫停註冊'}
        </h1>

        <p className="text-[16px] text-[#5E554C] leading-relaxed mb-8">
          {isDisabled
            ? `如果你認為這是誤會，請聯絡管理員：${CONTACT_TEXT}`
            : '管理員暫時不接受新帳號，請稍後再試。'}
        </p>

        <button
          type="button"
          onClick={signOutUser}
          className={`w-full h-[48px] rounded-[12px] bg-[#2D4A3A] text-white text-[16px] font-bold hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer ${FOCUS_RING}`}
        >
          登出
        </button>
      </main>
    </div>
  );
};

interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAdminConsole?: () => void;
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({
  isOpen,
  onClose,
  onOpenAdminConsole,
}) => {
  const { firebaseUser, userProfile, signOutUser } = useAuth();

  if (!isOpen) return null;

  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const isSuperAdmin = isSuperAdminUid(uid);
  const email = userProfile?.email || firebaseUser?.email || '';
  const displayName = userProfile?.displayName || firebaseUser?.displayName || email || '旅伴';
  const initials = getInitials(displayName, email);

  const handleSignOut = async () => {
    onClose();
    await signOutUser();
  };

  return createPortal(
    <div
      style={FONT_STYLE}
      className="fixed inset-0 z-[200] bg-[#2B2420]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-settings-title"
        className="w-full sm:max-w-[390px] bg-white border border-[#E2D8C4] rounded-t-[20px] sm:rounded-[20px] p-5 shadow-xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2D8C4] pb-3">
          <div className="flex items-center gap-2.5">
            <h2 id="account-settings-title" className="text-[20px] font-bold text-[#2D4A3A]">
              帳號設定
            </h2>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Trip Mochi 客服聯絡')}`}
              title={`聯絡客服：${SUPPORT_EMAIL}`}
              aria-label={`聯絡客服 Email：${SUPPORT_EMAIL}`}
              className={`h-[36px] px-2 rounded-[12px] bg-[#FAF5EA] border border-[#E2D8C4] hover:border-[#5B3A29]/45 hover:bg-[#EFE7D6] active:scale-95 flex items-center justify-center transition-all ${FOCUS_RING}`}
            >
              <MochiSupportMailIcon />
            </a>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉帳號設定"
            className={`min-w-[44px] min-h-[44px] rounded-full bg-[#FAF5EA] border border-[#E2D8C4] text-[#5E554C] flex items-center justify-center hover:text-[#2B2420] cursor-pointer ${FOCUS_RING}`}
          >
            <CloseSvgIcon />
          </button>
        </div>

        {/* User Info */}
        <div className="flex items-center gap-3.5 bg-[#FAF5EA] border border-[#E2D8C4] rounded-[16px] p-4">
          <div
            aria-hidden="true"
            className="w-12 h-12 rounded-full bg-[#2D4A3A] text-white font-bold text-[16px] flex items-center justify-center flex-shrink-0"
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-bold text-[#2B2420] truncate">{displayName}</p>
            <p className="text-[14px] text-[#5E554C] truncate">{email}</p>
          </div>
          <span className="inline-flex items-center h-[26px] px-2.5 rounded-full text-[13px] font-bold bg-[#DCEFE2] text-[#1E5A38] flex-shrink-0">
            啟用
          </span>
        </div>


        {isSuperAdmin && onOpenAdminConsole && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAdminConsole();
            }}
            className={`w-full h-[48px] rounded-[12px] bg-[#2D4A3A] text-white text-[16px] font-bold hover:opacity-95 cursor-pointer ${FOCUS_RING}`}
          >
            開啟超級管理員後台
          </button>
        )}

        <button
          type="button"
          onClick={handleSignOut}
          className={`w-full h-[48px] rounded-[12px] bg-white border-[1.5px] border-[#8A2A2A] text-[#8A2A2A] text-[16px] font-bold hover:bg-[#F6DEDE]/40 cursor-pointer ${FOCUS_RING}`}
        >
          登出
        </button>
      </div>
    </div>,
    document.body
  );
};
