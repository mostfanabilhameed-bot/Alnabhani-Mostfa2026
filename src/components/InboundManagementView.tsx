import React, { useState, useMemo } from 'react';
import {
  Search,
  PlusCircle,
  Inbox,
  Eye,
  Send,
  RotateCcw,
  FileText,
  FileEdit,
} from 'lucide-react';
import {
  InboundTransaction,
  InboundFilter,
  User,
  InboundUrgency,
  InboundStatus,
  ModificationRequest,
} from '../types';
import {
  filterInbound,
  getUrgencyInfo,
  getStatusInfo,
  INBOUND_TYPES,
  getDisplaySequenceNumber,
  getDisplayInboundYear,
} from '../utils/inboundLogic';
import { hasUserPermission } from '../utils/permissionGuard';

interface InboundManagementViewProps {
  transactions: InboundTransaction[];
  currentUser: User;
  onOpenNewModal: () => void;
  onSelectTransaction: (item: InboundTransaction) => void;
  onOpenDirective: (item: InboundTransaction) => void;
  onOpenPdfViewer?: (item: InboundTransaction) => void;
  onDischargeDirective?: (item: InboundTransaction) => void;
  onFinalDispatch?: (item: InboundTransaction) => void;
  onRequestModification?: (item: InboundTransaction) => void;
  onReviewModification?: (item: InboundTransaction, mod: ModificationRequest) => void;
}

