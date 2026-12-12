import React, { useEffect, useRef, useState } from 'react';

const LIMIT_TILES = [
  { num: '1', unit: '趟', title: '可建立的行程', sub: '擁有者名下的行程數量' },
  { num: '7', unit: '天', title: '每趟的天數上限', sub: '一趟行程最多排 7 天' },
  { num: '4', unit: '人', title: '每趟的旅伴人數', sub: '含擁有者在內' },
  { num: '60', unit: '天', title: '行程的有效期限', sub: '從建立行程那天開始算' },
];

const UPGRADE_ITEMS = [
  { label: '天數', from: '7 天 →', to: '30 天' },
  { label: '人數', from: '4 人 →', to: '12 人' },
  { label: '有效期', from: '60 天 →', to: '180 天' },
  { label: '行程數', from: '', to: '多 1 趟' },
];

const HOW_STEPS = [
  { title: '來信洽詢', desc: '告訴管理員你的帳號 Email、想排幾天、幾個人。' },
  { title: '管理員確認', desc: '說明付費方式，收到後幫你開通。' },
  { title: '打開 App', desc: '額度升級了，盡情把行程排滿。' },
];

const MAKER_CHIPS = ['每一天都要有安排', '清單打勾最療癒', '備案也要備好'];

const BUG_CHECKLIST = [
  '在哪個畫面',
  '你按了什麼、發生了什麼事',
  '手機或瀏覽器的種類',
  '有的話，附上截圖',
];

const QA_ITEMS: { q: string; a: React.ReactNode }[] = [
  {
    q: '行程要排超過 7 天怎麼辦？',
    a: '免費版每趟最多 7 天。需要更長的行程，可以考慮單趟票（最多 30 天），來信洽詢就好。',
  },
  {
    q: '想邀請第 5 個人？',
    a: '人數已達 4 人上限。單趟票最多 12 人，請擁有者來信洽詢。',
  },
  {
    q: '可以建立第二趟行程嗎？',
    a: (
      <>
        免費版是 <strong className="text-[#3F2E24] dark:text-[#F4EBDD]">1 趟</strong>
        。想多排一趟，一張單趟票就能多一趟，來信洽詢就好。
      </>
    ),
  },
  {
    q: '行程到期了，資料會不見嗎？',
    a: '到期後先變成唯讀，仍可查看與匯出 PDF。但管理員保留清理免費資料的權利，所以請在到期前先匯出備份。',
  },
  {
    q: '免費版到期了還想用，可以嗎？',
    a: '可以來信撒嬌一下。管理員會看資料庫流量允不允許，允許的話就讓你繼續使用。',
  },
  {
    q: '為什麼免費資料可能被清理？',
    a: '資料庫流量有限。清掉不再使用的免費資料，才能把額度留給還在規劃行程的朋友。',
  },
  {
    q: '免費版會一直免費嗎？',
    a: '現在是測試階段，免費使用。日後如果有調整，會先在 App 裡說明。',
  },
  {
    q: '用起來哪裡不順？',
    a: '測試期間最需要你的回饋。哪裡難用、少了什麼功能，或是抓到 bug，都歡迎來信，信箱在上面的「誰做的這個 App」。',
  },
  {
    q: '買了單趟票，旅伴也要付費嗎？',
    a: '不用。只有擁有者購買，旅伴用 8 碼邀請碼加入就能用。',
  },
  {
    q: '單趟票到期以後呢？',
    a: '180 天後行程變成唯讀，仍可查看與匯出 PDF，和免費版到期後一樣。',
  },
];

