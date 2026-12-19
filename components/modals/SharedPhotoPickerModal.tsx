import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, ChevronDown, ChevronRight, Calendar, Layers, Camera, AlertCircle } from 'lucide-react';
import { ItemType, SharedImageRef } from '../../types';
import {
  buildSharedImageRefKey,
  EligibleSharedPhotoSource,
  getEligibleSharedPhotoSources,
  getSharedPhotoQuota,
  ImageSources,
} from '../../utils/sharedImages';
import { fingerprintImage } from '../../utils/imageFingerprint';
import { DEFAULT_MAX_IMAGES_PER_ITEM } from '../../utils/imageService';

interface SharedPhotoPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (nextSharedImages: SharedImageRef[]) => void;
  itemType: ItemType;
  excludeItemId?: string | null;
  isCarRental?: boolean;
  ownCount: number;
  initialSharedImages: SharedImageRef[];
  sources: ImageSources;
}

export const SharedPhotoPickerModal: React.FC<SharedPhotoPickerModalProps> = ({
  isOpen,
  onClose,
  onApply,
  itemType,
  excludeItemId,
  isCarRental = false,
  ownCount,
  initialSharedImages,
  sources,
}) => {
  const [draftRefs, setDraftRefs] = useState<SharedImageRef[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const { scheduleSources, bookingSources } = useMemo(
    () =>
      getEligibleSharedPhotoSources({
        itemType,
        excludeItemId,
        isCarRental,
        sources,
      }),
    [itemType, excludeItemId, isCarRental, sources]
  );

  // Initialize draft selection and default-expand sources that already have referenced photos (or the first available source)
  useEffect(() => {
    if (!isOpen) return;
    setDraftRefs(initialSharedImages.map((r) => ({ ...r })));

    const referencedSourceKeys = new Set<string>();
    for (const r of initialSharedImages) {
      if (r.src === 'booking') {
        referencedSourceKeys.add(`booking:${r.col}:${r.fromId}`);
      } else {
        referencedSourceKeys.add(`schedule:${r.fromId}`);
      }
    }

    const nextExpanded: Record<string, boolean> = {};
    const allSources = [...scheduleSources, ...bookingSources];
    if (referencedSourceKeys.size > 0) {
      for (const s of allSources) {
        if (referencedSourceKeys.has(s.key)) {
          nextExpanded[s.key] = true;
        }
      }
    } else if (allSources.length > 0) {
      nextExpanded[allSources[0].key] = true;
    }
    setExpandedKeys(nextExpanded);
  }, [isOpen, initialSharedImages, scheduleSources, bookingSources]);

  const draftKeySet = useMemo(
    () => new Set(draftRefs.map((r) => buildSharedImageRefKey(r))),
    [draftRefs]
  );

  const quota = getSharedPhotoQuota(ownCount, draftRefs.length, DEFAULT_MAX_IMAGES_PER_ITEM);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Compute hashes only when a user expands a source or toggles a photo.
  const togglePhoto = (source: EligibleSharedPhotoSource, img: string) => {
    const hash = fingerprintImage(img);
    const ref: SharedImageRef =
      source.src === 'booking'
        ? { src: 'booking', col: source.col, fromId: source.fromId, hash }
        : { src: 'schedule', fromId: source.fromId, hash };
    const key = buildSharedImageRefKey(ref);

    if (draftKeySet.has(key)) {
      setDraftRefs((prev) => prev.filter((r) => buildSharedImageRefKey(r) !== key));
      return;
    }

    if (quota.atLimit) {
      return;
    }

    setDraftRefs((prev) => [...prev, ref]);
  };

  const handleConfirm = () => {
    onApply(draftRefs);
    onClose();
  };

  if (!isOpen) return null;

  const renderSourceGroup = (groupTitle: string, list: EligibleSharedPhotoSource[], emptyHint: string) => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between px-1">
        <h4 className="text-xs font-black text-cocoa flex items-center gap-1.5">
          <Layers size={13} className="text-sage" />
          <span>{groupTitle}</span>
        </h4>
        <span className="text-[11px] font-bold text-gray-400">{list.length} 筆</span>
      </div>

      {list.length === 0 ? (
        <div className="bg-white/70 border border-dashed border-beige-dark rounded-2xl px-4 py-5 text-center text-xs font-bold text-gray-400">
          {emptyHint}
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((source) => {
            const isExpanded = Boolean(expandedKeys[source.key]);
            // Count selected refs belonging to this source without hashing all images when collapsed
            const selectedCountInSource = draftRefs.filter((r) => {
              if (r.src !== source.src) return false;
              if (source.src === 'booking' && r.col !== source.col) return false;
              return String(r.fromId) === source.fromId;
            }).length;

            // Only compute hashes for visible (expanded) source thumbnails
            const sourceImageHashes = isExpanded
              ? source.images.map((img) => {
                  const hash = fingerprintImage(img);
                  const ref: SharedImageRef =
                    source.src === 'booking'
                      ? { src: 'booking', col: source.col, fromId: source.fromId, hash }
                      : { src: 'schedule', fromId: source.fromId, hash };
                  const key = buildSharedImageRefKey(ref);
                  return { img, hash, key, isSelected: draftKeySet.has(key) };
                })
              : [];

            return (
              <div
                key={source.key}
                className="bg-white rounded-2xl border-2 border-beige-dark overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(source.key)}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAF8F2] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-cocoa break-words leading-snug">
                        {source.title}
                      </span>
                      {selectedCountInSource > 0 && (
                        <span className="text-[10px] font-black bg-sage text-white px-2 py-0.5 rounded-full">
                          已選 {selectedCountInSource}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 mt-1 text-[11px] font-bold text-gray-400">
                      {source.subtitle && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={11} />
                          {source.subtitle}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Camera size={11} />
                        {source.images.length} 張相片
                      </span>
                    </div>
                  </div>
                  <div className="text-gray-400 flex-shrink-0">
                    {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-dashed border-beige-dark bg-[#FAF8F2]/60">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {sourceImageHashes.map(({ img, key, isSelected }, idx) => {
                        const isDisabled = !isSelected && quota.atLimit;
                        return (
                          <button
                            key={`${key}-${idx}`}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => togglePhoto(source, img)}
                            aria-pressed={isSelected}
                            className={`relative aspect-video rounded-xl overflow-hidden border-2 transition-all ${
                              isSelected
                                ? 'border-sage ring-2 ring-sage/35 shadow-sm cursor-pointer'
                                : isDisabled
                                ? 'border-gray-200 opacity-45 cursor-not-allowed grayscale-[30%]'
                                : 'border-beige-dark hover:border-sage/70 cursor-pointer'
                            }`}
                          >
                            <img
                              src={img}
                              alt={`${source.title} 相片 ${idx + 1}`}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <div
                              className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center border-2 shadow-sm transition-colors ${
                                isSelected
                                  ? 'bg-sage border-white text-white'
                                  : 'bg-black/45 border-white/80 text-transparent'
                              }`}
                            >
                              <Check size={13} strokeWidth={3} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const modalContent = (
    <div
      className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[180] flex items-center justify-center p-3 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[#FAF8F2] w-full max-w-2xl max-h-[88vh] rounded-[2rem] border-4 border-beige-dark shadow-2xl flex flex-col overflow-hidden animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b-2 border-beige-dark flex items-center justify-between gap-3 flex-shrink-0 bg-white">
          <div className="min-w-0">
            <h3 className="text-lg font-black text-cocoa leading-tight">從同類型卡片選用照片</h3>
            <p className="text-[11px] font-bold text-gray-400 mt-0.5">
              只建立引用，不會重複存放圖片容量（目前 {quota.totalUsed}/{quota.maxTotal} 張）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-[#FAF8F2] rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-xs transition-colors flex-shrink-0 cursor-pointer"
            aria-label="關閉"
          >
            <X size={18} />
          </button>
        </div>

        {/* Limit Warning Banner */}
        {quota.atLimit && (
          <div className="mx-4 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2 flex-shrink-0">
            <AlertCircle size={15} className="flex-shrink-0 text-amber-600" />
            <span>已達 {DEFAULT_MAX_IMAGES_PER_ITEM} 張上限，取消勾選其他照片後才能再選。</span>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto custom-scroll px-4 sm:px-6 py-4 space-y-5">
          {renderSourceGroup(
            '同類型行程卡',
            scheduleSources,
            '目前沒有同類型的其他行程卡有照片'
          )}
          {renderSourceGroup(
            '預訂',
            bookingSources,
            '目前沒有對應的預訂資料有照片'
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t-2 border-beige-dark bg-white flex items-center justify-between gap-3 flex-shrink-0">
          <span className="text-xs font-bold text-gray-500">
            已選共用 {draftRefs.length} 張 · 合計 {quota.totalUsed}/{quota.maxTotal}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl font-bold text-sm text-gray-500 bg-[#FAF8F2] border-2 border-beige-dark hover:bg-gray-100 transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-5 py-2.5 rounded-xl font-black text-sm text-white bg-sage hover:bg-sage-dark border-2 border-sage-dark shadow-hard-sage active:translate-y-0.5 active:shadow-none transition-all cursor-pointer"
            >
              完成
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
