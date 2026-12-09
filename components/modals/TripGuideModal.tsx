import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface MochiGuideIconProps {
  size?: number;
  className?: string;
}

export const MochiGuideIcon: React.FC<MochiGuideIconProps> = ({
  size = 24,
  className = '',
}) => (
  <svg
    viewBox="0 0 96 96"
    width={size}
    height={size}
    aria-hidden="true"
    focusable="false"
    className={`flex-shrink-0 ${className}`}
  >
    <path
      d="M12 62 C12 36 28 22 48 22 C68 22 84 36 84 62 C84 76 70 84 48 84 C26 84 12 76 12 62 Z"
      fill="#FFFFFF"
      stroke="#5B3A29"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <path
      d="M40 24 C38 12 48 6 58 10 C58 18 52 24 40 24 Z"
      fill="#8EC8A5"
      stroke="#5B3A29"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <circle cx="36" cy="58" r="4" fill="#3A2A22" />
    <circle cx="60" cy="58" r="4" fill="#3A2A22" />
    <circle cx="28" cy="65" r="4" fill="#FFB8B8" opacity="0.8" />
    <circle cx="68" cy="65" r="4" fill="#FFB8B8" opacity="0.8" />
  </svg>
);

const DoorplateSvg: React.FC = () => (
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false" className="w-20 h-20 flex-none">
    <rect x="10" y="22" width="76" height="52" rx="14" fill="#FFF0C7" stroke="#5B3A29" strokeWidth="4" />
    <circle cx="22" cy="48" r="4" fill="#5B3A29" />
    <circle cx="74" cy="48" r="4" fill="#5B3A29" />
    <path d="M34 40 H62 M34 54 H54" stroke="#5B3A29" strokeWidth="5" strokeLinecap="round" />
    <path
      d="M40 22 C38 10 48 4 58 8 C58 16 52 22 40 22 Z"
      fill="#8EC8A5"
      stroke="#5B3A29"
      strokeWidth="4"
      strokeLinejoin="round"
    />
  </svg>
);

const KeySvg: React.FC = () => (
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false" className="w-20 h-20 flex-none">
    <circle cx="30" cy="46" r="20" fill="#E3EEE6" stroke="#5B3A29" strokeWidth="4" />
    <circle cx="30" cy="46" r="7" fill="#FFFDF6" stroke="#5B3A29" strokeWidth="4" />
    <path d="M48 46 H86 M72 46 V60 M82 46 V56" stroke="#5B3A29" strokeWidth="5" strokeLinecap="round" />
    <path
      d="M26 28 C24 18 32 12 40 15 C40 22 35 28 26 28 Z"
      fill="#8EC8A5"
      stroke="#5B3A29"
      strokeWidth="3.5"
      strokeLinejoin="round"
    />
  </svg>
);

interface TripGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SIX_CHAR_SAMPLE = ['K', '7', 'M', '2', 'Q', 'X'];
const EIGHT_CHAR_SAMPLE = ['R', '4', 'T', 'X', '9', 'H', 'P', 'D'];

const JOIN_STEPS = [
  { title: '註冊並登入', desc: '用 Google 或 Email 建立帳號。' },
  { title: '等待核准', desc: '新帳號需要管理員核准後才能使用 App。' },
  { title: '向旅伴要 8 碼', desc: '請行程擁有者打開 App，產生邀請碼傳給你。' },
  { title: '在首頁輸入', desc: '把 8 碼貼進首頁的輸入欄，按確認就加入了。' },
];

const OWNER_TOOLS = [
  {
    title: '產生並複製 8 碼',
    desc: '一個按鈕產生，複製後傳給要加入的朋友。',
    path: '行程設定 → 管理 8 碼邀請碼與共用成員',
  },
  {
    title: '停用邀請碼',
    desc: '朋友不來了，或想暫停加入，按「停用此邀請碼」。已加入的人不受影響。',
  },
  {
    title: '重新產生',
    desc: '覺得碼被傳出去了，停用舊的、再產生一組新的。',
  },
  {
    title: '移除旅伴',
    desc: '朋友離隊時移除。App 會請你同時停用舊邀請碼，不然對方可以用舊碼再加入。',
  },
  {
    title: '查看過往紀錄',
    desc: '可以展開已停用的邀請碼，確認發過哪些。',
  },
];

