
import React from 'react';
import { Calendar, Map as MapIcon, Ticket, Wallet, BookOpen, CheckSquare, Users, Plane } from 'lucide-react';
import { Tab, THEME } from '../types';

export const Card = ({ children, className = '', onClick }: { children?: React.ReactNode, className?: string, onClick?: () => void }) => (
  <div 
    onClick={onClick}
    className={`
      ${THEME.colors.card} rounded-[2rem] p-5 shadow-hard 
      border-2 border-beige-dark transition-all duration-200
      ${onClick ? `cursor-pointer ${THEME.colors.shadowActive}` : ''} ${className}
    `}
  >
    {children}
  </div>
);

export const BoardingPass = () => (
  <div className="relative overflow-hidden rounded-3xl bg-white shadow-hard mb-6 border-2 border-beige-dark">
    <div className="bg-[#5B7C99] p-4 flex justify-between items-center text-white">
      <span className="font-bold tracking-widest text-sm">AIRLINE</span>
      <Plane className="w-5 h-5 opacity-80" />
    </div>
    <div className="p-5">
      <div className="flex justify-between items-center mb-4">
        <div className="text-center">
          <div className="text-3xl font-black text-cocoa">TPE</div>
          <div className="text-xs text-gray-400 font-bold">台北</div>
        </div>
        <div className="flex-1 px-4 flex flex-col items-center">
          <div className="text-xs text-gray-400 mb-1 font-bold">2h 45m</div>
          <div className="w-full h-0.5 bg-gray-200 relative">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white p-1 rounded-full border border-gray-200">
              <Plane className="w-4 h-4 text-gray-300 rotate-90" />
            </div>
          </div>
        </div>
        <div className="text-center">
          <div className="text-3xl font-black text-cocoa">KIX</div>
          <div className="text-xs text-gray-400 font-bold">大阪</div>
        </div>
      </div>
      <div className="flex justify-between text-sm">
        <div><div className="text-gray-400 text-xs font-bold">DATE</div><div className="font-bold text-cocoa">10/24</div></div>
        <div><div className="text-gray-400 text-xs font-bold">TIME</div><div className="font-bold text-cocoa">08:30</div></div>
        <div><div className="text-gray-400 text-xs font-bold">GATE</div><div className="font-bold text-cocoa">B7</div></div>
        <div><div className="text-gray-400 text-xs font-bold">SEAT</div><div className="font-bold text-cocoa">12A</div></div>
      </div>
    </div>
    <div className="relative h-4 bg-white">
      <div className="absolute -left-2 top-0 w-4 h-4 bg-beige rounded-full border-r-2 border-beige-dark"></div>
      <div className="absolute -right-2 top-0 w-4 h-4 bg-beige rounded-full border-l-2 border-beige-dark"></div>
      <div className="absolute top-1/2 left-4 right-4 border-t-2 border-dashed border-gray-300"></div>
    </div>
  </div>
);

export const BottomNav = ({ activeTab, setTab }: { activeTab: Tab, setTab: (t: Tab) => void }) => {
  const tabs: Array<{ id: Tab; icon: React.ComponentType<{ size?: number; strokeWidth?: number }>; label: string }> = [
    { id: 'schedule', icon: Calendar, label: '行程' },
    { id: 'map', icon: MapIcon, label: '地圖' },
    { id: 'bookings', icon: Ticket, label: '預訂' },
    { id: 'expense', icon: Wallet, label: '記帳' },
    { id: 'journal', icon: BookOpen, label: '日誌' },
    { id: 'planning', icon: CheckSquare, label: '清單' },
    { id: 'members', icon: Users, label: '成員' },
  ];

  return (
    <nav
      aria-label="主要分頁導覽"
      className="fixed bottom-0 left-0 w-full bg-beige/95 backdrop-blur-md border-t-2 border-beige-dark z-40 transition-all"
      style={{ paddingBottom: 'max(0.35rem, env(safe-area-inset-bottom, 0px))' }}
    >
      <div className="flex items-center justify-between sm:justify-center px-1.5 sm:px-3 pt-1.5 pb-1 gap-0.5 sm:gap-1.5 max-w-xl mx-auto">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTab(tab.id)}
              aria-label={tab.label}
              aria-current={isActive ? 'page' : undefined}
              title={tab.label}
              className={`${
                isActive ? 'flex-[1.3] -translate-y-1' : 'flex-1 active:scale-95'
              } sm:flex-initial sm:w-16 min-w-0 min-h-[44px] flex flex-col items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-sage-dark focus-visible:outline-offset-2 rounded-xl`}
            >
              <div className={`p-2 rounded-xl transition-all duration-200 border-2 ${
                isActive
                  ? 'bg-sage border-sage text-white shadow-hard-sm-sage mb-0.5'
                  : 'bg-white border-transparent text-gray-400 hover:text-cocoa sm:mb-0.5'
              }`}>
                <tab.icon size={18} strokeWidth={isActive ? 2.8 : 2.2} />
              </div>
              <span
                className={`${
                  isActive ? 'block text-sage-dark' : 'hidden sm:block text-gray-400'
                } text-[10px] font-bold tracking-tight whitespace-nowrap leading-none`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