export const FreePlanGuideContent: React.FC = () => {
  const [copyStatus, setCopyStatus] = useState('');
  const mailCodeRef = useRef<HTMLElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const showCopyStatus = (msg: string) => {
    setCopyStatus(msg);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('');
      copyTimerRef.current = null;
    }, 2500);
  };

  const selectMailFallback = () => {
    try {
      const node = mailCodeRef.current;
      if (!node || typeof document === 'undefined') return;
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
        showCopyStatus('已選取，請長按複製');
      }
    } catch {
      // Ignore selection failures
    }
  };

  const handleCopyMail = () => {
    const text = mailCodeRef.current?.textContent || '';
    if (!text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard
          .writeText(text)
          .then(() => showCopyStatus('已複製'))
          .catch(() => selectMailFallback());
      } else {
        selectMailFallback();
      }
    } catch {
      selectMailFallback();
    }
  };

  return (
    <div className="font-['Noto_Sans_TC','PingFang_TC','Microsoft_JhengHei',system-ui,sans-serif] text-[16px] leading-[1.7] text-[#3F2E24] dark:text-[#F4EBDD]">
      {/* Hero */}
      <div className="flex gap-6 items-center flex-wrap">
        <div className="flex-[1_1_320px] min-w-0">
          <p className="inline-block m-0 mb-1.5 px-3 py-0.5 rounded-full bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] font-bold text-sm">
            旅遊行程規劃器，專門給全 J 人
          </p>
          <h1
            id="trip-guide-title"
            className="text-[clamp(28px,6vw,42px)] leading-[1.25] mt-3 mb-2.5 font-black [text-wrap:balance] text-[#2D4A3A] dark:text-[#A6D8BA]"
          >
            目前免費使用，一起把它變好用
          </h1>
          <p className="text-[18px] leading-[1.7] max-w-[34em] m-0">
            Trip Mochi 還在測試與開發。App 要放在雲端伺服器上才跑得動，伺服器會產生費用，所以免費版先設了幾個上限，讓更多人都能試用。
          </p>
        </div>

        <div className="flex-[0_1_190px] min-w-0 relative pt-[50px] mx-auto sm:mx-0">
          <span className="absolute top-0 left-1/2 -translate-x-[30%] bg-white dark:bg-[#292220] border-2 border-[#5B3A29] dark:border-[#E8D6C0] rounded-2xl px-3 py-1 font-bold text-sm whitespace-nowrap text-[#3F2E24] dark:text-[#F4EBDD] after:content-[''] after:absolute after:left-[28px] after:-bottom-[9px] after:w-[14px] after:h-[14px] after:bg-white dark:after:bg-[#292220] after:border-r-2 after:border-b-2 after:border-[#5B3A29] dark:after:border-[#E8D6C0] after:rotate-45">
            施工中，請多包涵
          </span>
          <svg
            viewBox="0 0 120 112"
            aria-hidden="true"
            focusable="false"
            className="block w-full max-w-[190px] h-auto mx-auto"
          >
            <path
              d="M14 78 C14 48 32 32 60 32 C88 32 106 48 106 78 C106 96 88 106 60 106 C32 106 14 96 14 78 Z"
              fill="#fff"
              stroke="#5B3A29"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M30 40 C30 22 44 14 60 14 C76 14 90 22 90 40 Z"
              fill="#F7C948"
              stroke="#5B3A29"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <rect
              x="24"
              y="38"
              width="72"
              height="9"
              rx="4.5"
              fill="#F7C948"
              stroke="#5B3A29"
              strokeWidth="4"
            />
            <path d="M60 14 V38" stroke="#5B3A29" strokeWidth="4" />
            <circle cx="44" cy="74" r="4.5" fill="#3A2A22" />
            <circle cx="76" cy="74" r="4.5" fill="#3A2A22" />
            <circle cx="34" cy="83" r="5" fill="#FFB8B8" opacity=".85" />
            <circle cx="86" cy="83" r="5" fill="#FFB8B8" opacity=".85" />
            <path
              d="M54 84 Q60 90 66 84"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Section: 免費版有這些 */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          免費版有這些
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          每位使用者都一樣。
        </p>
        <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3.5">
          {LIMIT_TILES.map((tile) => (
            <div
              key={tile.title}
              className="bg-white dark:bg-[#292220] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] rounded-[24px] p-[18px] pb-4 min-w-0"
            >
              <div className="flex items-baseline gap-1.5 font-black text-[#2D4A3A] dark:text-[#A6D8BA] leading-none">
                <b className="text-[48px] min-[481px]:text-[56px] tabular-nums">{tile.num}</b>
                <span className="text-[22px]">{tile.unit}</span>
              </div>
              <p className="mt-2 font-bold text-base m-0">{tile.title}</p>
              <small className="block text-[#6B5C50] dark:text-[#C2B3A2] text-[13.5px] mt-0.5 leading-[1.5]">
                {tile.sub}
              </small>
            </div>
          ))}
        </div>
        <div className="mt-[18px] bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] rounded-[18px] px-[18px] py-3.5 font-bold text-[17px]">
          7 天內、4 個人以內的小旅行，可以完整免費用完。
        </div>
      </section>

      {/* Section: 為什麼要有上限 */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          為什麼要有上限
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          不是想設限，是每個動作背後都有成本。
        </p>
        <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr))] gap-3.5">
          <div className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[22px] p-[18px] min-w-0">
            <svg viewBox="0 0 64 64" aria-hidden="true" className="w-16 h-16 block mb-1.5">
              <path
                d="M16 46 C8 46 6 36 14 34 C14 22 30 18 36 28 C46 24 54 34 48 42 C54 44 52 46 48 46 Z"
                fill="#E3EEE6"
                stroke="#5B3A29"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <rect
                x="26"
                y="34"
                width="14"
                height="10"
                rx="2"
                fill="#FFF0C7"
                stroke="#5B3A29"
                strokeWidth="3"
              />
              <circle cx="33" cy="39" r="2.4" fill="#5B3A29" />
            </svg>
            <b className="block text-[18px] mb-0.5">照片要存起來</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              每張照片都存在雲端，而且是最占空間的部分。行程和照片越多，儲存量就越大。
            </p>
          </div>

          <div className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[22px] p-[18px] min-w-0">
            <svg viewBox="0 0 64 64" aria-hidden="true" className="w-16 h-16 block mb-1.5">
              <rect
                x="18"
                y="8"
                width="28"
                height="48"
                rx="7"
                fill="#FFF0C7"
                stroke="#5B3A29"
                strokeWidth="3.5"
              />
              <path
                d="M32 20 V38 M24 31 L32 39 L40 31"
                fill="none"
                stroke="#5B3A29"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M26 47 H38" stroke="#5B3A29" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
            <b className="block text-[18px] mb-0.5">每次打開都要下載</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              打開行程時，資料和照片會從雲端傳到你的手機。開的人越多、次數越多，傳的資料就越多。
            </p>
          </div>

          <div className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[22px] p-[18px] min-w-0">
            <svg viewBox="0 0 64 64" aria-hidden="true" className="w-16 h-16 block mb-1.5">
              <circle cx="20" cy="34" r="9" fill="#E3EEE6" stroke="#5B3A29" strokeWidth="3.5" />
              <circle cx="46" cy="34" r="9" fill="#FFF0C7" stroke="#5B3A29" strokeWidth="3.5" />
              <path
                d="M29 30 H37 M29 38 H37"
                stroke="#5B3A29"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <path
                d="M34 30 L37 30 L35 27 M30 38 L27 38 L29 41"
                fill="none"
                stroke="#5B3A29"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <b className="block text-[18px] mb-0.5">多人同步要保持連線</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              朋友改了行程，你的畫面會跟著更新。這個即時同步是 Trip Mochi 的特色，也是持續運作的成本。
            </p>
          </div>
        </div>
        <div className="mt-3.5 flex gap-2.5 bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] rounded-[18px] px-[18px] py-3.5 font-medium">
          雲端服務有免費額度，用完就要付費。測試期間先把上限設小，讓免費額度撐得久一點，也讓更多朋友排得到位置。
        </div>
      </section>

      {/* Section: 60 天是怎麼算的 */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          60 天是怎麼算的
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          從你建立行程那天開始倒數。
        </p>
        <div
          className="grid grid-cols-1 min-[481px]:grid-cols-[2fr_1fr] gap-1.5 my-1.5 mb-2.5"
          aria-label="有效期示意圖"
        >
          <div className="bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] rounded-2xl px-3.5 py-3 min-w-0">
            <b className="block text-[17px]">第 1～60 天</b>
            <span className="text-sm">可以編輯、邀請旅伴、記帳</span>
          </div>
          <div className="bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] rounded-2xl px-3.5 py-3 min-w-0">
            <b className="block text-[17px]">第 61 天起</b>
            <span className="text-sm">唯讀，可查看與匯出</span>
          </div>
        </div>
        <p className="text-[13px] text-[#6B5C50] dark:text-[#C2B3A2] mb-3.5">
          示意圖，長度不代表實際比例。
        </p>
        <ul className="list-none m-0 p-0 grid gap-2">
          <li className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-2xl px-4 py-2.5 min-w-0">
            <b className="text-[#2D4A3A] dark:text-[#A6D8BA]">有效期內：</b>
            排行程、記帳、傳邀請碼，都和平常一樣。
          </li>
          <li className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-2xl px-4 py-2.5 min-w-0">
            <b className="text-[#2D4A3A] dark:text-[#A6D8BA]">到期後：</b>
            行程變成唯讀。可以查看，也可以匯出 PDF，但不能新增或編輯，也不能產生新的邀請碼。
          </li>
          <li className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-2xl px-4 py-2.5 min-w-0">
            <b className="text-[#2D4A3A] dark:text-[#A6D8BA]">到期後的資料：</b>
            免費版到期後，管理員保留清理資料的權利，請先匯出備份（見下方的免費使用小聲明）。
          </li>
        </ul>
        <div className="mt-3.5 flex gap-2.5 bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] rounded-[18px] px-[18px] py-3.5 font-bold">
          到期前，記得匯出一份 PDF 或備份留著。資料放在自己手上，之後想回味隨時打開，最安心。
        </div>
      </section>

      {/* Section: 免費使用小聲明 */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          免費使用小聲明
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          把話說在前面，大家都安心。
        </p>
        <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr))] gap-3.5">
          <div className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[22px] p-[18px] min-w-0">
            <svg viewBox="0 0 64 64" aria-hidden="true" className="w-16 h-16 block mb-1.5">
              <path
                d="M14 18 V46 C14 50 22 54 32 54 C42 54 50 50 50 46 V18"
                fill="#E3EEE6"
                stroke="#5B3A29"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <ellipse
                cx="32"
                cy="18"
                rx="18"
                ry="7"
                fill="#FFFDF6"
                stroke="#5B3A29"
                strokeWidth="3.5"
              />
              <path
                d="M14 32 C14 36 22 40 32 40 C42 40 50 36 50 32"
                fill="none"
                stroke="#5B3A29"
                strokeWidth="3.5"
              />
            </svg>
            <b className="block text-[18px] mb-0.5">資料庫的流量有限</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              Trip Mochi 用的雲端資料庫，免費額度有上限。人多了、照片多了，額度很快就會見底。
            </p>
          </div>

          <div className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[22px] p-[18px] min-w-0">
            <svg viewBox="0 0 64 64" aria-hidden="true" className="w-16 h-16 block mb-1.5">
              <path d="M46 8 L30 32" stroke="#5B3A29" strokeWidth="4" strokeLinecap="round" />
              <path
                d="M22 30 L36 38 L30 54 L12 46 Z"
                fill="#FFF0C7"
                stroke="#5B3A29"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <path
                d="M20 40 L26 50 M27 36 L32 46"
                stroke="#5B3A29"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
            <b className="block text-[18px] mb-0.5">保留清理免費資料的權利</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              為了讓免費額度撐久一點、讓更多人排得到行程，管理員保留刪除免費版資料的權利，例如已經到期的行程。
            </p>
          </div>

          <div className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[22px] p-[18px] min-w-0">
            <svg viewBox="0 0 64 64" aria-hidden="true" className="w-16 h-16 block mb-1.5">
              <circle cx="32" cy="32" r="22" fill="#FFF0C7" stroke="#5B3A29" strokeWidth="3.5" />
              <path
                d="M32 45 C17 35 20 21 28 21 C31 21 32 24 32 24 C32 24 33 21 36 21 C44 21 47 35 32 45 Z"
                fill="#FFB8B8"
                stroke="#5B3A29"
                strokeWidth="3"
                strokeLinejoin="round"
              />
            </svg>
            <b className="block text-[18px] mb-0.5">需要大家的贊助</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              喜歡 Trip Mochi 的話，歡迎用單趟票支持。你的贊助，是這個手搓 App 繼續營運的力氣。
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex gap-[18px] items-center flex-wrap bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] rounded-[22px] px-[18px] py-4">
          <svg
            viewBox="0 0 104 112"
            aria-hidden="true"
            className="flex-[0_1_110px] w-[110px] max-w-full h-auto"
          >
            <path
              d="M4 78 C4 48 24 32 52 32 C80 32 100 48 100 78 C100 96 80 106 52 106 C24 106 4 96 4 78 Z"
              fill="#fff"
              stroke="#5B3A29"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M44 34 C42 22 52 16 62 20 C62 28 56 34 44 34 Z"
              fill="#8EC8A5"
              stroke="#5B3A29"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle cx="34" cy="70" r="7" fill="#3A2A22" />
            <circle cx="70" cy="70" r="7" fill="#3A2A22" />
            <circle cx="36.5" cy="67.5" r="2.6" fill="#fff" />
            <circle cx="72.5" cy="67.5" r="2.6" fill="#fff" />
            <circle cx="22" cy="82" r="5" fill="#FFB8B8" opacity=".85" />
            <circle cx="82" cy="82" r="5" fill="#FFB8B8" opacity=".85" />
            <path
              d="M46 84 Q49 88 52 84 Q55 88 58 84"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <ellipse cx="42" cy="98" rx="8" ry="5.5" fill="#fff" stroke="#5B3A29" strokeWidth="3.5" />
            <ellipse cx="62" cy="98" rx="8" ry="5.5" fill="#fff" stroke="#5B3A29" strokeWidth="3.5" />
          </svg>
          <div className="flex-[1_1_260px] min-w-0">
            <b className="block text-[21px] font-black leading-[1.4]">60 天到期了，還想繼續用？</b>
            <p className="mt-1 mb-0 text-[15.5px]">
              來信撒嬌一下！Trip Mochi 管理員會看資料庫的流量允不允許，允許的話，就讓 J 人們繼續使用。
            </p>
            <p className="mt-1 mb-0 text-[13.5px] font-bold opacity-90">
              要不要延長，視流量而定。信箱在下面的「誰做的這個 App」。
            </p>
          </div>
        </div>
      </section>

      {/* Section: 旅伴怎麼算 */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          旅伴怎麼算
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          額度算在建立行程的人身上。
        </p>
        <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-3.5">
          <div className="bg-white dark:bg-[#292220] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] rounded-[22px] p-[18px] min-w-0">
            <b className="block text-[18px] mb-0.5">擁有者用掉 1 趟</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              建立行程的人，用掉自己的 1 趟額度。人數上限 4 人，包含擁有者。
            </p>
          </div>
          <div className="bg-white dark:bg-[#292220] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] rounded-[22px] p-[18px] min-w-0">
            <b className="block text-[18px] mb-0.5">朋友加入不用額度</b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              旅伴用 8 碼邀請碼加入別人的行程，不會用掉他自己的 1 趟。他還是可以建立自己的行程。
            </p>
          </div>
        </div>
      </section>

      {/* Section: 想排更久？來一張單趟票 */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          想排更久？來一張單趟票
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          喜歡的話，歡迎贊助支持，順便解鎖更長的行程。
        </p>

        {/* Ticket */}
        <div className="flex flex-col min-[561px]:flex-row bg-white dark:bg-[#292220] border-2 border-[#7A4E00] dark:border-[#F3CB7E] rounded-[24px] overflow-hidden">
          <div className="flex-none min-[561px]:flex-[0_0_180px] bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] flex flex-col items-center justify-center gap-0.5 px-3 py-[18px] border-b-[3px] min-[561px]:border-b-0 min-[561px]:border-r-[3px] border-dashed border-[#7A4E00] dark:border-[#F3CB7E] relative text-center before:content-[''] before:absolute before:w-6 before:h-6 before:rounded-full before:bg-[#FAF5EA] dark:before:bg-[#1D1815] before:border-2 before:border-[#7A4E00] dark:before:border-[#F3CB7E] before:-bottom-[13px] before:-left-[13px] min-[561px]:before:bottom-auto min-[561px]:before:left-auto min-[561px]:before:-top-[13px] min-[561px]:before:-right-[13px] after:content-[''] after:absolute after:w-6 after:h-6 after:rounded-full after:bg-[#FAF5EA] dark:after:bg-[#1D1815] after:border-2 after:border-[#7A4E00] dark:after:border-[#F3CB7E] after:-bottom-[13px] after:-right-[13px]">
            <em className="not-italic text-[13px] font-black bg-[#7A4E00] dark:bg-[#F3CB7E] text-[#FFF0C7] dark:text-[#3A2C12] rounded-full px-3 py-0.5 mb-1">
              早期開發 早鳥價
            </em>
            <small className="text-sm font-bold">單趟票</small>
            <div className="font-black text-[46px] leading-[1.1] tabular-nums">
              <span className="text-[18px] mr-1">NT$</span>149
            </div>
            <small className="text-sm font-bold">每趟</small>
          </div>
          <div className="flex-1 min-w-0 px-5 py-[18px]">
            <b className="block text-[20px] text-[#2D4A3A] dark:text-[#A6D8BA] mb-1">
              一趟旅行，排得盡興
            </b>
            <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              喜歡 Trip Mochi，又想排環島、環歐這種長一點的旅行，可以來一張單趟票。一張票對應一趟行程，旅伴不用另外付費。149 是早期開發階段的早鳥價，謝謝願意陪它一起長大的朋友。
            </p>
          </div>
        </div>

        {/* 12 people split */}
        <div className="mt-3.5 flex gap-[18px] items-center flex-wrap bg-[#E3EEE6] dark:bg-[#24362C] text-[#2D4A3A] dark:text-[#A6D8BA] rounded-[20px] px-[18px] py-4">
          <div className="grid grid-cols-[repeat(6,22px)] gap-x-1.5 gap-y-2 flex-none" aria-hidden="true">
            {Array.from({ length: 12 }).map((_, idx) => (
              <i
                key={idx}
                className="block w-[22px] h-[20px] rounded-[50%_50%_46%_46%] bg-white border-2 border-[#5B3A29] dark:border-[#E8D6C0] relative before:content-[''] before:absolute before:-top-[6px] before:left-[6px] before:w-[7px] before:h-[6px] before:bg-[#8EC8A5] before:rounded-[80%_0]"
              />
            ))}
          </div>
          <div className="flex-[1_1_260px] min-w-0">
            <b className="block text-[21px] font-black leading-[1.4]">
              12 人一起編輯，每人只要約{' '}
              <span className="text-[36px] tabular-nums">NT$ 12</span>
            </b>
            <p className="mt-0.5 mb-0 text-[15px]">
              早鳥價一張 NT$ 149，12 個人平分，不到一杯飲料的錢，就能把一起出發的行程排得清清楚楚。
            </p>
          </div>
        </div>

        {/* Multi-device sync */}
        <div className="mt-3.5 flex gap-[18px] items-center flex-wrap bg-white dark:bg-[#292220] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] rounded-[20px] px-[18px] py-4">
          <svg
            viewBox="0 0 200 90"
            aria-hidden="true"
            className="flex-[0_1_200px] w-[200px] max-w-full h-auto"
          >
            <path
              d="M74 10 a8 8 0 0 1 14 -3 M88 3 v5 h-5 M90 14 a8 8 0 0 1 -14 3 M76 21 v-5 h5"
              fill="none"
              stroke="#2D4A3A"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              transform="translate(18 0)"
            />
            <rect
              x="8"
              y="28"
              width="28"
              height="52"
              rx="7"
              fill="#FFF0C7"
              stroke="#5B3A29"
              strokeWidth="3.5"
            />
            <path
              d="M15 40 H29 M15 49 H29 M15 58 H24"
              stroke="#5B3A29"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <rect
              x="54"
              y="24"
              width="52"
              height="60"
              rx="8"
              fill="#E3EEE6"
              stroke="#5B3A29"
              strokeWidth="3.5"
            />
            <path
              d="M63 38 H97 M63 48 H97 M63 58 H97 M63 68 H85"
              stroke="#5B3A29"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <rect
              x="124"
              y="32"
              width="64"
              height="40"
              rx="5"
              fill="#FFFDF6"
              stroke="#5B3A29"
              strokeWidth="3.5"
            />
            <path d="M118 78 H194" stroke="#5B3A29" strokeWidth="4.5" strokeLinecap="round" />
            <path
              d="M133 44 H179 M133 53 H179 M133 62 H165"
              stroke="#5B3A29"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
          <div className="flex-[1_1_260px] min-w-0">
            <b className="block text-[20px] font-black text-[#2D4A3A] dark:text-[#A6D8BA] leading-[1.4]">
              各用各的手機、平板、電腦，一起編輯
            </b>
            <p className="mt-1 mb-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
              12 個人都能在自己的裝置上改行程、記帳。誰改了什麼，大家的畫面即時同步，不用再傳截圖，也不用問最新版在哪。
            </p>
          </div>
        </div>

        {/* Upgrade deltas */}
        <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3 mt-3.5">
          {UPGRADE_ITEMS.map((item) => (
            <div
              key={item.label}
              className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[18px] px-4 py-3 min-w-0"
            >
              <small className="block text-[#6B5C50] dark:text-[#C2B3A2] text-[13.5px]">
                {item.label}
              </small>
              <b className="text-[22px] font-black text-[#2D4A3A] dark:text-[#A6D8BA] tabular-nums">
                {item.from && (
                  <span className="text-[#6B5C50] dark:text-[#C2B3A2] font-medium text-base mr-1">
                    {item.from}
                  </span>
                )}
                {item.to}
              </b>
            </div>
          ))}
        </div>

        {/* How to get ticket */}
        <ol className="list-none mt-3.5 m-0 p-0 grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-3">
          {HOW_STEPS.map((step, idx) => (
            <li
              key={step.title}
              className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[18px] px-4 py-3.5 min-w-0"
            >
              <div className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-[#2D4A3A] dark:bg-[#A6D8BA] text-[#FAF5EA] dark:text-[#1D1815] font-black mb-1.5 tabular-nums">
                {idx + 1}
              </div>
              <b className="block text-[16.5px]">{step.title}</b>
              <span className="text-[#6B5C50] dark:text-[#C2B3A2] text-[14.5px]">{step.desc}</span>
            </li>
          ))}
        </ol>

        <div className="mt-3.5 flex gap-2.5 bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] rounded-[18px] px-[18px] py-3.5 font-medium">
          付費事宜目前由管理員一對一處理，信箱在下面的「誰做的這個 App」。你的支持，會讓這個手搓的 App 繼續長大。
        </div>
      </section>

      {/* Section: 誰做的這個 App */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          誰做的這個 App
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          先說清楚，這裡沒有大公司。
        </p>

        <div className="flex gap-5 items-center flex-wrap">
          <svg
            viewBox="0 0 150 112"
            aria-hidden="true"
            className="flex-[0_1_170px] w-[170px] max-w-full h-auto"
          >
            <path
              d="M4 78 C4 48 24 32 52 32 C80 32 100 48 100 78 C100 96 80 106 52 106 C24 106 4 96 4 78 Z"
              fill="#fff"
              stroke="#5B3A29"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M44 34 C42 22 52 16 62 20 C62 28 56 34 44 34 Z"
              fill="#8EC8A5"
              stroke="#5B3A29"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle cx="36" cy="74" r="4.5" fill="#3A2A22" />
            <circle cx="68" cy="74" r="4.5" fill="#3A2A22" />
            <circle cx="26" cy="83" r="5" fill="#FFB8B8" opacity=".85" />
            <circle cx="78" cy="83" r="5" fill="#FFB8B8" opacity=".85" />
            <path
              d="M46 84 Q52 90 58 84"
              fill="none"
              stroke="#3A2A22"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <rect
              x="104"
              y="30"
              width="42"
              height="72"
              rx="7"
              fill="#FFFDF6"
              stroke="#5B3A29"
              strokeWidth="3.5"
            />
            <rect
              x="114"
              y="24"
              width="22"
              height="11"
              rx="4"
              fill="#F7C948"
              stroke="#5B3A29"
              strokeWidth="3"
            />
            <path
              d="M111 52 l4 4 l7 -8 M111 68 l4 4 l7 -8 M111 84 l4 4 l7 -8"
              fill="none"
              stroke="#2D4A3A"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M127 52 H140 M127 68 H140 M127 84 H140"
              stroke="#5B3A29"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
          <div className="flex-[1_1_300px] min-w-0">
            <p className="text-[20px] font-black text-[#2D4A3A] dark:text-[#A6D8BA] leading-[1.5] [text-wrap:balance] m-0 mb-2">
              沒有專業團隊，只有一位愛旅行的 J 人，一點一點手搓出來。
            </p>
            <p className="m-0 mb-2">
              管理員和開發者是同一個人。功能會慢慢長大，也難免有 bug，請多多包涵。
            </p>
            <div className="flex flex-wrap gap-2 mt-2.5">
              {MAKER_CHIPS.map((chip) => (
                <span
                  key={chip}
                  className="bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] rounded-full px-3.5 py-1 font-bold text-sm"
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-[18px] bg-white dark:bg-[#292220] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] rounded-[22px] p-[18px] min-w-0">
          <b className="block text-[19px] mb-1">有建議？抓到 bug？歡迎來信</b>
          <p className="m-0 mb-2 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">
            哪裡難用、想要什麼功能，都可以說。回報 bug 的話，附上這幾樣會幫上大忙：
          </p>
          <ul className="list-disc m-0 mb-3 pl-[1.2em] text-[15px]">
            {BUG_CHECKLIST.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="flex gap-2.5 items-center flex-wrap">
            <code
              ref={mailCodeRef}
              className="font-mono font-bold text-[17px] bg-[#FFFDF6] dark:bg-[#1F1A17] border-2 border-dashed border-[#E6DCC8] dark:border-[#40362E] rounded-xl px-3.5 py-1.5 select-all [overflow-wrap:anywhere] text-[#3F2E24] dark:text-[#F4EBDD]"
            >
              hunter_nater@hotmail.com
            </code>
            <button
              type="button"
              onClick={handleCopyMail}
              className="font-bold text-sm bg-[#2D4A3A] dark:bg-[#A6D8BA] text-[#FAF5EA] dark:text-[#1D1815] border-0 rounded-full px-4 py-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#8EC8A5] focus-visible:outline-offset-2"
            >
              複製信箱
            </button>
            {copyStatus && (
              <span
                className="text-[#2D4A3A] dark:text-[#A6D8BA] font-bold text-sm"
                role="status"
              >
                {copyStatus}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Section: 常見問題 */}
      <section className="mt-11">
        <h2 className="text-[22px] mb-1 font-black text-[#2D4A3A] dark:text-[#A6D8BA] [text-wrap:balance]">
          常見問題
        </h2>
        <p className="text-[#6B5C50] dark:text-[#C2B3A2] mb-[18px] text-[15px]">
          遇到狀況先看這裡。
        </p>
        <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-3.5">
          {QA_ITEMS.map((item) => (
            <div
              key={item.q}
              className="bg-white dark:bg-[#292220] border-2 border-[#E6DCC8] dark:border-[#40362E] rounded-[20px] px-[18px] py-4 min-w-0"
            >
              <b className="block mb-1 text-[16.5px]">{item.q}</b>
              <p className="m-0 text-[#6B5C50] dark:text-[#C2B3A2] text-[15px]">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-11 text-[#6B5C50] dark:text-[#C2B3A2] text-[13px] border-t border-[#E6DCC8] dark:border-[#40362E] pt-3.5">
        測試期間，上限與內容可能調整，請以 App 內顯示為準。
      </footer>
    </div>
  );
};
