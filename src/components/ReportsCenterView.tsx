import React, { useCallback, useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  Download,
  Search,
  RefreshCw,
  LockKeyhole,
} from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import { InboundTransaction, InboundStats, SectionCode, User } from '../types';
import { JudicialEmblem } from './JudicialEmblem';
import { getUrgencyInfo, getConfidentialityInfo, getStatusInfo } from '../utils/inboundLogic';
import { SECTION_DEFINITIONS, getPrimarySection } from '../utils/permissionGuard';
import { api } from '../api/client';

const DEFAULT_REPORT_TEMPLATE: Record<string, string> = {
  country: 'الجمهورية – السلطة القضائية',
  authority: 'النيابة العامة',
  office: 'مكتب معالي النائب العام',
  department: 'الإدارة العامة للاتصالات الإدارية وقيد الوارد',
  emblemSubtitle: 'مكتب النائب العام',
  referenceLabel: 'الرقم المرجعي',
  confidentiality: 'رسمي وموثق',
  serial: 'م',
  inboundNumber: 'رقم القيد',
  senderEntity: 'الجهة الوارد منها',
  externalLetter: 'رقم وتاريخ الكتاب',
  subject: 'موضوع المعاملة',
  urgency: 'الأسبقية',
  confidentialityColumn: 'السرية',
  status: 'التوجيه / الحالة',
  clerkSignatureTitle: 'مأمور قيد القسم',
  clerkSignatureName: 'الموظف المختص',
  managerSignatureTitle: 'مدير القسم المختص',
  managerSignatureName: 'اعتماد الإدارة',
  agSignatureTitle: 'معالي المستشار / النائب العام',
  agSignatureName: 'النائب العام للجمهورية',
  officialStamp: '[ ختم الاعتماد الرسمي ]',
  footer: 'سجل إلكتروني رسمي مستخرج من نظام الأقسام الإدارية المعزولة بالنيابة العامة.',
  titleDaily: 'كشف قيد القسم المعتمد – للفترة المحددة',
  titleUrgent: 'بيان المعاملات والمراسلات ذات الأسبقية العاجلة والفورية',
  titleAgReferred: 'كشف المعاملات المحالة للعرض والتوجيه بمكتب معالي النائب العام',
  titleCompleted: 'بيان المعاملات المكتملة المنجزة بالقسم',
  titleAll: 'التقرير الإحصائي الشامل لحركة معاملات القسم',
};

const DEFAULT_SYSTEM_LABELS: Record<string, string> = {
  reportsModule: 'مركز التقارير',
  officialDocument: 'المستند الرسمي',
};

const SECTION_STATUS_LABELS: Record<string, string> = {
  new: 'جديد',
  in_progress: 'قيد الإجراء',
  completed: 'مكتمل',
  archived: 'مؤرشف',
};

interface ReportRow {
  id: string;
  section: SectionCode;
  inboundNumber: string;
  sequenceNumber: number;
  inboundYear: number;
  senderEntity: string;
  externalLetter: string;
  externalLetterDate: string;
  subject: string;
  category: string;
  urgency: string;
  confidentiality: string;
  isConfidential: boolean;
  status: string;
  date: string;
  registeredByName: string;
  directiveNote: string;
}

