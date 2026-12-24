import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import { List, RotateCcw, X } from 'lucide-react';
import { useViewportOrientation } from '../../src/utils/useViewportOrientation';

export const MAP_FULLSCREEN_HOST_ID = 'map-fullscreen-host';

function ensureFullscreenHost(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null;
  let host = document.getElementById(MAP_FULLSCREEN_HOST_ID) as HTMLDivElement | null;
  if (!host) {
    host = document.createElement('div');
    host.id = MAP_FULLSCREEN_HOST_ID;
    document.body.appendChild(host);
  }
  return host;
}

export interface MapFullscreenShellProps {
  isOpen: boolean;
  ariaLabel: string;
  mapContainerRef: React.RefObject<HTMLDivElement | null>;
  mapInstanceRef: React.RefObject<L.Map | null>;
  originalParentRef: React.RefObject<HTMLDivElement | null>;
  onProgrammaticMove: (map: L.Map, fn: () => void) => void;
  onClose: () => void;
  onResetView: () => void;
  drawerLabel: string;
  drawerIcon?: React.ReactNode;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onCloseDrawer: () => void;
  isDrawingActive?: boolean;
  hasBlockingModal?: boolean;
  restoreFocusRef?: React.RefObject<HTMLButtonElement | null>;
  topCenter?: React.ReactNode;
  topBanner?: React.ReactNode;
  bottomBar?: React.ReactNode;
  bottomCard?: React.ReactNode;
  osmAttributionUrl: string;
  children?: React.ReactNode;
}

