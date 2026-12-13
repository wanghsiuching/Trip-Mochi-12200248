
import React, { useState, useEffect } from 'react';
import { MochiAvatar } from './MochiAvatar';
import { JournalSticker, WashiTape } from './JournalDecorations';

interface LoginViewProps {
  onLogin: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLogin }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [shaking, setShaking] = useState(false);

  // Auto-focus logic or animation effects could go here
  useEffect(() => {
    if (error) {
      setShaking(true);
      const timer = setTimeout(() => {
        setShaking(false);
        setError(false);
        setPin('');
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const handleNumberClick = (num: string) => {
    if (pin.length < 4) {
      setPin(prev => prev + num);
    }
  };

  const handleDelete = () => {
    setPin(prev => prev.slice(0, -1));
  };

  const handleSubmit = () => {
    // Default PIN for public template
    if (pin === '0000') {
      onLogin();
    } else {
      setError(true);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[color:var(--mochi-cream,#F7F4EB)] mochi-dot-grid flex flex-col items-center justify-center p-4">
      <div className={`relative w-full max-w-xs bg-[color:var(--mochi-white,#FFFFFF)] rounded-[2.5rem] p-8 soft-shadow border-4 border-[color:var(--mochi-cream-dark,#E0E5D5)] text-center transition-transform ${shaking ? 'animate-shake' : ''}`}>
        <WashiTape tone="sage" className="absolute -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
        <JournalSticker type="plane" size={20} className="absolute top-5 left-5 -rotate-12 opacity-85" />
        <JournalSticker type="heart" size={18} className="absolute top-5 right-5 rotate-12 opacity-85" />

        <div className="w-24 h-24 bg-[color:var(--mochi-sage-light,#F0F7F4)] rounded-full flex items-center justify-center mx-auto mb-4 border-4 border-[color:var(--mochi-cream-dark,#E0E5D5)] shadow-sm">
          <MochiAvatar size={74} variant="idle" ariaLabel="Trip Mochi 吉祥物" />
        </div>

        <h1 className="text-2xl font-black text-[color:var(--mochi-sage-deep,#2D4A3A)] mb-1 tracking-[0.07em]">Trip Mochi</h1>
        <p className="text-xs text-[color:var(--mochi-cocoa-light,#7A6D61)] font-bold mb-8">請輸入通行密碼以繼續</p>

        {/* PIN Display */}
        <div className="flex justify-center gap-3 mb-8">
          {[0, 1, 2, 3].map((i) => (
            <div 
              key={i} 
              className={`w-4 h-4 rounded-full border-2 transition-all duration-300 ${
                pin.length > i 
                  ? 'bg-ac-brown border-ac-brown scale-110' 
                  : 'bg-transparent border-[#D6CDB6]'
              }`}
            />
          ))}
        </div>

        {/* Keypad */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
            <button
              key={num}
              onClick={() => handleNumberClick(num.toString())}
              className="w-16 h-16 rounded-2xl bg-[#F9FAFB] text-ac-brown text-xl font-black border-2 border-[#E0E5D5] active:scale-95 active:bg-[#F0F8F0] active:border-ac-green transition-all shadow-[0_2px_0_#E0E5D5] active:shadow-none active:translate-y-[2px] mx-auto"
            >
              {num}
            </button>
          ))}
          <div className="flex items-center justify-center">
             {/* Empty spacer */}
          </div>
          <button
            onClick={() => handleNumberClick('0')}
            className="w-16 h-16 rounded-2xl bg-[#F9FAFB] text-ac-brown text-xl font-black border-2 border-[#E0E5D5] active:scale-95 active:bg-[#F0F8F0] active:border-ac-green transition-all shadow-[0_2px_0_#E0E5D5] active:shadow-none active:translate-y-[2px] mx-auto"
          >
            0
          </button>
          <button
            onClick={handleDelete}
            className="w-16 h-16 rounded-2xl bg-[#FFF5F5] text-red-400 text-xl border-2 border-red-100 active:scale-95 active:bg-red-50 transition-all shadow-[0_2px_0_#FFE3E3] active:shadow-none active:translate-y-[2px] mx-auto flex items-center justify-center"
          >
            <i className="fa-solid fa-delete-left"></i>
          </button>
        </div>

        <button 
          onClick={handleSubmit}
          className="w-full py-4 rounded-2xl bg-ac-green text-white font-black text-lg shadow-[0_4px_0_rgb(89,136,64)] active:shadow-none active:translate-y-[4px] transition-all border-2 border-[#68A04B]"
        >
          進入旅程
        </button>
        
        <p className="mt-4 text-[10px] text-[#D6CDB6] font-mono">Default PIN: 0000</p>
      </div>
    </div>
  );
};