interface ReportsCenterViewProps {
  currentUser: User;
  initialSection?: SectionCode;
  transactions?: InboundTransaction[];
  stats?: InboundStats;
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const ReportsCenterView: React.FC<ReportsCenterViewProps> = ({
  currentUser,
  initialSection,
}) => {
  const canSwitchSections = currentUser.role === 'admin' || currentUser.role === 'attorney_general';
  const lockedUserSection = getPrimarySection(currentUser);
  const [selectedSection, setSelectedSection] = useState<SectionCode>(
    canSwitchSections ? initialSection || 'PRIMARY_INBOUND' : lockedUserSection
  );

  // Sync section whenever user or requested initialSection changes (and never allow unauthorized switching)
  useEffect(() => {
    if (!canSwitchSections) {
      setSelectedSection(getPrimarySection(currentUser));
    } else if (initialSection) {
      setSelectedSection(initialSection);
    }
  }, [canSwitchSections, currentUser, initialSection]);

  const activeSection = canSwitchSections ? selectedSection : lockedUserSection;
  const activeDef = SECTION_DEFINITIONS[activeSection];

  const [reportType, setReportType] = useState<'all' | 'daily' | 'urgent' | 'ag_referred' | 'completed'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [urgencyFilter, setUrgencyFilter] = useState('all');

  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [template, setTemplate] = useState(DEFAULT_REPORT_TEMPLATE);
  const [labels, setLabels] = useState(DEFAULT_SYSTEM_LABELS);
  const [printOrientation, setPrintOrientation] = useState<'portrait' | 'landscape'>('portrait');

  useEffect(() => {
    api
      .getSettings()
      .then((res) => {
        const sectionSettings = res.settings?.sectionSettings?.[activeSection];
        if (sectionSettings?.reportTemplate || res.settings?.reportTemplate) {
          setTemplate({
            ...DEFAULT_REPORT_TEMPLATE,
            ...(sectionSettings?.reportTemplate || res.settings.reportTemplate),
          });
        }
        if (sectionSettings?.systemLabels || res.settings?.systemLabels) {
          setLabels({
            ...DEFAULT_SYSTEM_LABELS,
            ...(sectionSettings?.systemLabels || res.settings.systemLabels),
          });
        }
      })
      .catch(() => {
        // Keep official defaults if settings fail
      });
  }, [activeSection]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const effectiveType =
        activeSection === 'PRIMARY_INBOUND' && reportType === 'completed'
          ? 'all'
          : activeSection !== 'PRIMARY_INBOUND' && reportType === 'ag_referred'
          ? 'all'
          : reportType;
      const res = await api.getSectionReport(activeSection, {
        reportType: effectiveType,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search: search.trim() || undefined,
        status: statusFilter,
        urgency: urgencyFilter,
      });
      setRows(res.records);
    } catch (err: any) {
      setRows([]);
      setError(err?.message || 'تعذر استخراج التقرير من الخادم.');
    } finally {
      setLoading(false);
    }
  }, [activeSection, reportType, dateFrom, dateTo, search, statusFilter, urgencyFilter]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const formatRowStatus = (row: ReportRow) => {
    if (row.section === 'PRIMARY_INBOUND') {
      return getStatusInfo(row.status as any).label;
    }
    return SECTION_STATUS_LABELS[row.status] || row.status;
  };