export const InboundManagementView: React.FC<InboundManagementViewProps> = ({
  transactions,
  currentUser,
  onOpenNewModal,
  onSelectTransaction,
  onOpenDirective,
  onOpenPdfViewer,
  onDischargeDirective,
  onFinalDispatch,
  onRequestModification,
  onReviewModification,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<InboundStatus | 'all'>('all');
  const [selectedUrgency, setSelectedUrgency] = useState<InboundUrgency | 'all'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string | 'all'>('all');

  const canCreate = hasUserPermission(currentUser, 'canCreateInbound');
  const canDirect = hasUserPermission(currentUser, 'canAddDirective');
  const canDischarge = hasUserPermission(currentUser, 'canDischargeDirective');
  const canDispatch = hasUserPermission(currentUser, 'canFinalDispatch');
  const canRequestMod = hasUserPermission(currentUser, 'canRequestModification');
  const canReviewMod = hasUserPermission(currentUser, 'canReviewModification');

  // Combine the 6 official inbound types with any legacy categories present in historical records
  const availableCategories = useMemo(() => {
    const set = new Set<string>(INBOUND_TYPES);
    transactions.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set);
  }, [transactions]);

  const filterConfig: InboundFilter = {
    search: searchTerm,
    status: selectedStatus,
    urgency: selectedUrgency,
    category: selectedCategory,
  };

  const filteredItems = filterInbound(transactions, filterConfig);

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedStatus('all');
    setSelectedUrgency('all');
    setSelectedCategory('all');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-semibold text-[#58141E]">
              {currentUser.role === 'clerk'
                ? 'سجل قيد ومتابعة الوارد'
                : currentUser.role === 'attorney_general'
                ? 'سجل معاملات مكتب معالي النائب العام'
                : 'سجل الوارد العام'}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
            جدول إدارة وقيد الوارد الإلكتروني
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            متابعة المعاملات المسجلة، حالة ترحيلها إلى النائب العام، ومرفقاتها الأصلية بصيغة PDF.
          </p>
        </div>

        {canCreate && (
          <button
            onClick={onOpenNewModal}
            type="button"
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold shadow-sm shadow-[#58141E]/20 hover:shadow-md transition-all flex items-center justify-center gap-2"
          >
            <PlusCircle className="w-4 h-4 text-[#C5A059]" />
            <span>تسجيل وارد جديد</span>
          </button>
        )}
      </div>

      {/* Quick Status Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
        {[
          { id: 'all', label: 'كافة المعاملات', count: transactions.length },
          {
            id: 'referred_to_ag',
            label: 'بانتظار مراجعة النائب العام',
            count: transactions.filter((t) => t.status === 'referred_to_ag').length,
          },
          {
            id: 'approved',
            label: 'تم التوجيه والاعتماد',
            count: transactions.filter((t) => t.status === 'approved').length,
          },
          {
            id: 'under_review',
            label: 'تمت المراجعة',
            count: transactions.filter((t) => t.status === 'under_review').length,
          },
          {
            id: 'dispatched',
            label: 'تم التوجيه والترحيل',
            count: transactions.filter((t) => t.status === 'dispatched').length,
          },
        ].map((tab) => {
          const isActive = selectedStatus === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSelectedStatus(tab.id as InboundStatus | 'all')}
              className={`px-3.5 py-2 rounded-xl font-semibold transition-all shrink-0 flex items-center gap-2 ${
                isActive
                  ? 'bg-[#58141E] text-white shadow-xs'
                  : 'bg-white text-stone-600 border border-stone-200/80 hover:bg-stone-50'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono tabular-nums text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  isActive ? 'bg-[#C5A059] text-[#4A0E17]' : 'bg-stone-100 text-stone-500'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Main Search Input */}
          <div className="md:col-span-5 relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ابحث برقم الوارد، السنة، جهة الورود، أو موضوع الوارد..."
              className="w-full pl-3 pr-9 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 focus:border-[#58141E]"
            />
            <Search className="w-4 h-4 text-stone-400 absolute right-3 top-2.5" />
          </div>

          {/* Inbound Type Filter */}
          <div className="md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20"
            >
              <option value="all">كل أنواع الوارد</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Importance Filter */}
          <div className="md:col-span-3">
            <select
              value={selectedUrgency}
              onChange={(e) => setSelectedUrgency(e.target.value as InboundUrgency | 'all')}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20"
            >
              <option value="all">كل مستويات الأهمية</option>
              <option value="routine">عادي</option>
              <option value="urgent">مهم</option>
              <option value="top_urgent">عاجل</option>
              <option value="immediate">عاجل (فوري - تاريخي)</option>
            </select>
          </div>

          {/* Reset Filters */}
          <div className="md:col-span-1 flex items-center">
            <button
              onClick={resetFilters}
              type="button"
              className="w-full py-2 px-2.5 rounded-xl border border-stone-200 text-stone-500 hover:text-stone-800 hover:bg-stone-50 text-xs font-semibold flex items-center justify-center gap-1"
              title="إعادة ضبط الفلاتر"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="md:hidden">إعادة ضبط</span>
            </button>
          </div>
        </div>

        {/* Filter Summary */}
        <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
          <span>
            المعاملات المعروضة: <strong className="font-mono tabular-nums">{filteredItems.length}</strong> من أصل{' '}
            <strong className="font-mono tabular-nums">{transactions.length}</strong> معاملة
          </span>
          <span className="text-[#58141E] font-medium">حساب: {currentUser.title}</span>
        </div>
      </div>

      {/* Main Administrative Table */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs" aria-label="جدول المعاملات الواردة">
            <thead>
              <tr className="bg-stone-50/90 border-b border-stone-200 text-stone-600 font-bold">
                <th className="py-3.5 px-4 font-bold text-stone-700">رقم الوارد / السنة / الوصول</th>
                <th className="py-3.5 px-3 font-bold text-stone-700">جهة الورود</th>
                <th className="py-3.5 px-3 font-bold text-stone-700">موضوع الوارد ونوعه</th>
                <th className="py-3.5 px-3 font-bold text-stone-700 text-center">الأهمية</th>
                <th className="py-3.5 px-3 font-bold text-stone-700 text-center">المرفق PDF</th>
                <th className="py-3.5 px-3 font-bold text-stone-700 text-center">حالة الترحيل والمراجعة</th>
                <th className="py-3.5 px-4 font-bold text-stone-700 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-stone-400">
                    <Inbox className="w-8 h-8 mx-auto mb-2 text-stone-300" />
                    <span>لا توجد معاملات مطابقة لمعايير البحث الحالية.</span>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const urgency = getUrgencyInfo(item.urgency);
                  const status = getStatusInfo(item.status);
                  const hasPendingMod = item.modificationRequest && item.modificationRequest.status === 'pending';
                  const needsDischarge = item.directive && (!item.dischargedDraft || !item.dischargedDraft.isFinalized);
                  const seqNum = getDisplaySequenceNumber(item);
                  const inbYear = getDisplayInboundYear(item);
                  const hasPdf = item.attachmentsList && item.attachmentsList.length > 0;

                  return (
                    <tr key={item.id} className="hover:bg-amber-50/30 transition-colors group">
                      {/* Inbound Number, Year & Arrival Date */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums font-extrabold text-[#58141E] text-sm">
                            #{seqNum}
                          </span>
                          <span className="font-mono tabular-nums text-[10px] text-stone-500 bg-stone-100 px-1.5 py-0.5 rounded">
                            {inbYear}
                          </span>
                        </div>
                        <div className="text-[10px] text-stone-400 font-mono tabular-nums mt-0.5">
                          {item.inboundDate}
                        </div>
                      </td>

                      {/* Sender Entity */}
                      <td className="py-3.5 px-3 min-w-[170px]">
                        <div className="font-semibold text-stone-900 leading-snug">
                          {item.senderEntity}
                        </div>
                        <div className="text-[10px] text-stone-400 font-mono tabular-nums mt-0.5">
                          {item.inboundNumber}
                        </div>
                      </td>

                      {/* Subject & Category */}
                      <td className="py-3.5 px-3 max-w-xs">
                        <div
                          onClick={() => onSelectTransaction(item)}
                          className="font-bold text-stone-900 group-hover:text-[#58141E] transition-colors line-clamp-2 cursor-pointer leading-relaxed"
                        >
                          {item.subject}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-[10px] text-[#58141E] bg-[#58141E]/8 font-semibold px-2 py-0.5 rounded">
                            {item.category}
                          </span>
                          {hasPendingMod && (
                            <span className="text-[10px] text-amber-800 bg-amber-100 font-bold px-1.5 py-0.5 rounded">
                              طلب تعديل معلق
                            </span>
                          )}
                          {needsDischarge && (
                            <span className="text-[10px] text-blue-800 bg-blue-50 font-bold px-1.5 py-0.5 rounded">
                              بانتظار التفريغ
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Urgency */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <span className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded border ${urgency.badgeClass}`}>
                          {urgency.label}
                        </span>
                      </td>

                      {/* Original PDF Attachment */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {hasPdf ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenPdfViewer ? onOpenPdfViewer(item) : onSelectTransaction(item)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-[#58141E]/10 text-stone-700 hover:text-[#58141E] font-semibold text-[11px] transition-colors"
                            title={item.attachmentsList[0].name}
                          >
                            <FileText className="w-3.5 h-3.5 text-[#58141E]" />
                            <span>معاينة PDF</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-stone-400">—</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <span className={`inline-block text-[11px] font-medium px-2.5 py-0.5 rounded border ${status.badgeClass}`}>
                          {status.label}
                        </span>
                      </td>

                      {/* Authorized Action Buttons */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => onSelectTransaction(item)}
                            type="button"
                            className="p-1.5 rounded-lg bg-stone-100 hover:bg-[#58141E] hover:text-white text-stone-600 transition-colors"
                            title="استعراض بطاقة المعاملة"
                            aria-label={`استعراض المعاملة ${item.inboundNumber}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {canReviewMod && hasPendingMod && (
                            <button
                              onClick={() => onReviewModification && onReviewModification(item, item.modificationRequest!)}
                              type="button"
                              className="p-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition-colors animate-pulse"
                              title="البت في طلب التعديل"
                            >
                              <FileEdit className="w-4 h-4" />
                            </button>
                          )}

                          {canDirect && !item.isLocked && (
                            <button
                              onClick={() => onOpenDirective(item)}
                              type="button"
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-[#C5A059] hover:text-[#4A0E17] text-[#C5A059] border border-amber-200 transition-colors"
                              title="إصدار تأشيرة وتوجيه"
                              aria-label={`تأشير المعاملة ${item.inboundNumber}`}
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          )}

                          {canRequestMod && !item.directive?.isLocked && (
                            <button
                              onClick={() => onRequestModification && onRequestModification(item)}
                              type="button"
                              className="p-1.5 rounded-lg bg-stone-100 hover:bg-amber-100 text-stone-600 hover:text-amber-900 transition-colors"
                              title="طلب تعديل بيانات القيد"
                            >
                              <FileEdit className="w-4 h-4" />
                            </button>
                          )}

                          {canDischarge && needsDischarge && (
                            <button
                              onClick={() => onDischargeDirective && onDischargeDirective(item)}
                              type="button"
                              className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 transition-colors"
                              title="تفريغ التوجيه القضائي"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                          )}

                          {canDispatch && ((item.dischargedDraft?.isFinalized || item.status === 'dispatched') || (currentUser.role === 'dept_head' && item.signedDocument && item.directive?.isLocked)) && item.status !== 'archived' && (
                            <button
                              onClick={() => onFinalDispatch && onFinalDispatch(item)}
                              type="button"
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors"
                              title="الترحيل النهائي"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