const FAQ_ITEMS = [
  {
    q: '我已經是旅伴，換手機了怎麼辦？',
    a: (
      <>
        登入同一個帳號，行程就在「我的行程」。也可以輸入{' '}
        <strong className="text-[#3F2E24] dark:text-[#F4EBDD]">6 碼</strong>開啟。不需要 8 碼。
      </>
    ),
  },
  {
    q: '朋友只問我 6 碼，可以給嗎？',
    a: (
      <>
        給了他也
        <strong className="text-[#3F2E24] dark:text-[#F4EBDD]">進不去行程</strong>
        ，看不到內容。要加入的話，請他向擁有者要{' '}
        <strong className="text-[#3F2E24] dark:text-[#F4EBDD]">8 碼</strong>。
      </>
    ),
  },
  {
    q: '8 碼被傳到別的群組了？',
    a: '擁有者停用或重新產生邀請碼，再到成員名單移除不認識的人。',
  },
  {
    q: '8 碼輸入後說已額滿或已停用？',
    a: '這組碼用完了，或已被擁有者停用。請向擁有者要新的一組。',
  },
  {
    q: '輸入後說人數已達上限？',
    a: '這趟行程的人數上限由管理員設定。請擁有者聯絡管理員調整。',
  },
  {
    q: '行程到期以後呢？',
    a: '行程變成唯讀，仍可查看與匯出，但不能再新增或編輯，也不能產生新邀請碼。',
  },
];

const LIMIT_ITEMS = [
  { title: '行程人數', desc: '超過上限時，新朋友無法加入' },
  { title: '邀請碼次數', desc: '每組 8 碼有可使用的次數' },
  { title: '行程天數', desc: '可新增的天數有上限' },
  { title: '有效期限', desc: '到期後只能查看與匯出' },
];

