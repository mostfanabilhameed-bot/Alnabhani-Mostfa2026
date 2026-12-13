import React, { useState, useEffect } from 'react';
import {
  Settings,
  Building,
  Tag,
  Hash,
  ShieldCheck,
  Plus,
  Pencil,
  Trash2,
  Check,
  Server,
  Layers,
  Database,
  Lock,
  Sparkles,
  Info,
  Download,
  RefreshCw,
  AlertCircle,
  HardDrive,
  FileCheck,
} from 'lucide-react';
import { SENDING_ENTITIES, JUDICIAL_CATEGORIES } from '../data/mockData';
import { INBOUND_TYPES } from '../utils/inboundLogic';
import { JudicialEmblem } from './JudicialEmblem';
import { api } from '../api/client';
import { DEFAULT_REFERRAL_DESTINATIONS } from '../constants/referralDestinations';
import { SectionCode } from '../types';
import { SECTION_DEFINITIONS } from '../utils/permissionGuard';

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
  clerkSignatureTitle: 'مأمور قيد الوارد',
  clerkSignatureName: 'الأستاذ / ماجد بن فهد الروقي',
  managerSignatureTitle: 'مدير عام الاتصالات الإدارية',
  managerSignatureName: 'د. أحمد بن خالد السديري',
  agSignatureTitle: 'معالي المستشار / النائب العام',
  agSignatureName: 'النائب العام للجمهورية',
  officialStamp: '[ ختم الاعتماد الرسمي ]',
  footer: 'سجل إلكتروني رسمي مستخرج من نظام الوارد الأولي للنيابة العامة.',
  titleDaily: 'كشف قيد الوارد اليومي المعتمد – ليوم {date}',
  titleUrgent: 'بيان المعاملات والمراسلات ذات الأسبقية العاجلة والفورية',
  titleAgReferred: 'كشف المعاملات المحالة للعرض والتوجيه بمكتب معالي النائب العام',
  titleAll: 'التقرير الإحصائي الشامل لحركة الوارد العام',
};

const DEFAULT_SYSTEM_LABELS: Record<string, string> = {
  systemName: 'نظام الوارد الإلكتروني',
  inboundModule: 'إدارة وقيد الوارد',
  reportsModule: 'مركز التقارير',
  settingsModule: 'إعدادات النظام والهوية',
  loginTitle: 'تسجيل الدخول إلى النظام',
  newInbound: 'تسجيل وارد جديد',
  saveChanges: 'حفظ التعديلات',
  viewTransaction: 'استعراض المعاملة',
  officialDocument: 'المستند الرسمي',
};

const REPORT_FIELD_LABELS: Record<string, string> = {
  country: 'اسم الجمهورية / السلطة', authority: 'اسم الجهة', office: 'اسم المكتب',
  department: 'الإدارة في الرأسية', emblemSubtitle: 'العنوان أسفل الشعار', referenceLabel: 'عنوان الرقم المرجعي',
  confidentiality: 'درجة السرية الافتراضية', serial: 'حقل التسلسل', inboundNumber: 'حقل رقم القيد',
  senderEntity: 'حقل جهة الورود', externalLetter: 'حقل رقم وتاريخ الكتاب', subject: 'حقل موضوع المعاملة',
  urgency: 'حقل الأسبقية', confidentialityColumn: 'حقل السرية', status: 'حقل التوجيه والحالة',
  clerkSignatureTitle: 'مسمى توقيع مأمور القيد', clerkSignatureName: 'اسم توقيع مأمور القيد',
  managerSignatureTitle: 'مسمى توقيع المدير', managerSignatureName: 'اسم توقيع المدير',
  agSignatureTitle: 'مسمى توقيع النائب العام', agSignatureName: 'اسم توقيع النائب العام',
  officialStamp: 'نص الختم الرسمي', footer: 'تذييل التقرير', titleDaily: 'عنوان التقرير اليومي',
  titleUrgent: 'عنوان التقرير العاجل', titleAgReferred: 'عنوان تقرير معاملات النائب العام', titleAll: 'عنوان التقرير الشامل',
};

