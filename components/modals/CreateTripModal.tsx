import React, { useState } from 'react';
import { X } from 'lucide-react';
import { AutoWrapInput } from '../AutoWrapInput';

export const CreateTripModal = ({ isOpen, onClose, onConfirm }: { isOpen: boolean, onClose: () => void, onConfirm: (name: string) => void }) => {
    const [name, setName] = useState('');
    if (!isOpen) return null;
    return (
        <div 
          className="fixed inset-0 bg-[#FAF8F2] z-[70] flex flex-col animate-fade-in" 
          onClick={onClose}
        >
            <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                    <h3 className="text-xl font-black text-cocoa">建立新行程</h3>
                    <button onClick={onClose} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                        <X size={18} />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto flex items-center">
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-4">
                        <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark shadow-sm">
                            <label className="text-xs font-bold text-gray-400 block mb-2">行程名稱</label>
                            <AutoWrapInput 
                                autoFocus
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="w-full text-lg font-bold text-cocoa outline-none bg-transparent placeholder:text-gray-300"
                                placeholder="例如: 東京五日遊"
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && name) {
                                        onConfirm(name);
                                    }
                                }}
                            />
                        </div>
                    </div>
                </div>
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                    <div className="flex gap-3 pr-1.5 pb-1.5">
                        <button onClick={onClose} className="flex-1 py-3 rounded-2xl font-bold text-gray-400 bg-white border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm">取消</button>
                        <button onClick={() => name && onConfirm(name)} disabled={!name} className="flex-1 py-3 rounded-2xl font-black text-white bg-sage hover:bg-sage-dark shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all disabled:opacity-50 disabled:shadow-none text-sm">建立行程</button>
                    </div>
                </div>
            </div>
        </div>
    );
};