export const MapFullscreenShell: React.FC<MapFullscreenShellProps> = ({
  isOpen,
  ariaLabel,
  mapContainerRef,
  mapInstanceRef,
  originalParentRef,
  onProgrammaticMove,
  onClose,
  onResetView,
  drawerLabel,
  drawerIcon,
  drawerOpen,
  onToggleDrawer,
  onCloseDrawer,
  isDrawingActive = false,
  hasBlockingModal = false,
  restoreFocusRef,
  topCenter,
  topBanner,
  bottomBar,
  bottomCard,
  osmAttributionUrl,
  children,
}) => {
  const { isLandscape } = useViewportOrientation();
  const mapSlotRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);
  const savedScrollLockRef = useRef<{
    overflow: string;
    overscrollBehavior: string;
  } | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isDrawingActiveRef = useRef(isDrawingActive);
  isDrawingActiveRef.current = isDrawingActive;
  const hasBlockingModalRef = useRef(hasBlockingModal);
  hasBlockingModalRef.current = hasBlockingModal;
  const onProgrammaticMoveRef = useRef(onProgrammaticMove);
  onProgrammaticMoveRef.current = onProgrammaticMove;

  const syncMapSizeAndView = (saved?: { center: L.LatLng; zoom: number } | null) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const targetCenter = saved?.center ?? map.getCenter();
    const targetZoom = saved?.zoom ?? map.getZoom();
    onProgrammaticMoveRef.current(map, () => {
      map.invalidateSize({ animate: false, pan: false });
      map.setView(targetCenter, targetZoom, { animate: false });
    });
  };

  // Relocate existing Leaflet container DOM node into/out of fullscreen slot
  useLayoutEffect(() => {
    const container = mapContainerRef.current;
    const originalParent = originalParentRef.current;
    const map = mapInstanceRef.current;
    const slot = mapSlotRef.current;

    if (isOpen && container && slot) {
      const saved = map ? { center: map.getCenter(), zoom: map.getZoom() } : null;
      if (container.parentElement !== slot) {
        slot.appendChild(container);
      }
      if (map?.zoomControl) {
        try {
          map.zoomControl.setPosition('bottomleft');
        } catch {
          // ignore if control removed
        }
      }
      syncMapSizeAndView(saved);
      const timer = window.setTimeout(() => syncMapSizeAndView(saved), 200);
      return () => {
        window.clearTimeout(timer);
      };
    }

    if (!isOpen && container && originalParent && container.parentElement !== originalParent) {
      const saved = map ? { center: map.getCenter(), zoom: map.getZoom() } : null;
      originalParent.appendChild(container);
      if (map?.zoomControl) {
        try {
          map.zoomControl.setPosition('topleft');
        } catch {
          // ignore if control removed
        }
      }
      syncMapSizeAndView(saved);
      const timer = window.setTimeout(() => syncMapSizeAndView(saved), 160);
      return () => {
        window.clearTimeout(timer);
      };
    }
  }, [isOpen]);

  // Safety cleanup: always return map node to originalParent on unmount
  useLayoutEffect(() => {
    return () => {
      const container = mapContainerRef.current;
      const originalParent = originalParentRef.current;
      const map = mapInstanceRef.current;
      if (container && originalParent && container.parentElement !== originalParent) {
        originalParent.appendChild(container);
        if (map?.zoomControl) {
          try {
            map.zoomControl.setPosition('topleft');
          } catch {
            // ignore
          }
        }
        try {
          map?.invalidateSize({ animate: false, pan: false });
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Lock background scroll while fullscreen is open (always restore on close/unmount)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isOpen) {
      const root = document.documentElement;
      if (!savedScrollLockRef.current) {
        savedScrollLockRef.current = {
          overflow: root.style.overflow,
          overscrollBehavior: root.style.overscrollBehavior,
        };
      }
      root.style.overflow = 'hidden';
      root.style.overscrollBehavior = 'none';
      return () => {
        if (savedScrollLockRef.current) {
          root.style.overflow = savedScrollLockRef.current.overflow;
          root.style.overscrollBehavior = savedScrollLockRef.current.overscrollBehavior;
          savedScrollLockRef.current = null;
        }
      };
    }
  }, [isOpen]);

  // Focus management: focus close button on open, restore trigger button on close
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      window.requestAnimationFrame(() => {
        closeBtnRef.current?.focus();
      });
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      window.requestAnimationFrame(() => {
        restoreFocusRef?.current?.focus();
      });
    }
  }, [isOpen, restoreFocusRef]);

  // Esc key closes fullscreen (unless drawing mode or blocking modal is active)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isDrawingActiveRef.current || hasBlockingModalRef.current) return;
      onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Recalculate map size 200ms after orientation or viewport resize
  useEffect(() => {
    if (!isOpen) return;
    let timer: number | null = null;
    const schedule = () => {
      const map = mapInstanceRef.current;
      const saved = map ? { center: map.getCenter(), zoom: map.getZoom() } : null;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        syncMapSizeAndView(saved);
        timer = null;
      }, 200);
    };

    window.addEventListener('orientationchange', schedule);
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('orientationchange', schedule);
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
    };
  }, [isOpen]);

  // Keep map crisp & centered when toggling drawer
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      syncMapSizeAndView(null);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [isOpen, drawerOpen, isLandscape]);

  const host = ensureFullscreenHost();
  if (!isOpen || !host) return null;

  const isBottomDrawerOpen = drawerOpen && !isLandscape;
  const isRightDrawerOpen = drawerOpen && isLandscape;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      className="fixed inset-0 z-[60] w-full overflow-hidden bg-[color:var(--tm-cream,#F7F4EB)] select-none"
      style={{ height: '100dvh' }}
    >
      {/* Full-bleed Leaflet map slot (same DOM node relocated here) */}
      <div
        ref={mapSlotRef}
        className={`mochi-map-fullscreen-slot absolute inset-0 w-full h-full z-0 ${
          isBottomDrawerOpen ? 'mochi-map-fullscreen-slot--bottom-drawer' : ''
        }`}
      />

      {/* Top floating bar (respects notch & landscape safe areas) */}
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 z-[450] flex items-start justify-between gap-2"
        style={{
          paddingTop: 'max(10px, env(safe-area-inset-top, 0px))',
          paddingLeft: 'max(10px, env(safe-area-inset-left, 0px))',
          paddingRight: isRightDrawerOpen
            ? 'calc(clamp(280px, 36vw, 420px) + 10px)'
            : 'max(10px, env(safe-area-inset-right, 0px))',
        }}
      >
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="關閉全螢幕地圖"
          title="關閉全螢幕"
          className="mochi-map-fs-btn pointer-events-auto min-w-[44px] min-h-[44px] px-2.5 rounded-2xl bg-[#FFFDF6]/94 border-2 border-[#4A3024] text-[#4A3024] shadow-md flex items-center justify-center hover:bg-[#FAF5EA] active:scale-95 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#47634F] focus-visible:outline-offset-2"
        >
          <X size={20} strokeWidth={2.5} />
        </button>

        {topCenter && (
          <div className="pointer-events-auto min-w-0 flex justify-center">
            {topCenter}
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onResetView}
            aria-label="重設地圖視野"
            title="重設視野"
            className="mochi-map-fs-btn min-w-[44px] min-h-[44px] px-2.5 rounded-2xl bg-[#FFFDF6]/94 border-2 border-[#4A3024] text-[#4A3024] shadow-md inline-flex items-center justify-center gap-1 text-xs font-black hover:bg-[#E4EDE5] active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#47634F] focus-visible:outline-offset-2"
          >
            <RotateCcw size={16} strokeWidth={2.5} />
            <span className="hidden sm:inline">重設視野</span>
          </button>
          <button
            type="button"
            onClick={onToggleDrawer}
            aria-expanded={drawerOpen}
            aria-label={drawerOpen ? `關閉${drawerLabel}` : `開啟${drawerLabel}`}
            className={`mochi-map-fs-btn min-w-[44px] min-h-[44px] px-3 rounded-2xl border-2 shadow-md inline-flex items-center justify-center gap-1.5 text-xs font-black active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#47634F] focus-visible:outline-offset-2 ${
              drawerOpen
                ? 'bg-[#47634F] border-[#2D4A3A] text-white'
                : 'bg-[#FFFDF6]/94 border-[#4A3024] text-[#4A3024] hover:bg-[#E4EDE5]'
            }`}
          >
            {drawerIcon ?? <List size={16} strokeWidth={2.5} />}
            <span>{drawerLabel}</span>
          </button>
        </div>
      </div>

      {/* Optional top banner (e.g. concise drawing instruction) */}
      {topBanner && (
        <div
          className="pointer-events-none absolute left-0 right-0 z-[440] flex justify-center"
          style={{
            top: 'calc(max(10px, env(safe-area-inset-top, 0px)) + 52px)',
            paddingLeft: 'max(10px, env(safe-area-inset-left, 0px))',
            paddingRight: isRightDrawerOpen
              ? 'calc(clamp(280px, 36vw, 420px) + 10px)'
              : 'max(10px, env(safe-area-inset-right, 0px))',
          }}
        >
          <div className="pointer-events-auto max-w-full">{topBanner}</div>
        </div>
      )}

      {/* Permanent OSM Attribution (always visible, respects safe areas and drawer) */}
      <div
        className="absolute z-[440] bg-white/92 px-2 py-0.5 rounded-md border border-[#E0E5D5] text-[10px] font-bold text-[#4A3024] shadow-2xs"
        style={{
          bottom: isBottomDrawerOpen
            ? 'calc(50% + 6px)'
            : 'max(8px, env(safe-area-inset-bottom, 0px))',
          right: isRightDrawerOpen
            ? 'calc(clamp(280px, 36vw, 420px) + 8px)'
            : 'max(10px, env(safe-area-inset-right, 0px))',
        }}
      >
        <a
          href={osmAttributionUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline"
        >
          © OpenStreetMap contributors
        </a>
      </div>

      {/* Optional bottom action bar / info card (avoids bottomleft 44px zoom buttons & safe area) */}
      {(bottomBar || bottomCard) && !isBottomDrawerOpen && (
        <div
          className="pointer-events-none absolute z-[450] flex flex-col items-center gap-2"
          style={{
            bottom: 'max(10px, env(safe-area-inset-bottom, 0px))',
            left: 'calc(max(10px, env(safe-area-inset-left, 0px)) + 54px)',
            right: isRightDrawerOpen
              ? 'calc(clamp(280px, 36vw, 420px) + 10px)'
              : 'max(10px, env(safe-area-inset-right, 0px))',
            paddingBottom: '20px',
          }}
        >
          {bottomCard && <div className="pointer-events-auto w-full max-w-md">{bottomCard}</div>}
          {bottomBar && <div className="pointer-events-auto w-full max-w-lg">{bottomBar}</div>}
        </div>
      )}

      {/* Drawer: bottom 50% sheet in portrait, right side panel in landscape */}
      {isLandscape ? (
        <aside
          aria-label={drawerLabel}
          aria-hidden={!drawerOpen}
          className={`mochi-map-fs-drawer absolute top-0 bottom-0 right-0 z-[460] bg-[#FAF8F2]/98 border-l-2 border-[#4A3024] shadow-2xl flex flex-col ${
            drawerOpen
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : 'translate-x-full opacity-0 pointer-events-none'
          }`}
          style={{
            width: 'clamp(280px, 36vw, 420px)',
            paddingTop: 'max(10px, env(safe-area-inset-top, 0px))',
            paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
            paddingRight: 'env(safe-area-inset-right, 0px)',
          }}
        >
          <div className="flex items-center justify-between gap-2 px-3 pb-2 border-b-2 border-[#E0E5D5] shrink-0">
            <span className="text-xs font-black text-[#4A3024]">{drawerLabel}</span>
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label={`收合${drawerLabel}`}
              className="mochi-map-fs-btn min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#E0E5D5] text-[#4A3024] flex items-center justify-center hover:bg-[#E4EDE5] cursor-pointer"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto custom-scroll p-3">
            {children}
          </div>
        </aside>
      ) : (
        <aside
          aria-label={drawerLabel}
          aria-hidden={!drawerOpen}
          className={`mochi-map-fs-drawer absolute left-0 right-0 bottom-0 z-[460] h-[50%] max-h-[55dvh] bg-[#FAF8F2]/98 border-t-2 border-[#4A3024] rounded-t-3xl shadow-2xl flex flex-col ${
            drawerOpen
              ? 'translate-y-0 opacity-100 pointer-events-auto'
              : 'translate-y-full opacity-0 pointer-events-none'
          }`}
          style={{
            paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
            paddingLeft: 'env(safe-area-inset-left, 0px)',
            paddingRight: 'env(safe-area-inset-right, 0px)',
          }}
        >
          <div className="flex flex-col items-center pt-1.5 pb-1 px-3 border-b border-[#E0E5D5] shrink-0">
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label={`收合${drawerLabel}`}
              className="mochi-map-fs-btn min-h-[32px] px-4 flex flex-col items-center justify-center gap-1 cursor-pointer rounded-full hover:bg-[#E4EDE5]/60 focus-visible:outline-2 focus-visible:outline-[#47634F]"
            >
              <span aria-hidden="true" className="w-10 h-1.5 rounded-full bg-[#C7B8A5]" />
              <span className="text-[11px] font-black text-[#4A3024] leading-none">{drawerLabel}</span>
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto custom-scroll p-3">
            {children}
          </div>
        </aside>
      )}
    </div>,
    host
  );
};