const SYSTEM_LABEL_FIELD_NAMES: Record<string, string> = {
  systemName: 'اسم النظام', inboundModule: 'مسمى وحدة الوارد', reportsModule: 'مسمى مركز التقارير',
  settingsModule: 'مسمى إعدادات النظام', loginTitle: 'عنوان شاشة الدخول', newInbound: 'زر تسجيل وارد جديد',
  saveChanges: 'زر حفظ التعديلات', viewTransaction: 'زر استعراض المعاملة', officialDocument: 'مسمى المستند الرسمي',
};

const CONFIGURABLE_SECTIONS: SectionCode[] = ['PRIMARY_INBOUND', 'FINANCE', 'PROSECUTION_ADMINISTRATION'];

type SectionSettings = {
  reportTemplate: Record<string, string>;
  systemLabels: Record<string, string>;
};

const buildDefaultSectionSettings = (): Record<SectionCode, SectionSettings> => ({
  PRIMARY_INBOUND: { reportTemplate: { ...DEFAULT_REPORT_TEMPLATE }, systemLabels: { ...DEFAULT_SYSTEM_LABELS } },
  FINANCE: { reportTemplate: { ...DEFAULT_REPORT_TEMPLATE }, systemLabels: { ...DEFAULT_SYSTEM_LABELS } },
  PROSECUTION_ADMINISTRATION: { reportTemplate: { ...DEFAULT_REPORT_TEMPLATE }, systemLabels: { ...DEFAULT_SYSTEM_LABELS } },
});