  const getReportTitle = () => {
    const prefix = `${activeDef.label} — `;
    switch (reportType) {
      case 'daily':
        return `${prefix}${template.titleDaily}`;
      case 'urgent':
        return `${prefix}${template.titleUrgent}`;
      case 'ag_referred':
        return `${prefix}${template.titleAgReferred}`;
      case 'completed':
        return `${prefix}${template.titleCompleted || 'بيان المعاملات المكتملة بالقسم'}`;
      case 'all':
      default:
        return `${prefix}${template.titleAll}`;
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportExcel = () => {
    setExporting('excel');
    try {
      const headerHtml = `
        <html xmlns:o="urn:schemas-microsoft-com:office:office"
              xmlns:x="urn:schemas-microsoft-com:office:excel"
              xmlns="http://www.w3.org/TR/REC-html40" dir="rtl" lang="ar">
        <head><meta charset="utf-8" /></head>
        <body>
          <h3>${escapeHtml(template.authority)} - ${escapeHtml(activeDef.label)}</h3>
          <p>${escapeHtml(getReportTitle())}</p>
          <table border="1" style="border-collapse:collapse;font-family:Arial,sans-serif;direction:rtl;">
            <thead>
              <tr style="background:#58141E;color:#ffffff;font-weight:bold;">
                <th>م</th>
                <th>رقم القيد</th>
                <th>القسم</th>
                <th>الجهة الوارد منها</th>
                <th>رقم وتاريخ الكتاب / المرجع</th>
                <th>موضوع المعاملة</th>
                <th>التصنيف</th>
                <th>الأسبقية</th>
                <th>السرية</th>
                <th>الحالة</th>
                <th>تاريخ التسجيل</th>
                <th>الموظف المسجل</th>
                <th>ملاحظات / توجيه</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (row, index) => `
                <tr>
                  <td>${index + 1}</td>
                  <td>${escapeHtml(row.inboundNumber)}</td>
                  <td>${escapeHtml(activeDef.label)}</td>
                  <td>${escapeHtml(row.senderEntity)}</td>
                  <td>${escapeHtml(row.externalLetter)} (${escapeHtml(row.externalLetterDate)})</td>
                  <td>${escapeHtml(row.subject)}</td>
                  <td>${escapeHtml(row.category)}</td>
                  <td>${escapeHtml(getUrgencyInfo(row.urgency as any).label)}</td>
                  <td>${escapeHtml(row.isConfidential ? 'سري' : 'عادي')}</td>
                  <td>${escapeHtml(formatRowStatus(row))}</td>
                  <td>${escapeHtml(row.date)}</td>
                  <td>${escapeHtml(row.registeredByName)}</td>
                  <td>${escapeHtml(row.directiveNote || '-')}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </body>
        </html>`;
      const blob = new Blob(['\uFEFF' + headerHtml], {
        type: 'application/vnd.ms-excel;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `report_${activeSection.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.xls`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    setExporting('excel'); // reset below properly
    setExporting('pdf');
    try {
      const pdfDoc = await PDFDocument.create();
      const pageWidth = 1400;
      const pageHeight = 990;
      const rowsPerPage = 16;
      const chunks: ReportRow[][] = [];
      for (let i = 0; i < Math.max(1, rows.length); i += rowsPerPage) {
        chunks.push(rows.slice(i, i + rowsPerPage));
      }

      for (let pageIdx = 0; pageIdx < chunks.length; pageIdx++) {
        const chunk = chunks[pageIdx];
        const canvas = document.createElement('canvas');
        canvas.width = pageWidth;
        canvas.height = pageHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageWidth, pageHeight);

        // Header bar
        ctx.fillStyle = '#58141E';
        ctx.fillRect(40, 35, pageWidth - 80, 90);

        ctx.direction = 'rtl';
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px Tahoma, Arial, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${template.authority} — ${activeDef.label}`, pageWidth - 65, 76);

        ctx.fillStyle = '#F5E6C4';
        ctx.font = '18px Tahoma, Arial, sans-serif';
        ctx.fillText(getReportTitle(), pageWidth - 65, 108);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '16px monospace';
        ctx.fillText(
          `Date: ${new Date().toISOString().slice(0, 10)} | Page ${pageIdx + 1}/${chunks.length}`,
          65,
          88
        );

        // Summary meta
        ctx.textAlign = 'right';
        ctx.fillStyle = '#44403c';
        ctx.font = '16px Tahoma, Arial, sans-serif';
        ctx.fillText(
          `القسم: ${activeDef.label}  |  إجمالي المعاملات: ${rows.length}  |  المستخدم: ${currentUser.name}`,
          pageWidth - 45,
          155
        );

        // Table Header
        const startY = 180;
        const rowH = 42;
        ctx.fillStyle = '#F5F5F4';
        ctx.fillRect(40, startY, pageWidth - 80, rowH);
        ctx.strokeStyle = '#D6D3D1';
        ctx.strokeRect(40, startY, pageWidth - 80, rowH);

        const cols = [
          { x: pageWidth - 55, label: 'م' },
          { x: pageWidth - 115, label: 'رقم القيد' },
          { x: pageWidth - 295, label: 'الجهة' },
          { x: pageWidth - 540, label: 'الموضوع' },
          { x: pageWidth - 960, label: 'الأسبقية' },
          { x: pageWidth - 1090, label: 'السرية' },
          { x: pageWidth - 1200, label: 'الحالة' },
        ];

        ctx.fillStyle = '#1C1917';
        ctx.font = 'bold 16px Tahoma, Arial, sans-serif';
        cols.forEach((c) => ctx.fillText(c.label, c.x, startY + 27));

        if (chunk.length === 0) {
          ctx.fillStyle = '#78716C';
          ctx.textAlign = 'center';
          ctx.fillText('لا توجد بيانات مطابقة في هذا القسم.', pageWidth / 2, startY + 90);
        } else {
          chunk.forEach((row, rIdx) => {
            const y = startY + rowH * (rIdx + 1);
            ctx.fillStyle = rIdx % 2 === 0 ? '#FFFFFF' : '#FAFAF9';
            ctx.fillRect(40, y, pageWidth - 80, rowH);
            ctx.strokeStyle = '#E7E5E4';
            ctx.strokeRect(40, y, pageWidth - 80, rowH);

            ctx.textAlign = 'right';
            ctx.fillStyle = '#292524';
            ctx.font = '14px Tahoma, Arial, sans-serif';
            const globalIdx = pageIdx * rowsPerPage + rIdx + 1;
            ctx.fillText(String(globalIdx), cols[0].x, y + 26);
            ctx.fillStyle = '#58141E';
            ctx.font = 'bold 14px monospace';
            ctx.fillText(row.inboundNumber, cols[1].x, y + 26);

            ctx.fillStyle = '#292524';
            ctx.font = '14px Tahoma, Arial, sans-serif';
            ctx.fillText(row.senderEntity.slice(0, 26), cols[2].x, y + 26);
            ctx.fillText(row.subject.slice(0, 48), cols[3].x, y + 26);
            ctx.fillText(getUrgencyInfo(row.urgency as any).label, cols[4].x, y + 26);
            ctx.fillText(row.isConfidential ? 'سري' : 'عادي', cols[5].x, y + 26);
            ctx.fillText(formatRowStatus(row), cols[6].x, y + 26);
          });
        }

        // Footer
        ctx.textAlign = 'right';
        ctx.fillStyle = '#78716C';
        ctx.font = '13px Tahoma, Arial, sans-serif';
        ctx.fillText(template.footer, pageWidth - 45, pageHeight - 35);

        const pngDataUrl = canvas.toDataURL('image/png');
        const pngBytes = await fetch(pngDataUrl).then((r) => r.arrayBuffer());
        const pngImage = await pdfDoc.embedPng(pngBytes);
        const page = pdfDoc.addPage([842, 595]); // A4 Landscape
        page.drawImage(pngImage, { x: 0, y: 0, width: 842, height: 595 });
      }

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `report_${activeSection.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err: any) {
      setError(err?.message || 'تعذر تصدير ملف PDF.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className={`report-print-root ${printOrientation === 'landscape' ? 'print-landscape' : 'print-portrait'} space-y-6 animate-in fade-in duration-200`} dir="rtl">
      {/* Top Header Controls */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 no-print">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-semibold text-[#58141E]">
              {labels.reportsModule} – {activeDef.label}
            </span>
            <span className="text-xs text-stone-300">/</span>
            <span className="text-xs font-medium text-stone-500">تقارير معزولة حسب القسم</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
            تقارير وكشوفات قسم {activeDef.label}
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            تُستخرج كافة البيانات من سجلات وجداول قسم {activeDef.label} فقط مع إمكانية الطباعة والتصدير بصيغتي PDF وExcel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            onClick={handleExportPdf}
            disabled={loading || exporting !== null}
            type="button"
            className="px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-stone-800 text-xs font-bold flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-[#58141E]" />
            <span>{exporting === 'pdf' ? 'جارٍ التصدير...' : 'تصدير PDF'}</span>
          </button>

          <button
            onClick={handleExportExcel}
            disabled={loading || exporting !== null}
            type="button"
            className="px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>{exporting === 'excel' ? 'جارٍ التصدير...' : 'تصدير Excel'}</span>
          </button>

          <button
            onClick={handlePrint}
            type="button"
            className="px-4 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold shadow-sm shadow-[#58141E]/20 flex items-center gap-2"
          >
            <Printer className="w-4 h-4 text-[#C5A059]" />
            <span>طباعة {labels.officialDocument}</span>
          </button>
          <div className="flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1 text-[11px] font-bold">
            <button type="button" onClick={() => setPrintOrientation('portrait')} className={`px-2 py-1 rounded-lg ${printOrientation === 'portrait' ? 'bg-[#58141E] text-white' : 'text-stone-600'}`}>A4 طولي</button>
            <button type="button" onClick={() => setPrintOrientation('landscape')} className={`px-2 py-1 rounded-lg ${printOrientation === 'landscape' ? 'bg-[#58141E] text-white' : 'text-stone-600'}`}>A4 عرضي</button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200/80 shadow-xs space-y-3 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-stone-700 mb-1">القسم</label>
            {canSwitchSections ? (
              <select
                value={activeSection}
                onChange={(e) => setSelectedSection(e.target.value as SectionCode)}
                className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 font-bold text-[#58141E]"
              >
                <option value="PRIMARY_INBOUND">{SECTION_DEFINITIONS.PRIMARY_INBOUND.label}</option>
                <option value="FINANCE">{SECTION_DEFINITIONS.FINANCE.label}</option>
                <option value="PROSECUTION_ADMINISTRATION">
                  {SECTION_DEFINITIONS.PROSECUTION_ADMINISTRATION.label}
                </option>
              </select>
            ) : (
              <div className="w-full px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold flex items-center gap-1.5">
                <LockKeyhole className="w-3.5 h-3.5" />
                <span>{activeDef.label}</span>
              </div>
            )}
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">نوع التقرير</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
            >
              <option value="all">كافة معاملات القسم</option>
              <option value="urgent">المعاملات العاجلة والفورية</option>
              {activeSection === 'PRIMARY_INBOUND' ? (
                <option value="ag_referred">المحالة لمكتب النائب العام</option>
              ) : (
                <option value="completed">المعاملات المكتملة بالقسم</option>
              )}
              <option value="daily">حسب الفترة الزمنية المحددة</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">من تاريخ</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">الأسبقية</label>
            <select
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200"
            >
              <option value="all">الكل</option>
              <option value="top_urgent">عاجل جداً</option>
              <option value="immediate">فوري</option>
              <option value="urgent">عاجل</option>
              <option value="routine">عادي</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">بحث في التقرير</label>
            <div className="relative">
              <Search className="absolute right-2.5 top-2.5 w-3.5 h-3.5 text-stone-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="رقم / جهة / موضوع"
                className="w-full pr-8 pl-2 py-2 rounded-xl bg-stone-50 border border-stone-200"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="flex items-center gap-2">
            <label className="font-semibold text-stone-600">تصفية بالحالة:</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-stone-50 border border-stone-200"
            >
              <option value="all">جميع الحالات</option>
              {activeSection === 'PRIMARY_INBOUND' ? (
                <>
                  <option value="new">جديد</option>
                  <option value="referred_to_ag">محال لمكتب النائب العام</option>
                  <option value="under_review">قيد المراجعة</option>
                  <option value="approved">معتمد</option>
                  <option value="dispatched">تم التوجيه والترحيل</option>
                </>
              ) : (
                <>
                  <option value="new">جديد</option>
                  <option value="in_progress">قيد الإجراء</option>
                  <option value="completed">مكتمل</option>
                  <option value="archived">مؤرشف</option>
                </>
              )}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
              إجمالي سجلات الكشف: <strong className="font-mono text-[#58141E]">{rows.length}</strong>
            </span>
            <button
              type="button"
              onClick={() => void fetchReport()}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-stone-700 font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs no-print">
          {error}
        </div>
      )}

      {/* Official Printable Report Document */}
      <div className="bg-white rounded-2xl border border-stone-300 shadow-md p-6 sm:p-10 space-y-6 text-stone-900 print:shadow-none print:border-none print:p-0">
        <div className="border-b-2 border-[#58141E] pb-6 flex items-center justify-between">
          <div className="text-right space-y-1">
            <h3 className="font-bold text-xs sm:text-sm text-stone-800">{template.country}</h3>
            <h2 className="font-bold text-sm sm:text-base text-[#58141E]">{template.authority}</h2>
            <h4 className="font-semibold text-xs text-[#C5A059]">{activeDef.label}</h4>
            <div className="text-[10px] text-stone-500">{template.office}</div>
          </div>

          <div className="flex flex-col items-center">
            <JudicialEmblem variant="full" size="lg" subtitle={activeDef.shortLabel} />
            <span className="text-[10px] text-stone-400 mt-1 font-mono">
              {template.referenceLabel}: REP-{activeSection.slice(0, 4)}-{new Date().getFullYear()}
            </span>
          </div>

          <div className="text-left space-y-1 text-xs text-stone-600 font-mono">
            <div>تاريخ الاستخراج: {new Date().toISOString().slice(0, 10)}</div>
            <div>القسم: {activeDef.label}</div>
            <div>عدد المعاملات: {rows.length}</div>
            <div>درجة السرية: {template.confidentiality}</div>
          </div>
        </div>

        <div className="text-center py-2 bg-stone-100/70 rounded-xl border border-stone-200">
          <h1 className="text-sm sm:text-base font-bold text-stone-900">{getReportTitle()}</h1>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs border border-stone-200" aria-label="بيانات التقرير">
            <thead>
              <tr className="bg-stone-100 text-stone-800 border-b border-stone-300">
                <th className="py-2.5 px-3 border-l border-stone-200 font-bold text-center w-12">{template.serial}</th>
                <th className="py-2.5 px-3 border-l border-stone-200 font-bold">{template.inboundNumber}</th>
                <th className="py-2.5 px-3 border-l border-stone-200 font-bold">{template.senderEntity}</th>
                <th className="py-2.5 px-3 border-l border-stone-200 font-bold">المرجع / التاريخ</th>
                <th className="py-2.5 px-3 border-l border-stone-200 font-bold">{template.subject}</th>
                <th className="py-2.5 px-3 border-l border-stone-200 font-bold text-center">{template.urgency}</th>
                <th className="py-2.5 px-3 border-l border-stone-200 font-bold text-center">{template.confidentialityColumn}</th>
                <th className="py-2.5 px-3 font-bold text-center">{template.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-stone-400">
                    جارٍ تحميل بيانات تقرير القسم...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-stone-400">
                    لا توجد بيانات مسجلة في هذا الكشف لقسم {activeDef.label}.
                  </td>
                </tr>
              ) : (
                rows.map((item, idx) => {
                  const urgency = getUrgencyInfo(item.urgency as any);
                  const conf = getConfidentialityInfo(item.confidentiality as any);
                  return (
                    <tr key={item.id} className="hover:bg-stone-50/50">
                      <td className="py-2.5 px-3 border-l border-stone-200 text-center font-mono text-stone-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 border-l border-stone-200 font-mono font-bold text-[#58141E] whitespace-nowrap">
                        {item.inboundNumber}
                      </td>
                      <td className="py-2.5 px-3 border-l border-stone-200 font-medium">
                        {item.senderEntity}
                      </td>
                      <td className="py-2.5 px-3 border-l border-stone-200 font-mono text-[11px] whitespace-nowrap">
                        {item.externalLetter || '-'}
                        <span className="block text-stone-400 text-[10px]">{item.date}</span>
                      </td>
                      <td className="py-2.5 px-3 border-l border-stone-200 max-w-xs leading-relaxed">
                        <span className="font-semibold block">{item.subject}</span>
                        {item.directiveNote && (
                          <span className="text-[10px] text-amber-900 bg-amber-50 px-1.5 py-0.5 rounded mt-1 inline-block border border-amber-200">
                            ملاحظة/توجيه: {item.directiveNote}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 border-l border-stone-200 text-center whitespace-nowrap">
                        <span className="text-[11px] font-semibold">{urgency.label}</span>
                      </td>
                      <td className="py-2.5 px-3 border-l border-stone-200 text-center whitespace-nowrap">
                        <span className="text-[11px]">{conf.label}</span>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span className="text-[11px] font-semibold">{formatRowStatus(item)}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="pt-8 border-t border-stone-200 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="space-y-4">
            <span className="font-bold text-stone-700 block">{template.clerkSignatureTitle}</span>
            <div className="h-10 border-b border-dashed border-stone-300 w-36 mx-auto" />
            <span className="text-[11px] text-stone-500 font-semibold block">{template.clerkSignatureName}</span>
          </div>

          <div className="space-y-4">
            <span className="font-bold text-stone-700 block">{template.managerSignatureTitle}</span>
            <div className="h-10 border-b border-dashed border-stone-300 w-36 mx-auto" />
            <span className="text-[11px] text-stone-500 font-semibold block">{activeDef.label}</span>
          </div>

          <div className="space-y-4">
            <span className="font-bold text-[#58141E] block">{template.agSignatureTitle}</span>
            <div className="h-10 border-b border-dashed border-stone-300 w-36 mx-auto flex items-center justify-center">
              <span className="text-[10px] text-[#C5A059] font-serif">{template.officialStamp}</span>
            </div>
            <span className="text-[11px] text-stone-500 font-semibold block">{template.agSignatureName}</span>
          </div>
        </div>

        <div className="pt-4 border-t border-stone-100 flex items-center justify-between text-[10px] text-stone-400">
          <span>{template.footer}</span>
          <span className="font-mono">القسم: {activeDef.shortLabel}</span>
        </div>
      </div>
    </div>
  );
};
