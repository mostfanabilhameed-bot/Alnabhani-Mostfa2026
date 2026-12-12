import React, { useEffect, useState } from 'react';
import {
  X,
  Scale,
  Send,
  Building,
  CheckCircle,
  FileCheck2,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { InboundTransaction, InboundDirective, User } from '../types';
import { api } from '../api/client';
import { DEFAULT_REFERRAL_DESTINATIONS } from '../constants/referralDestinations';

interface DirectiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: InboundTransaction | null;
  onSaveDirective: (transactionId: string, directive: InboundDirective) => void;
  currentUser: User;
}

export const DirectiveModal: React.FC<DirectiveModalProps> = ({
  isOpen,
  onClose,
  transaction,
  onSaveDirective,
  currentUser,
}) => {
  const [referralDestinations, setReferralDestinations] = useState<string[]>([...DEFAULT_REFERRAL_DESTINATIONS]);
  const [directedAt, setDirectedAt] = useState<string>(DEFAULT_REFERRAL_DESTINATIONS[0]);
  const [directiveText, setDirectiveText] = useState('');

  useEffect(() => {
    if (!isOpen || !transaction) return;
    setDirectedAt(transaction.directive?.directedAt || DEFAULT_REFERRAL_DESTINATIONS[0]);
    setDirectiveText(transaction.directive?.directiveText || '');
    api.getSettings().then((res) => {
      if (Array.isArray(res.settings?.referralDestinations) && res.settings.referralDestinations.length > 0) {
        setReferralDestinations(res.settings.referralDestinations);
        if (!transaction.directive?.directedAt) setDirectedAt(res.settings.referralDestinations[0]);
      }
    }).catch(() => {
      setReferralDestinations([...DEFAULT_REFERRAL_DESTINATIONS]);
    });
  }, [isOpen, transaction]);

  if (!isOpen || !transaction) return null;

  const quickDirectives = [
    'يُحال للمكتب الفني لدراسة أوراق القضية وإعداد مذكرة رأي للعرض علينا خلال 24 ساعة.',
    'تُحال للجهة المختصة بالنيابة لاستكمال إجراءات التحقيق وندب المختصين وفق الأصول.',
    'تُخاطب الجهة الوارد منها لاستيفاء المستندات والتحريات اللازمة قبل البت في الطلب.',
    'تُحال لإدارة تنفيذ الأحكام القضائية لمتابعة نفاذ الصك القضائي وإشعارنا بالنتيجة.',
    'تُحفظ المعاملة لسابقة الفصل فيها مع إخطار ذوي الشأن بالقرار.',
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!directiveText.trim()) return;

    const nowFormatted = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const directive: InboundDirective = {
      directiveText: directiveText.trim(),
      directedAt,
      directedBy: currentUser.name,
      actionRequired: transaction.directive?.actionRequired || 'تم استكمال التوجيه والإحالة من مدير القسم',
      date: nowFormatted,
    };

    onSaveDirective(transaction.id, directive);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-[#4A0E17] to-[#58141E] text-white p-4 sm:p-5 flex items-center justify-between border-b border-[#8B2635]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C5A059]/20 border border-[#C5A059]/40 flex items-center justify-center text-amber-200">
              <Scale className="w-5 h-5 text-[#C5A059]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">إصدار تأشير وتوجيه قضائي</h3>
              <p className="text-xs text-amber-100/75 mt-0.5">
                المعاملة: <span className="font-mono text-amber-200">{transaction.inboundNumber}</span> – {transaction.senderEntity}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-1.5 rounded-lg text-amber-100/70 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="إغلاق النافذة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto text-xs">
          {/* Transaction Subject Summary */}
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <span className="text-stone-500 font-semibold block mb-1">موضوع المعاملة:</span>
            <p className="font-bold text-stone-900 text-xs sm:text-sm">{transaction.subject}</p>
          </div>

          {/* Direct To */}
          <div>
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                الإدارة / الجهة المحال إليها التوجيه
              </label>
              <select
                value={directedAt}
                onChange={(e) => setDirectedAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20"
              >
                {referralDestinations.map((destination) => (
                  <option key={destination} value={destination}>{destination}</option>
                ))}
              </select>
            </div>

          </div>

          {/* Pre-canned Directives Shortcuts */}
          <div>
            <label className="block font-semibold text-stone-700 mb-1 flex items-center justify-between">
              <span>صيغ التوجيه القضائي السريعة</span>
              <span className="text-[10px] text-stone-400">انقر للإدراج المباشر</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {quickDirectives.map((qd, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setDirectiveText(qd)}
                  className="text-right p-1.5 rounded-lg bg-stone-100 hover:bg-[#58141E]/10 hover:text-[#58141E] text-stone-700 text-[11px] transition-colors line-clamp-1 max-w-full"
                >
                  {qd}
                </button>
              ))}
            </div>
          </div>

          {/* Directive Text */}
          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              نص التأشيرة والتوجيه القضائي <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={4}
              value={directiveText}
              onChange={(e) => setDirectiveText(e.target.value)}
              placeholder="اكتب التوجيه الصادر من معالي النائب العام أو مدير القسم..."
              className="w-full p-3 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 text-xs font-judicial-traditional text-base leading-relaxed"
            />
          </div>

          {/* Signer Info */}
          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 flex items-center justify-between">
            <span className="text-stone-700 font-semibold">الموجّه / صاحب التأشيرة:</span>
            <span className="font-bold text-[#58141E]">{currentUser.name}</span>
          </div>

          {/* Actions */}
          <div className="pt-3 border-t border-stone-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold flex items-center gap-2 shadow-sm"
            >
              <Send className="w-4 h-4 text-[#C5A059]" />
              <span>اعتماد وتثبيت التوجيه</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