export const SettingsView: React.FC = () => {
  const [entities, setEntities] = useState<string[]>(SENDING_ENTITIES);
  const [newEntity, setNewEntity] = useState('');
  const [editingEntity, setEditingEntity] = useState<string | null>(null);
  const [editingEntityValue, setEditingEntityValue] = useState('');

  const [referralDestinations, setReferralDestinations] = useState<string[]>([...DEFAULT_REFERRAL_DESTINATIONS]);
  const [newReferralDestination, setNewReferralDestination] = useState('');
  const [editingReferral, setEditingReferral] = useState<string | null>(null);
  const [editingReferralValue, setEditingReferralValue] = useState('');

  const [categories, setCategories] = useState<string[]>(JUDICIAL_CATEGORIES);
  const [newCategory, setNewCategory] = useState('');
  const [inboundTypes, setInboundTypes] = useState<string[]>([...INBOUND_TYPES]);
  const [newInboundType, setNewInboundType] = useState('');
  const [editingInboundType, setEditingInboundType] = useState<string | null>(null);
  const [editingInboundTypeValue, setEditingInboundTypeValue] = useState('');

  const [prefix, setPrefix] = useState('و');
  const [year, setYear] = useState('2026');
  const [digits, setDigits] = useState('5');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [settingsSnapshot, setSettingsSnapshot] = useState<any>({});
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [reportTemplate, setReportTemplate] = useState<Record<string, string>>(DEFAULT_REPORT_TEMPLATE);
  const [systemLabels, setSystemLabels] = useState<Record<string, string>>(DEFAULT_SYSTEM_LABELS);
  const [selectedSection, setSelectedSection] = useState<SectionCode>('PRIMARY_INBOUND');
  const [sectionSettings, setSectionSettings] = useState<Record<SectionCode, SectionSettings>>(buildDefaultSectionSettings);

  // Backup management state
  const [backups, setBackups] = useState<any[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [verifyingFile, setVerifyingFile] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<{ filename: string; data: any } | null>(null);
  const [backupNotice, setBackupNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    loadSettings();
    loadBackups();
  }, []);

  const loadSettings = async () => {
    try {
      const res = await api.getSettings();
      const settings = res.settings || {};
      setSettingsSnapshot(settings);
      if (Array.isArray(settings.sendingEntities)) setEntities(settings.sendingEntities);
      if (Array.isArray(settings.judicialCategories)) setCategories(settings.judicialCategories);
      if (Array.isArray(settings.inboundTypes) && settings.inboundTypes.length > 0) setInboundTypes(settings.inboundTypes);
      if (Array.isArray(settings.referralDestinations)) setReferralDestinations(settings.referralDestinations);
      if (settings.prefix) setPrefix(String(settings.prefix));
      if (settings.year) setYear(String(settings.year));
      if (settings.digits) setDigits(String(settings.digits));
      const savedSections = settings.sectionSettings || {};
      const mergedSections = buildDefaultSectionSettings();
      for (const section of CONFIGURABLE_SECTIONS) {
        mergedSections[section] = {
          reportTemplate: {
            ...DEFAULT_REPORT_TEMPLATE,
            ...(section === 'PRIMARY_INBOUND' ? settings.reportTemplate : {}),
            ...(savedSections[section]?.reportTemplate || {}),
          },
          systemLabels: {
            ...DEFAULT_SYSTEM_LABELS,
            ...(section === 'PRIMARY_INBOUND' ? settings.systemLabels : {}),
            ...(savedSections[section]?.systemLabels || {}),
          },
        };
      }
      setSectionSettings(mergedSections);
      setReportTemplate(mergedSections.PRIMARY_INBOUND.reportTemplate);
      setSystemLabels(mergedSections.PRIMARY_INBOUND.systemLabels);
    } catch (err) {
      console.error('Failed to load system settings:', err);
    }
  };

  const loadBackups = async () => {
    try {
      setLoadingBackups(true);
      const res = await api.listBackups();
      if (res && res.backups) {
        setBackups(res.backups);
      }
    } catch (err: any) {
      console.error('Failed to load backups:', err);
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleCreateBackup = async () => {
    try {
      setIsCreatingBackup(true);
      setBackupNotice(null);
      const res = await api.createBackup();
      await loadBackups();
      setBackupNotice({ text: `تم إنشاء النسخة الاحتياطية بنجاح: ${res.backup.filename}` });
    } catch (err: any) {
      setBackupNotice({ text: err.message || 'فشل إنشاء النسخة الاحتياطية', isError: true });
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleVerifyRestore = async (filename: string) => {
    try {
      setVerifyingFile(filename);
      setVerifyResult(null);
      setBackupNotice(null);
      const result = await api.verifyRestore(filename);
      setVerifyResult({ filename, data: result });
      setBackupNotice({ text: 'تم فحص واختبار استعادة النسخة بنجاح تام في بيئة عزل منفصلة.' });
    } catch (err: any) {
      setBackupNotice({ text: err.message || 'فشل اختبار الاستعادة', isError: true });
    } finally {
      setVerifyingFile(null);
    }
  };

  const handleDownloadBackup = async (filename: string) => {
    try {
      setBackupNotice(null);
      const { blob, sha256 } = await api.downloadBackup(filename);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setBackupNotice({
        text: `تم تنزيل النسخة الاحتياطية (${filename}) بنجاح والتحقق من البصمة SHA-256: ${sha256?.substring(0, 16)}...`,
      });
    } catch (err: any) {
      setBackupNotice({ text: err.message || 'فشل تنزيل ملف النسخة الاحتياطية', isError: true });
    }
  };

  const persistSettings = async (patch: Record<string, unknown> = {}) => {
    setIsSavingSettings(true);
    setSaveError(null);
    try {
      const nextSettings = {
        ...settingsSnapshot,
        prefix,
        year,
        digits: parseInt(digits, 10) || 5,
        sendingEntities: entities,
        judicialCategories: categories,
        inboundTypes,
        referralDestinations,
        // Keep legacy fields aligned with وارد الأوليات so existing reports remain isolated.
        reportTemplate: sectionSettings.PRIMARY_INBOUND.reportTemplate,
        systemLabels: sectionSettings.PRIMARY_INBOUND.systemLabels,
        sectionSettings,
        ...patch,
      };
      const res = await api.updateSettings(nextSettings);
      setSettingsSnapshot(res.settings);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
      return true;
    } catch (err: any) {
      setSaveError(err.message || 'تعذر حفظ إعدادات النظام في قاعدة البيانات.');
      return false;
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleAddEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newEntity.trim() && !entities.includes(newEntity.trim())) {
      const nextEntities = [...entities, newEntity.trim()];
      if (await persistSettings({ sendingEntities: nextEntities })) {
        setEntities(nextEntities);
        setNewEntity('');
      }
    }
  };

  const handleRemoveEntity = async (item: string) => {
    const nextEntities = entities.filter((e) => e !== item);
    if (await persistSettings({ sendingEntities: nextEntities })) setEntities(nextEntities);
  };

  const handleAddReferralDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = newReferralDestination.trim();
    if (value && !referralDestinations.includes(value)) {
      const nextDestinations = [...referralDestinations, value];
      if (await persistSettings({ referralDestinations: nextDestinations })) {
        setReferralDestinations(nextDestinations);
        setNewReferralDestination('');
      }
    }
  };

  const handleRemoveReferralDestination = async (item: string) => {
    const nextDestinations = referralDestinations.filter((destination) => destination !== item);
    if (await persistSettings({ referralDestinations: nextDestinations })) setReferralDestinations(nextDestinations);
  };

  const beginEditReferral = (item: string) => {
    setEditingReferral(item);
    setEditingReferralValue(item);
  };

  const handleUpdateReferral = async () => {
    const value = editingReferralValue.trim();
    if (!editingReferral || !value || (value !== editingReferral && referralDestinations.includes(value))) return;
    const nextDestinations = referralDestinations.map((item) => (item === editingReferral ? value : item));
    if (await persistSettings({ referralDestinations: nextDestinations })) {
      setReferralDestinations(nextDestinations);
      setEditingReferral(null);
      setEditingReferralValue('');
    }
  };

  const beginEditEntity = (item: string) => {
    setEditingEntity(item);
    setEditingEntityValue(item);
  };

  const handleUpdateEntity = async () => {
    const value = editingEntityValue.trim();
    if (!editingEntity || !value || (value !== editingEntity && entities.includes(value))) return;
    const nextEntities = entities.map((item) => (item === editingEntity ? value : item));
    if (await persistSettings({ sendingEntities: nextEntities })) {
      setEntities(nextEntities);
      setEditingEntity(null);
      setEditingEntityValue('');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCategory.trim() && !categories.includes(newCategory.trim())) {
      const nextCategories = [...categories, newCategory.trim()];
      if (await persistSettings({ judicialCategories: nextCategories })) {
        setCategories(nextCategories);
        setNewCategory('');
      }
    }
  };

  const handleRemoveCategory = async (item: string) => {
    const nextCategories = categories.filter((c) => c !== item);
    if (await persistSettings({ judicialCategories: nextCategories })) setCategories(nextCategories);
  };

  const handleAddInboundType = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = newInboundType.trim();
    if (value && !inboundTypes.includes(value)) {
      const nextTypes = [...inboundTypes, value];
      if (await persistSettings({ inboundTypes: nextTypes })) {
        setInboundTypes(nextTypes);
        setNewInboundType('');
      }
    }
  };

  const handleRemoveInboundType = async (item: string) => {
    if (inboundTypes.length <= 1) return;
    const nextTypes = inboundTypes.filter((type) => type !== item);
    if (await persistSettings({ inboundTypes: nextTypes })) setInboundTypes(nextTypes);
  };

  const beginEditInboundType = (item: string) => {
    setEditingInboundType(item);
    setEditingInboundTypeValue(item);
  };

  const handleUpdateInboundType = async () => {
    const value = editingInboundTypeValue.trim();
    if (!editingInboundType || !value || (value !== editingInboundType && inboundTypes.includes(value))) return;
    const nextTypes = inboundTypes.map((item) => (item === editingInboundType ? value : item));
    if (await persistSettings({ inboundTypes: nextTypes })) {
      setInboundTypes(nextTypes);
      setEditingInboundType(null);
      setEditingInboundTypeValue('');
    }
  };

  const handleSaveSettings = async () => {
    await persistSettings();
  };

  const updateReportTemplate = (key: string, value: string) => {
    setReportTemplate((current) => {
      const next = { ...current, [key]: value };
      setSectionSettings((sections) => ({
        ...sections,
        [selectedSection]: { ...sections[selectedSection], reportTemplate: next },
      }));
      return next;
    });
  };

  const updateSystemLabel = (key: string, value: string) => {
    setSystemLabels((current) => {
      const next = { ...current, [key]: value };
      setSectionSettings((sections) => ({
        ...sections,
        [selectedSection]: { ...sections[selectedSection], systemLabels: next },
      }));
      return next;
    });
  };

  const handleSectionChange = (section: SectionCode) => {
    setSelectedSection(section);
    setReportTemplate(sectionSettings[section].reportTemplate);
    setSystemLabels(sectionSettings[section].systemLabels);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-semibold text-[#58141E]">إدارة النظام والتهيئة</span>
            <span className="text-xs text-stone-300">/</span>
            <span className="text-xs font-medium text-stone-500">الإعدادات العامة وقواعد الترقيم</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
            إعدادات النظام والهوية الإدارية
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            ضبط محددات الترقيم التلقائي للمعاملات، قوائم الجهات الواردة، والتصنيفات القضائية المعتمدة.
          </p>
        </div>

        <button
          onClick={handleSaveSettings}
          type="button"
          disabled={isSavingSettings}
          className="px-5 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold shadow-sm shadow-[#58141E]/20 flex items-center gap-2"
        >
          {isSavingSettings ? (
            <>
              <RefreshCw className="w-4 h-4 text-[#C5A059] animate-spin" />
              <span>جارٍ الحفظ في قاعدة البيانات...</span>
            </>
          ) : savedSuccess ? (
            <>
              <Check className="w-4 h-4 text-emerald-400" />
              <span>تم حفظ الإعدادات</span>
            </>
          ) : (
            <>
              <Settings className="w-4 h-4 text-[#C5A059]" />
              <span>حفظ التعديلات</span>
            </>
          )}
        </button>
      </div>

      {saveError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Foundational Roadmap & Architecture Banner */}
      <div className="bg-gradient-to-br from-[#4A0E17] via-[#58141E] to-[#380B12] text-white rounded-2xl p-6 shadow-md border border-[#8B2635] space-y-4">
        <div className="flex items-center gap-2 text-amber-300">
          <Layers className="w-5 h-5 text-[#C5A059]" />
          <h3 className="font-bold text-sm sm:text-base">
            خريطة المعمارية التأسيسية – الجاهزية للتوسع والربط الفعلي
          </h3>
        </div>

        <p className="text-xs text-amber-100/85 leading-relaxed max-w-4xl">
          تم تشييد هذا الهيكل وفق متطلبات المرحلة التأسيسية ليكون قابلاً للتوسع المباشر دون الحاجة لإعادة كتابة الواجهات:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
          <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-200 font-bold">
              <Server className="w-4 h-4 text-[#C5A059]" />
              <span>الربط الفعلي بالخادم</span>
            </div>
            <p className="text-[11px] text-stone-300 leading-relaxed">
              تجهيز نقاط اتصال REST API / GraphQL آمنة مع خادم النيابة العامة لحفظ المعاملات بدقة دون الاعتماد على بيانات مؤقتة.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-200 font-bold">
              <Database className="w-4 h-4 text-[#C5A059]" />
              <span>قاعدة البيانات المشفرة</span>
            </div>
            <p className="text-[11px] text-stone-300 leading-relaxed">
              بنية الجداول مهيأة لاستيعاب التشفير على مستوى السجلات (Field-level encryption) للقيود السرية ومحظورة التداول.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-200 font-bold">
              <Lock className="w-4 h-4 text-[#C5A059]" />
              <span>التوثيق والتحقق الثنائي</span>
            </div>
            <p className="text-[11px] text-stone-300 leading-relaxed">
              تكامل مستقبلي مع النفاذ الوطني الموحد والهوية الرقمية للأعضاء القضائيين والموظفين الإداريين.
            </p>
          </div>
        </div>
      </div>

      {/* Numbering Format Config */}
      <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
          <Hash className="w-4 h-4 text-[#C5A059]" />
          <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
            صيغة وقواعد الترقيم الآلي للمعاملات
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-stone-700 mb-1">بادئة الترقيم</label>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">سنة القيد</label>
            <input
              type="text"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">عدد خانات التسلسل</label>
            <input
              type="text"
              value={digits}
              onChange={(e) => setDigits(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">معاينة الرقم المولد</label>
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[#58141E] font-bold font-mono text-center">
              {prefix}-{year}-{'0'.repeat(parseInt(digits) - 1 || 4)}1
            </div>
          </div>
        </div>
      </div>

      {/* Two Column Section: Sending Entities & Judicial Classifications */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Sending Entities Management */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-stone-100">
            <div className="flex items-center gap-2">
              <Building className="w-4 h-4 text-[#58141E]" />
              <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
                الجهات المعتمدة للورود ({entities.length})
              </h3>
            </div>
          </div>

          <form onSubmit={handleAddEntity} className="flex gap-2">
            <input
              type="text"
              value={newEntity}
              onChange={(e) => setNewEntity(e.target.value)}
              placeholder="إضافة جهة جديدة..."
              className="flex-1 px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-[#58141E] text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة</span>
            </button>
          </form>

          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {entities.map((item) => (
              <div
                key={item}
                className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs"
              >
                {editingEntity === item ? (
                  <div className="flex items-center gap-2 w-full">
                    <input
                      autoFocus
                      value={editingEntityValue}
                      onChange={(e) => setEditingEntityValue(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void handleUpdateEntity(); }}
                      className="flex-1 px-2 py-1 rounded-lg bg-white border border-[#C5A059] text-xs"
                    />
                    <button type="button" onClick={() => void handleUpdateEntity()} className="text-emerald-700 font-bold text-[11px]">حفظ</button>
                    <button type="button" onClick={() => setEditingEntity(null)} className="text-stone-500 text-[11px]">إلغاء</button>
                  </div>
                ) : (
                  <>
                    <span className="font-medium text-stone-800">{item}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => beginEditEntity(item)}
                        className="text-stone-400 hover:text-[#58141E] transition-colors"
                        aria-label={`تعديل ${item}`}
                        title="تعديل الجهة وحفظها في قاعدة البيانات"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveEntity(item)}
                        className="text-stone-400 hover:text-red-600 transition-colors"
                        aria-label={`حذف ${item}`}
                        title="حذف الجهة من قاعدة البيانات"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Inbound Types Management */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-stone-100">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#58141E]" />
              <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
                أنواع الوارد المعتمدة ({inboundTypes.length})
              </h3>
            </div>
            <span className="text-[10px] text-stone-500">تُحفظ مباشرة في قاعدة البيانات</span>
          </div>

          <form onSubmit={handleAddInboundType} className="flex gap-2">
            <input
              type="text"
              value={newInboundType}
              onChange={(e) => setNewInboundType(e.target.value)}
              placeholder="إضافة نوع وارد جديد..."
              className="flex-1 px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-[#58141E] text-white text-xs font-bold flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة</span>
            </button>
          </form>

          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {inboundTypes.map((item) => (
              <div key={item} className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
                {editingInboundType === item ? (
                  <div className="flex items-center gap-2 w-full">
                    <input
                      autoFocus
                      value={editingInboundTypeValue}
                      onChange={(e) => setEditingInboundTypeValue(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void handleUpdateInboundType(); }}
                      className="flex-1 px-2 py-1 rounded-lg bg-white border border-[#C5A059] text-xs"
                    />
                    <button type="button" onClick={() => void handleUpdateInboundType()} className="text-emerald-700 font-bold text-[11px]">حفظ</button>
                    <button type="button" onClick={() => setEditingInboundType(null)} className="text-stone-500 text-[11px]">إلغاء</button>
                  </div>
                ) : (
                  <>
                    <span className="font-medium text-stone-800">{item}</span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => beginEditInboundType(item)} className="text-stone-400 hover:text-[#58141E]" aria-label={`تعديل نوع الوارد ${item}`} title="تعديل نوع الوارد">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => void handleRemoveInboundType(item)} className="text-stone-400 hover:text-red-600" aria-label={`حذف نوع الوارد ${item}`} title="حذف نوع الوارد">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Judicial Categories Management */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-stone-100">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#58141E]" />
              <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
                التصنيفات القضائية للمعاملات ({categories.length})
              </h3>
            </div>
          </div>

          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="إضافة تصنيف جديد..."
              className="flex-1 px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-[#58141E] text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة</span>
            </button>
          </form>

          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {categories.map((item) => (
              <div
                key={item}
                className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs"
              >
                <span className="font-medium text-stone-800">{item}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveCategory(item)}
                  className="text-stone-400 hover:text-red-600 transition-colors"
                  aria-label={`حذف ${item}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Attorney General Referral Destinations Management */}
      <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <Building className="w-4 h-4 text-[#58141E]" />
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
              جهات الإحالة عند توقيع النائب العام ({referralDestinations.length})
            </h3>
          </div>
        </div>

        <form onSubmit={handleAddReferralDestination} className="flex gap-2">
          <input
            type="text"
            value={newReferralDestination}
            onChange={(e) => setNewReferralDestination(e.target.value)}
            placeholder="إضافة جهة إحالة جديدة..."
            className="flex-1 px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
          />
          <button type="submit" className="px-3 py-2 rounded-xl bg-[#58141E] text-white text-xs font-bold flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة</span>
          </button>
        </form>

        <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {referralDestinations.map((item) => (
            <div key={item} className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
              {editingReferral === item ? (
                <div className="flex items-center gap-2 w-full">
                  <input
                    autoFocus
                    value={editingReferralValue}
                    onChange={(e) => setEditingReferralValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') void handleUpdateReferral(); }}
                    className="flex-1 px-2 py-1 rounded-lg bg-white border border-[#C5A059] text-xs"
                  />
                  <button type="button" onClick={() => void handleUpdateReferral()} className="text-emerald-700 font-bold text-[11px]">حفظ</button>
                  <button type="button" onClick={() => setEditingReferral(null)} className="text-stone-500 text-[11px]">إلغاء</button>
                </div>
              ) : (
                <>
                  <span className="font-medium text-stone-800">{item}</span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => beginEditReferral(item)} className="text-stone-400 hover:text-[#58141E] transition-colors" aria-label={`تعديل ${item}`} title="تعديل جهة الإحالة">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => void handleRemoveReferralDestination(item)} className="text-stone-400 hover:text-red-600 transition-colors" aria-label={`حذف ${item}`} title="حذف جهة الإحالة">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Report Template Management */}
      <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
          <FileCheck className="w-4 h-4 text-[#58141E]" />
          <div>
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">تخصيص عناوين وحقول وتوقيعات التقارير</h3>
            <p className="text-[11px] text-stone-500 mt-1">تُحفظ هذه القيم مستقلة لكل قسم وتظهر عند الطباعة والتصدير.</p>
          </div>
        </div>
        <label className="block max-w-md text-xs">
          <span className="block font-semibold text-stone-700 mb-1">القسم الذي يتم تخصيصه</span>
          <select
            value={selectedSection}
            onChange={(e) => handleSectionChange(e.target.value as SectionCode)}
            className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 font-semibold"
          >
            {CONFIGURABLE_SECTIONS.map((section) => (
              <option key={section} value={section}>{SECTION_DEFINITIONS[section].label}</option>
            ))}
          </select>
        </label>
        <div className="rounded-xl bg-[#58141E]/5 border border-[#58141E]/10 px-3 py-2 text-[11px] text-[#58141E]">
          يتم الآن تعديل إعدادات: <strong>{SECTION_DEFINITIONS[selectedSection].label}</strong>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {Object.entries(reportTemplate).map(([key, value]) => (
            <label key={key} className="block">
              <span className="block font-semibold text-stone-700 mb-1">{REPORT_FIELD_LABELS[key] || key}</span>
              <input
                type="text"
                value={value}
                onChange={(e) => updateReportTemplate(key, e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20"
              />
            </label>
          ))}
        </div>
      </div>

      {/* System Labels Management */}
      <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
          <Tag className="w-4 h-4 text-[#58141E]" />
          <div>
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">تخصيص مسميات النظام</h3>
            <p className="text-[11px] text-stone-500 mt-1">تعديل المسميات التشغيلية للقسم المختار دون تغيير البيانات.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {Object.entries(systemLabels).map(([key, value]) => (
            <label key={key} className="block">
              <span className="block font-semibold text-stone-700 mb-1">{SYSTEM_LABEL_FIELD_NAMES[key] || key}</span>
              <input
                type="text"
                value={value}
                onChange={(e) => updateSystemLabel(key, e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Backup Management & Recovery Section */}
      <div className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-[#58141E]" />
            <div>
              <h3 className="font-bold text-stone-900 text-sm">
                النسخ الاحتياطي واستعادة قاعدة البيانات (PGlite Snapshot Engine)
              </h3>
              <p className="text-[11px] text-stone-500">
                إنشاء لقطات متسقة في نقطة زمنية محددة وفحص سلامتها في بيئة عزل وتنزيلها مشفوعة ببصمة SHA-256.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadBackups}
              disabled={loadingBackups}
              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBackups ? 'animate-spin' : ''}`} />
              <span>تحديث القائمة</span>
            </button>
            <button
              type="button"
              onClick={handleCreateBackup}
              disabled={isCreatingBackup}
              className="px-3.5 py-2 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Database className="w-3.5 h-3.5 text-[#C5A059]" />
              <span>{isCreatingBackup ? 'جارٍ الإنشاء...' : 'إنشاء نسخة احتياطية فورية'}</span>
            </button>
          </div>
        </div>

        {/* Operational Notice regarding storage path */}
        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/60 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold block">محددات بيئة التخزين وإجراءات البنية التحتية:</span>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              تُحفظ ملفات النسخ الاحتياطية حالياً داخل المجلد المحلي بالحاوية (<code className="font-mono bg-amber-100/70 px-1 rounded">./data/backups/</code>). مسار النسخ الحالي داخل الحاوية؛ ولضمان صيانة النسخ خارج دورة حياة الحاوية التشغيلية، يتطلب ذلك تدخلاً من مسؤول البنية التحتية لربط مجلد النسخ بوحدة تخزين دائمة مستقلة (Persistent Storage Volume) أو تفعيل مزامنة تلقائية مع مستودع كائنات سحابي محمي.
            </p>
          </div>
        </div>

        {/* Action feedback notice */}
        {backupNotice && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              backupNotice.isError
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {backupNotice.isError ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            ) : (
              <Check className="w-4 h-4 shrink-0 text-emerald-600" />
            )}
            <span>{backupNotice.text}</span>
          </div>
        )}

        {/* Isolated Sandbox Verification Result */}
        {verifyResult && (
          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-2">
            <div className="flex items-center gap-2 font-bold text-blue-800">
              <FileCheck className="w-4 h-4 text-blue-600" />
              <span>نتائج فحص واختبار الاستعادة في بيئة عزل منفصلة ({verifyResult.filename}):</span>
            </div>
            <p className="text-[11px] text-blue-700">{verifyResult.data.message}</p>
            {verifyResult.data.tableCounts && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                  <span className="text-stone-500 block">المستخدمين:</span>
                  <span className="font-bold text-stone-800">{verifyResult.data.tableCounts.users}</span>
                </div>
                <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                  <span className="text-stone-500 block">المعاملات:</span>
                  <span className="font-bold text-stone-800">{verifyResult.data.tableCounts.inbound_transactions}</span>
                </div>
                <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                  <span className="text-stone-500 block">التأشيرات:</span>
                  <span className="font-bold text-stone-800">{verifyResult.data.tableCounts.judicial_directives}</span>
                </div>
                <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                  <span className="text-stone-500 block">سجلات التدقيق:</span>
                  <span className="font-bold text-stone-800">{verifyResult.data.tableCounts.audit_logs}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Backups List */}
        <div className="space-y-2">
          {backups.length === 0 ? (
            <div className="p-6 text-center text-xs text-stone-400 bg-stone-50 rounded-xl border border-dashed border-stone-200">
              لا توجد نسخ احتياطية مسجلة حالياً. اضغط "إنشاء نسخة احتياطية فورية" لتوليد لقطة متسقة لقاعدة البيانات.
            </div>
          ) : (
            <div className="space-y-2">
              {backups.map((bkp) => (
                <div
                  key={bkp.filename}
                  className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/90 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs hover:border-[#58141E]/30 transition-all"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-stone-800">{bkp.filename}</span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-200 text-stone-700 text-[10px] font-semibold">
                        {bkp.sizeFormatted}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-stone-500">
                      <span>التاريخ: {new Date(bkp.createdAt).toLocaleString('ar-SA')}</span>
                      <span className="text-stone-300">|</span>
                      <span className="font-mono text-[10px] text-stone-600 bg-stone-100 px-1.5 py-0.5 rounded border border-stone-200">
                        SHA-256: {bkp.sha256}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleVerifyRestore(bkp.filename)}
                      disabled={verifyingFile === bkp.filename}
                      className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-xs flex items-center gap-1 transition-colors border border-blue-200"
                    >
                      <FileCheck className={`w-3.5 h-3.5 ${verifyingFile === bkp.filename ? 'animate-spin' : ''}`} />
                      <span>{verifyingFile === bkp.filename ? 'جارٍ الفحص...' : 'فحص الاستعادة في عزل'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadBackup(bkp.filename)}
                      className="px-3 py-1.5 rounded-lg bg-[#58141E] hover:bg-[#4A0E17] text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5 text-[#C5A059]" />
                      <span>تنزيل النسخة</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