export const TripGuideModal: React.FC<TripGuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 bg-[#FAF5EA] dark:bg-[#1D1815] z-[200] flex flex-col animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trip-guide-title"
        className="bg-[#FAF5EA] dark:bg-[#1D1815] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden text-[#3F2E24] dark:text-[#F4EBDD]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 flex items-center justify-between pb-3 border-b border-[#E6DCC8] dark:border-[#40362E] flex-shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <MochiGuideIcon size={40} />
            <span className="text-[15px] font-bold tracking-[0.04em] text-[#2D4A3A] dark:text-[#A6D8BA] whitespace-nowrap">
              Trip Mochi 使用說明
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉使用說明"
            className="min-w-[44px] min-h-[44px] rounded-full bg-white dark:bg-[#292220] text-[#6B5C50] dark:text-[#C2B3A2] hover:text-[#3F2E24] dark:hover:text-[#F4EBDD] hover:border-[#2D4A3A] dark:hover:border-[#A6D8BA] border-2 border-[#E6DCC8] dark:border-[#40362E] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2D4A3A] dark:focus-visible:outline-[#A6D8BA] focus-visible:outline-offset-2"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto custom-scroll">
          <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 py-6 sm:py-8 text-left">
            <h1
              id="trip-guide-title"
              className="text-[clamp(28px,6vw,42px)] leading-[1.25] font-black text-[#2D4A3A] dark:text-[#A6D8BA] mb-2.5 [text-wrap:balance]"
            >
              6 碼是門牌，8 碼是鑰匙
            </h1>
            <p className="text-base sm:text-[18px] leading-[1.7] text-[#3F2E24] dark:text-[#F4EBDD] max-w-[40em]">
              6 碼用來認出是哪一趟行程，已經加入的人才用得到。8 碼用來讓新朋友加入，只有行程擁有者能發。
            </p>

            {/* Side-by-side Compare Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-[22px]">
              {/* 6 碼｜行程碼 */}
              <article className="bg-white dark:bg-[#292220] border-2 border-[#7A4E00] dark:border-[#F3CB7E] rounded-[24px] p-[22px] flex flex-col gap-3.5 min-w-0">
                <span className="inline-flex self-start items-center h-[30px] px-3.5 rounded-full font-bold text-sm bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] whitespace-nowrap">
                  6 碼｜行程碼
                </span>
                <h2 className="text-2xl font-black leading-[1.3] text-[#3F2E24] dark:text-[#F4EBDD]">
                  行程的門牌
                </h2>
                <div className="flex items-center gap-3.5">
                  <DoorplateSvg />
                  <p className="text-base sm:text-[17px] font-medium leading-[1.7] text-[#3F2E24] dark:text-[#F4EBDD]">
                    告訴大家「這是哪一趟行程」。知道門牌，不代表進得了門。
                  </p>
                </div>
                <div className="flex gap-1.5 flex-wrap" aria-label="6 碼範例">
                  {SIX_CHAR_SAMPLE.map((ch) => (
                    <span
                      key={ch}
                      className="w-[34px] sm:w-[38px] h-[42px] sm:h-[46px] rounded-xl border-2 border-[#7A4E00] dark:border-[#F3CB7E] bg-[#FFFDF6] dark:bg-[#1F1A17] flex items-center justify-center font-mono tabular-nums font-bold text-xl sm:text-[22px] text-[#3F2E24] dark:text-[#F4EBDD]"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
                <p className="text-[13px] text-[#6B5C50] dark:text-[#C2B3A2] -mt-1.5">
                  範例，不是真的行程碼
                </p>
                <dl className="grid gap-2.5 text-[16px] leading-[1.7] text-[#3F2E24] dark:text-[#F4EBDD]">
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">誰用</dt>
                    <dd className="min-w-0">已經加入這趟行程的旅伴</dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">用來做</dt>
                    <dd className="min-w-0">換手機、重新登入後，快速開啟行程</dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">哪裡拿</dt>
                    <dd className="min-w-0">建立行程時自動產生，在「行程設定」可以看到</dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">沒加入的人</dt>
                    <dd className="min-w-0">只有 6 碼也打不開行程，看不到任何內容</dd>
                  </div>
                </dl>
              </article>

              {/* 8 碼｜邀請碼 */}
              <article className="bg-white dark:bg-[#292220] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] rounded-[24px] p-[22px] flex flex-col gap-3.5 min-w-0">
                <span className="inline-flex self-start items-center h-[30px] px-3.5 rounded-full font-bold text-sm bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] whitespace-nowrap">
                  8 碼｜邀請碼
                </span>
                <h2 className="text-2xl font-black leading-[1.3] text-[#3F2E24] dark:text-[#F4EBDD]">
                  進門的鑰匙
                </h2>
                <div className="flex items-center gap-3.5">
                  <KeySvg />
                  <p className="text-base sm:text-[17px] font-medium leading-[1.7] text-[#3F2E24] dark:text-[#F4EBDD]">
                    新朋友拿著它，才能加入行程成為旅伴。可以停用，也可以重新產生。
                  </p>
                </div>
                <div className="flex gap-1.5 flex-wrap" aria-label="8 碼範例">
                  {EIGHT_CHAR_SAMPLE.map((ch) => (
                    <span
                      key={ch}
                      className="w-[34px] sm:w-[38px] h-[42px] sm:h-[46px] rounded-xl border-2 border-[#2D4A3A] dark:border-[#A6D8BA] bg-[#FFFDF6] dark:bg-[#1F1A17] flex items-center justify-center font-mono tabular-nums font-bold text-xl sm:text-[22px] text-[#3F2E24] dark:text-[#F4EBDD]"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
                <p className="text-[13px] text-[#6B5C50] dark:text-[#C2B3A2] -mt-1.5">
                  範例，不是真的邀請碼
                </p>
                <dl className="grid gap-2.5 text-[16px] leading-[1.7] text-[#3F2E24] dark:text-[#F4EBDD]">
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">誰用</dt>
                    <dd className="min-w-0">還沒加入、想加入的新朋友（要先註冊並通過核准）</dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">用來做</dt>
                    <dd className="min-w-0">加入行程，之後行程會出現在「我的行程」</dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">誰發</dt>
                    <dd className="min-w-0">只有這趟行程的擁有者，在「管理 8 碼邀請碼與共用成員」產生</dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[5.5em_1fr] gap-0.5 sm:gap-2.5 pt-2.5 border-t border-dashed border-[#E6DCC8] dark:border-[#40362E]">
                    <dt className="font-bold text-[#6B5C50] dark:text-[#C2B3A2] text-sm">有限制</dt>
                    <dd className="min-w-0">有使用次數上限，停用後就不能再用</dd>
                  </div>
                </dl>
              </article>
            </div>

            <div className="mt-[18px] bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] rounded-[18px] px-[18px] py-3.5 font-bold text-base sm:text-[17px] leading-[1.7]">
              一句話：新朋友靠 8 碼加入，加入之後靠 6 碼或「我的行程」回來。
            </div>

            {/* Section 1: 新朋友怎麼加入 */}
            <section className="mt-11">
              <h2 className="text-[22px] font-black text-[#2D4A3A] dark:text-[#A6D8BA] mb-1 [text-wrap:balance]">
                新朋友怎麼加入
              </h2>
              <p className="text-[15px] text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px]">
                四個步驟，第一次做完，之後都不用再輸入。
              </p>
              <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {JOIN_STEPS.map((step, index) => (
                  <li
                    key={step.title}
                    className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[20px] p-4 pb-[18px] min-w-0"
                  >
                    <div className="w-8 h-8 rounded-full bg-[#2D4A3A] dark:bg-[#A6D8BA] text-[#FAF5EA] dark:text-[#1D1815] font-black flex items-center justify-center mb-2 text-sm tabular-nums">
                      {index + 1}
                    </div>
                    <b className="block text-[17px] font-bold mb-0.5 text-[#3F2E24] dark:text-[#F4EBDD]">
                      {step.title}
                    </b>
                    <span className="text-[14.5px] leading-[1.7] text-[#6B5C50] dark:text-[#C2B3A2]">
                      {step.desc}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mt-3.5 bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] rounded-[18px] px-[18px] py-3.5 font-medium text-[15px] sm:text-base leading-[1.7]">
                加入成功後，行程會出現在「我的行程」。以後直接點開就好，也可以輸入 6 碼開啟。
              </div>
            </section>

            {/* Section 2: 行程擁有者可以做的事 */}
            <section className="mt-11">
              <h2 className="text-[22px] font-black text-[#2D4A3A] dark:text-[#A6D8BA] mb-1 [text-wrap:balance]">
                行程擁有者可以做的事
              </h2>
              <p className="text-[15px] text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px]">
                只有擁有者能發碼和管理成員，其他旅伴只能查看。
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {OWNER_TOOLS.map((tool) => (
                  <div
                    key={tool.title}
                    className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[20px] px-[18px] py-4 min-w-0"
                  >
                    <b className="block text-[17px] font-bold mb-0.5 text-[#3F2E24] dark:text-[#F4EBDD]">
                      {tool.title}
                    </b>
                    <p className="text-[14.5px] leading-[1.7] text-[#6B5C50] dark:text-[#C2B3A2]">
                      {tool.desc}
                    </p>
                    {tool.path && (
                      <span className="inline-block mt-1.5 text-[13px] bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] rounded-lg px-2.5 py-0.5 font-bold">
                        {tool.path}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Section 3: 常見問題 */}
            <section className="mt-11">
              <h2 className="text-[22px] font-black text-[#2D4A3A] dark:text-[#A6D8BA] mb-1 [text-wrap:balance]">
                常見問題
              </h2>
              <p className="text-[15px] text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px]">
                遇到狀況先看這裡。
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {FAQ_ITEMS.map((item) => (
                  <div
                    key={item.q}
                    className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[20px] px-[18px] py-4 min-w-0"
                  >
                    <b className="block mb-1 text-[16.5px] font-bold text-[#3F2E24] dark:text-[#F4EBDD]">
                      {item.q}
                    </b>
                    <p className="text-[15px] leading-[1.7] text-[#6B5C50] dark:text-[#C2B3A2]">
                      {item.a}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Section 4: 使用上限一覽 */}
            <section className="mt-11">
              <h2 className="text-[22px] font-black text-[#2D4A3A] dark:text-[#A6D8BA] mb-1 [text-wrap:balance]">
                使用上限一覽
              </h2>
              <p className="text-[15px] text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px]">
                這些數字由管理員為每趟行程設定，不同行程可能不同。
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {LIMIT_ITEMS.map((item) => (
                  <div
                    key={item.title}
                    className="bg-white dark:bg-[#292220] border-l-[5px] border-l-[#8EC8A5] rounded-[6px_16px_16px_6px] px-4 py-2.5 text-[15px] text-[#3F2E24] dark:text-[#F4EBDD]"
                  >
                    <b className="block text-base font-bold text-[#3F2E24] dark:text-[#F4EBDD]">
                      {item.title}
                    </b>
                    <span className="text-[15px] text-[#3F2E24] dark:text-[#F4EBDD]">
                      {item.desc}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <footer className="mt-11 text-[#6B5C50] dark:text-[#C2B3A2] text-[13px] border-t border-[#E6DCC8] dark:border-[#40362E] pt-3.5">
              範例中的 6 碼與 8 碼只是示意。請不要把真正的邀請碼貼在公開的地方。
            </footer>
          </div>
        </div>

        {/* Bottom Close Bar */}
        <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 pt-3 border-t border-[#E6DCC8] dark:border-[#40362E] flex-shrink-0 pr-5.5 pb-1.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-2xl bg-[#2D4A3A] dark:bg-[#A6D8BA] hover:opacity-95 text-[#FAF5EA] dark:text-[#1D1815] font-black shadow-[4px_4px_0px_#8EC8A5] dark:shadow-[4px_4px_0px_#24362C] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] active:translate-y-1 active:shadow-none transition-all text-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2D4A3A] dark:focus-visible:outline-[#A6D8BA] focus-visible:outline-offset-2"
          >
            關閉使用說明
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
