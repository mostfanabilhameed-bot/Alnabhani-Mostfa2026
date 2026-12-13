import React, { useCallback, useEffect, useState } from 'react';
import { User, UserRole, SectionCode, InboundTransaction, InboundDirective, ModificationRequest, PermissionKey, AuditLogEntry } from './types';
import { INITIAL_USERS } from './data/mockData';
import { calculateInboundStats } from './utils/inboundLogic';
import {
  canAccessSection,
  getPrimarySection,
  hasUserPermission,
  filterPermittedTransactions,
  SECTION_DEFINITIONS,
} from './utils/permissionGuard';
import { api } from './api/client';
import { Navbar } from './components/Navbar';
import { Sidebar, NavTab } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { AttorneyGeneralDashboard } from './components/dashboards/AttorneyGeneralDashboard';
import { DeptHeadDashboard } from './components/dashboards/DeptHeadDashboard';
import { ClerkDashboard } from './components/dashboards/ClerkDashboard';
import { InboundManagementView } from './components/InboundManagementView';
import { UsersRolesView } from './components/UsersRolesView';
import { ReportsCenterView } from './components/ReportsCenterView';
import { SettingsView } from './components/SettingsView';
import { AuditLogsView } from './components/AuditLogsView';
import { LoginPage } from './components/LoginPage';
import { NewInboundModal, NewInboundFormValues } from './components/NewInboundModal';
import { InboundDetailsModal } from './components/InboundDetailsModal';
import { DirectiveModal } from './components/DirectiveModal';
import { RequestModificationModal } from './components/modals/RequestModificationModal';
import { ReviewModificationModal } from './components/modals/ReviewModificationModal';
import { DischargeDirectiveModal } from './components/modals/DischargeDirectiveModal';
import { FinalDispatchModal } from './components/modals/FinalDispatchModal';
import { CustomPermissionsModal } from './components/modals/CustomPermissionsModal';
import { PdfViewerModal } from './components/pdf/PdfViewerModal';
import { SectionWorkspaceView } from './components/SectionWorkspaceView';

const VALID_TABS: NavTab[] = [
  'dashboard',
  'inbound',
  'finance',
  'prosecution_admin',
  'ag_queue',
  'reports',
  'users',
  'settings',
  'audit',
];

function parseTabFromLocation(): NavTab | null {
  const hash = (window.location.hash || '').replace(/^#\/?/, '').trim();
  if (hash && VALID_TABS.includes(hash as NavTab)) {
    return hash as NavTab;
  }
  const pathSegment = (window.location.pathname || '').replace(/^\/+|\/+$/g, '').trim();
  if (pathSegment && VALID_TABS.includes(pathSegment as NavTab)) {
    return pathSegment as NavTab;
  }
  return null;
}

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<User>(INITIAL_USERS[0]);
  const [users, setUsers] = useState<User[]>([]);
  const [transactions, setTransactions] = useState<InboundTransaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [reportInitialSection, setReportInitialSection] = useState<SectionCode | undefined>(undefined);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [registrationSection, setRegistrationSection] = useState<SectionCode>('PRIMARY_INBOUND');
  const [registrationConfidential, setRegistrationConfidential] = useState(false);
  const [sectionRefreshNonce, setSectionRefreshNonce] = useState(0);
  const [selectedTransaction, setSelectedTransaction] = useState<InboundTransaction | null>(null);
  const [directiveTransaction, setDirectiveTransaction] = useState<InboundTransaction | null>(null);
  const [pdfViewerTransaction, setPdfViewerTransaction] = useState<InboundTransaction | null>(null);
  const [targetDecisionType, setTargetDecisionType] = useState<'approved' | 'rejected' | 'referred'>('approved');

  const [modRequestTransaction, setModRequestTransaction] = useState<InboundTransaction | null>(null);
  const [modReviewTransaction, setModReviewTransaction] = useState<{ tx: InboundTransaction; req: ModificationRequest } | null>(null);
  const [dischargeTransaction, setDischargeTransaction] = useState<InboundTransaction | null>(null);
  const [dispatchTransaction, setDispatchTransaction] = useState<InboundTransaction | null>(null);
  const [customPermUser, setCustomPermUser] = useState<User | null>(null);

  const [toastMessage, setToastMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const showToast = useCallback((text: string, isError = false) => {
    setToastMessage({ text, isError });
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  }, []);

  // Load ONLY section-permitted server data after login. Never call /api/inbound for Finance/Prosecution users!
  const loadServerData = useCallback(async (authenticatedUser: User = currentUser) => {
    try {
      if (canAccessSection(authenticatedUser, 'PRIMARY_INBOUND')) {
        const inboundRes = await api.getInbound();
        if (inboundRes && inboundRes.transactions) {
          setTransactions(inboundRes.transactions);
        }
      } else {
        setTransactions([]);
      }

      if (hasUserPermission(authenticatedUser, 'canManageUsers')) {
        const usersRes = await api.getUsers();
        if (usersRes && usersRes.users) {
          setUsers(usersRes.users);
        }
      } else {
        setUsers([]);
      }

      if (hasUserPermission(authenticatedUser, 'canViewAuditLogs')) {
        const logsRes = await api.getAuditLogs();
        if (logsRes && logsRes.logs) {
          setAuditLogs(logsRes.logs);
        }
      } else {
        setAuditLogs([]);
      }
    } catch {
      // Errors handled gracefully on subsequent explicit requests
    }
  }, [currentUser]);

  const validateAndSwitchTab = useCallback(
    (tab: NavTab, targetUser: User = currentUser): boolean => {
      if (tab === 'inbound' && !canAccessSection(targetUser, 'PRIMARY_INBOUND')) {
        showToast('حظر أمني (403): ليس لديك صلاحية الدخول إلى قسم وارد الأوليات.', true);
        return false;
      }
      if (tab === 'users' && !hasUserPermission(targetUser, 'canManageUsers')) {
        showToast('حظر أمني (403): ليس لديك صلاحية الوصول لواجهة المستخدمين والصلاحيات.', true);
        return false;
      }
      if (tab === 'settings' && !hasUserPermission(targetUser, 'canManageSettings')) {
        showToast('حظر أمني (403): ليس لديك صلاحية الوصول لإعدادات النظام.', true);
        return false;
      }
      if (tab === 'audit' && !hasUserPermission(targetUser, 'canViewAuditLogs')) {
        showToast('حظر أمني (403): سجلات التدقيق الأمني مقتصرة على مدير النظام.', true);
        return false;
      }
      if (tab === 'reports' && !hasUserPermission(targetUser, 'canViewReports')) {
        showToast('حظر أمني (403): ليس لديك صلاحية استخراج التقارير.', true);
        return false;
      }
      if (tab === 'ag_queue' && targetUser.role !== 'attorney_general' && targetUser.role !== 'admin') {
        showToast('حظر أمني (403): وارد مكتب النائب العام مخصص لمعالي النائب العام.', true);
        return false;
      }
      if (tab === 'finance' && !canAccessSection(targetUser, 'FINANCE')) {
        showToast('حظر أمني (403): لا تملك صلاحية الدخول إلى قسم الشئون المالية.', true);
        return false;
      }
      if (tab === 'prosecution_admin' && !canAccessSection(targetUser, 'PROSECUTION_ADMINISTRATION')) {
        showToast('حظر أمني (403): لا تملك صلاحية الدخول إلى قسم إدارة النيابات.', true);
        return false;
      }

      setActiveTab(tab);
      const targetHash = `#/${tab}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      return true;
    },
    [currentUser, showToast]
  );

  const handleSelectTab = useCallback(
    (tab: NavTab) => {
      const ok = validateAndSwitchTab(tab, currentUser);
      if (!ok) {
        setActiveTab('dashboard');
        if (window.location.hash !== '#/dashboard') {
          window.location.hash = '#/dashboard';
        }
      }
    },
    [currentUser, validateAndSwitchTab]
  );

  // Enforce direct URL / hash route protection on hashchange while authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const onHashChange = () => {
      const requested = parseTabFromLocation();
      if (!requested) return;
      if (!validateAndSwitchTab(requested, currentUser)) {
        setActiveTab('dashboard');
        window.location.hash = '#/dashboard';
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isAuthenticated, currentUser, validateAndSwitchTab]);

  const handleSelectRole = (_newRole: UserRole) => {
    showToast('لا يمكن تبديل هوية المستخدم من داخل الجلسة. سجّل الخروج ثم ادخل بالحساب المطلوب.', true);
  };

  const handleLogin = async (username: string, password: string) => {
    try {
      const res = await api.login(username.trim(), password);
      setCurrentUser(res.user);
      setIsAuthenticated(true);
      setReportInitialSection(undefined);

      const requestedTab = parseTabFromLocation();
      if (requestedTab && requestedTab !== 'dashboard') {
        const permitted = validateAndSwitchTab(requestedTab, res.user);
        if (!permitted) {
          setActiveTab('dashboard');
          window.location.hash = '#/dashboard';
        }
      } else {
        setActiveTab('dashboard');
        window.location.hash = '#/dashboard';
      }

      await loadServerData(res.user);
      const userSection =
        res.user.role === 'admin' || res.user.role === 'attorney_general'
          ? 'الإدارة المركزية'
          : SECTION_DEFINITIONS[getPrimarySection(res.user)].label;
      showToast(`مرحباً بك: ${res.user.name} (${userSection})`);
    } catch (err: any) {
      const message = err?.message || 'فشل تسجيل الدخول';
      showToast(message, true);
      throw new Error(message);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setIsAuthenticated(false);
    setTransactions([]);
    setUsers([]);
    setAuditLogs([]);
    setSelectedTransaction(null);
    setDirectiveTransaction(null);
    setPdfViewerTransaction(null);
    setActiveTab('dashboard');
    window.location.hash = '#/dashboard';
    showToast('تم تسجيل الخروج وتأمين الجلسة.');
  };

  const handleSaveNewInbound = async (values: NewInboundFormValues, pdfFile: File) => {
    try {
      if (registrationSection !== 'PRIMARY_INBOUND') {
        const res = await api.registerSectionInbound(
          registrationSection,
          { ...values, isConfidential: registrationConfidential },
          pdfFile
        );
        setSectionRefreshNonce((n) => n + 1);
        showToast(
          `تم حفظ القيد ${res.record.inboundNumber} في ${SECTION_DEFINITIONS[registrationSection].label} داخل جدوله ومجلده المستقل.`
        );
      } else {
        const res = await api.registerInbound(values, pdfFile);
        const createdTx = res.transaction;
        await loadServerData(currentUser);
        showToast(
          `تم حفظ الوارد رقم (${createdTx.sequenceNumber ?? createdTx.inboundNumber}) مع المستند الأصلي وترحيله إلى مكتب معالي النائب العام بنجاح.`
        );
      }
    } catch (err: any) {
      showToast(err.message || 'فشل حفظ القيد أو المرفق', true);
      throw err;
    }
  };

  const openNewInboundModal = (section: SectionCode = 'PRIMARY_INBOUND', confidential = false) => {
    if (!canAccessSection(currentUser, section)) {
      showToast(`حظر أمني (403): لا تملك صلاحية التسجيل في ${SECTION_DEFINITIONS[section].label}.`, true);
      return;
    }
    setRegistrationSection(section);
    setRegistrationConfidential(confidential);
    setIsNewModalOpen(true);
  };

  const handleSoftDelete = async (transactionId: string, reason: string) => {
    try {
      await api.softDeleteInbound(transactionId, reason);
      await loadServerData(currentUser);
      showToast('تم إلغاء قيد المعاملة منطقياً مع صيانة وحصانة كافة سجلاتها وتوجيهاتها.');
    } catch (err: any) {
      showToast(err.message || 'فشل إلغاء قيد المعاملة', true);
    }
  };

  const handleSaveDirective = async (transactionId: string, directiveData: InboundDirective) => {
    try {
      const res = await api.issueDirective(transactionId, {
        directiveText: directiveData.directiveText,
        directedAt: directiveData.directedAt,
        actionRequired: directiveData.actionRequired,
        decisionType: targetDecisionType,
      });

      setTransactions((prev) => prev.map((t) => (t.id === transactionId ? res.transaction : t)));
      if (selectedTransaction?.id === transactionId) {
        setSelectedTransaction(res.transaction);
      }
      showToast(
        `تم اعتماد وقفل التأشيرة القضائية بالخادم [${targetDecisionType === 'rejected' ? 'رفض' : 'اعتماد وتوجيه'}].`
      );
    } catch (err: any) {
      showToast(err.message || 'فشل إصدار التوجيه في الخادم', true);
    }
  };

  const handleSubmitModRequest = async (
    transactionId: string,
    data: { reason: string; proposedSubject?: string; proposedCategory?: string; proposedUrgency?: string }
  ) => {
    try {
      const res = await api.requestModification(transactionId, data);
      setTransactions((prev) => prev.map((t) => (t.id === transactionId ? res.transaction : t)));
      showToast('تم رفع طلب التعديل بنجاح إلى سعادة مدير القسم للمراجعة والاعتماد.');
    } catch (err: any) {
      showToast(err.message || 'فشل رفع طلب التعديل', true);
    }
  };

  const handleReviewModRequest = async (
    transactionId: string,
    decision: 'approved' | 'rejected',
    reviewNotes?: string
  ) => {
    try {
      const res = await api.reviewModification(transactionId, { decision, reviewNotes });
      setTransactions((prev) => prev.map((t) => (t.id === transactionId ? res.transaction : t)));
      showToast(`تم البت في طلب التعديل [${decision === 'approved' ? 'موافقة وتحديث' : 'رفض'}].`);
    } catch (err: any) {
      showToast(err.message || 'فشل معالجة طلب التعديل', true);
    }
  };

  const handleDischargeDirective = async (
    transactionId: string,
    data: { draftText: string; isFinalized: boolean; notes?: string }
  ) => {
    try {
      const res = await api.dischargeDirective(transactionId, data);
      setTransactions((prev) => prev.map((t) => (t.id === transactionId ? res.transaction : t)));
      showToast(
        data.isFinalized
          ? 'تم اعتماد تفريغ التوجيه القضائي وأصبحت المعاملة جاهزة للترحيل.'
          : 'تم حفظ مسودة التفريغ بنجاح.'
      );
    } catch (err: any) {
      showToast(err.message || 'فشل حفظ التفريغ', true);
    }
  };

  const handleFinalDispatch = async (
    transactionId: string,
    data: { targetDestination: string; dispatchNotes?: string; archiveDirectly?: boolean }
  ) => {
    try {
      const res = await api.finalDispatch(transactionId, data);
      setTransactions((prev) => prev.map((t) => (t.id === transactionId ? res.transaction : t)));
      showToast(
        data.archiveDirectly
          ? 'تم الترحيل النهائي للمعاملة وإيداعها بالأرشيف القضائي العام.'
          : `تم الترحيل النهائي بنجاح إلى: ${data.targetDestination}.`
      );
    } catch (err: any) {
      showToast(err.message || 'فشل تنفيذ الترحيل النهائي', true);
    }
  };

  const handleSaveCustomPermissions = async (
    userId: string,
    customPermissions: Partial<Record<PermissionKey, boolean>>,
    sectionPermissions: Partial<Record<SectionCode, Partial<Record<PermissionKey, boolean>>>>
  ) => {
    try {
      const res = await api.updateUserPermissions(userId, customPermissions, sectionPermissions);
      setUsers((prev) => prev.map((u) => (u.id === userId ? res.user : u)));
      if (currentUser.id === userId) {
        setCurrentUser(res.user);
      }
      showToast(`تم تحديث وتفعيل الصلاحيات الفردية للمستخدم ${res.user.name} في الخادم فوراً.`);
    } catch (err: any) {
      showToast(err.message || 'فشل تحديث الصلاحيات الفردية', true);
    }
  };

  const handleAddUser = async (newUser: User & { password: string }) => {
    try {
      const res = await api.addUser(newUser);
      setUsers((prev) => [...prev, res.user]);
      showToast(`تم إنشاء وتوثيق حساب المستخدم ${res.user.name} وربطه بالقسم بنجاح.`);
    } catch (err: any) {
      showToast(err.message || 'فشل إضافة المستخدم', true);
      throw err;
    }
  };

  const handleUpdateUser = async (userId: string, updatedUser: User & { password?: string }) => {
    try {
      const res = await api.updateUser(userId, updatedUser);
      setUsers((prev) => prev.map((u) => (u.id === userId ? res.user : u)));
      if (currentUser.id === userId) setCurrentUser(res.user);
      showToast(`تم تعديل بيانات المستخدم ${res.user.name} ومزامنة صلاحيات القسم في قاعدة البيانات.`);
    } catch (err: any) {
      showToast(err.message || 'فشل تعديل بيانات المستخدم', true);
      throw err;
    }
  };

  const handleDeleteUser = async (targetUser: User) => {
    if (targetUser.id === currentUser.id) {
      showToast('لا يمكن حذف الحساب المستخدم حالياً.', true);
      return;
    }
    if (
      !window.confirm(
        `سيتم حذف حساب «${targetUser.name}» نهائياً من قاعدة المستخدمين. سيبقى سجل التدقيق النصي فقط. هل تريد المتابعة؟`
      )
    )
      return;
    try {
      const res = await api.deleteUser(targetUser.id);
      setUsers((prev) => prev.filter((u) => u.id !== targetUser.id));
      showToast(res.message || `تم حذف المستخدم ${targetUser.name} نهائياً.`);
    } catch (err: any) {
      showToast(err.message || 'فشل حذف المستخدم نهائياً', true);
    }
  };

  const handleToggleUserStatus = async (targetUser: User) => {
    if (targetUser.id === currentUser.id && targetUser.status === 'active') {
      showToast('لا يمكن إيقاف الحساب المستخدم حالياً.', true);
      return;
    }
    const nextStatus = targetUser.status === 'active' ? 'suspended' : 'active';
    const action = nextStatus === 'suspended' ? 'إيقاف' : 'إعادة';
    if (
      !window.confirm(
        `هل تريد ${action} المستخدم «${targetUser.name}» ${nextStatus === 'suspended' ? 'مؤقتاً؟' : 'إلى العمل؟'}`
      )
    )
      return;
    try {
      const res = await api.updateUserStatus(targetUser.id, nextStatus);
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? res.user : u)));
      showToast(res.message);
    } catch (err: any) {
      showToast(err.message || 'فشل تغيير حالة المستخدم', true);
    }
  };

  const hasPrimaryAccess = canAccessSection(currentUser, 'PRIMARY_INBOUND');
  const permittedTransactions = hasPrimaryAccess
    ? filterPermittedTransactions(currentUser, transactions)
    : [];
  const stats = calculateInboundStats(permittedTransactions);

  const urgentTransactions = permittedTransactions.filter(
    (t) => t.urgency === 'top_urgent' || t.urgency === 'immediate'
  );
  const agPendingTransactions = permittedTransactions.filter(
    (t) => t.status === 'referred_to_ag' || t.urgency === 'immediate'
  );

  const primarySection = getPrimarySection(currentUser);

  if (!isAuthenticated) {
    return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen bg-[#F8F6F3] text-stone-800 flex flex-col font-sans" dir="rtl">
      {toastMessage && (
        <div
          className={`fixed bottom-5 left-5 z-50 px-4 py-3 rounded-xl shadow-2xl border flex items-center gap-3 text-xs animate-in slide-in-from-bottom-5 duration-200 ${
            toastMessage.isError
              ? 'bg-rose-900 text-white border-rose-500'
              : 'bg-[#58141E] text-white border-[#C5A059]/40'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              toastMessage.isError ? 'bg-rose-400' : 'bg-[#C5A059]'
            } animate-ping`}
          />
          <span className="font-semibold">{toastMessage.text}</span>
        </div>
      )}

      <div className="flex flex-1 min-h-screen">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          isOpen={isSidebarOpen}
          onCloseMobile={() => setIsSidebarOpen(false)}
          currentUser={currentUser}
          urgentCount={urgentTransactions.length}
          agPendingCount={agPendingTransactions.length}
          totalInboundCount={permittedTransactions.length}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <Navbar
            currentUser={currentUser}
            onSelectRole={handleSelectRole}
            onLogout={handleLogout}
            onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
            urgentCount={urgentTransactions.length}
            urgentAlerts={urgentTransactions.slice(0, 5).map((t) => ({
              id: t.id,
              number: t.inboundNumber,
              subject: t.subject,
              senderEntity: t.senderEntity,
              date: t.inboundDate,
            }))}
          />

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {/* Dashboard View: Strictly isolated by Role & Section */}
            {activeTab === 'dashboard' && (
              <>
                {currentUser.role === 'attorney_general' ? (
                  <AttorneyGeneralDashboard
                    currentUser={currentUser}
                    transactions={permittedTransactions}
                    stats={stats}
                    onSelectTransaction={(item) => setSelectedTransaction(item)}
                    onOpenPdfViewer={(item) => setPdfViewerTransaction(item)}
                    onNavigateTab={(tab) => handleSelectTab(tab as NavTab)}
                  />
                ) : currentUser.role === 'admin' ? (
                  <DashboardView
                    stats={stats}
                    urgentItems={urgentTransactions}
                    recentItems={permittedTransactions.slice(0, 5)}
                    role={currentUser.role}
                    onOpenNewInboundModal={() => openNewInboundModal('PRIMARY_INBOUND')}
                    onSelectTransaction={(item) => setSelectedTransaction(item)}
                    onNavigateTab={(tab) => handleSelectTab(tab as NavTab)}
                    onOpenSectionReport={(sec) => {
                      setReportInitialSection(sec);
                      handleSelectTab('reports');
                    }}
                    onFilterUrgent={() => handleSelectTab('inbound')}
                  />
                ) : primarySection === 'FINANCE' || primarySection === 'PROSECUTION_ADMINISTRATION' ? (
                  <SectionWorkspaceView
                    key={`${primarySection}-${sectionRefreshNonce}`}
                    section={primarySection}
                    currentUser={currentUser}
                    onOpenNewInboundModal={(confidential = false) =>
                      openNewInboundModal(primarySection, confidential)
                    }
                    onNavigateReports={() => handleSelectTab('reports')}
                  />
                ) : currentUser.role === 'dept_head' ? (
                  <DeptHeadDashboard
                    currentUser={currentUser}
                    transactions={permittedTransactions}
                    stats={stats}
                    onSelectTransaction={(item) => setSelectedTransaction(item)}
                    onOpenDirective={(item) => {
                      setTargetDecisionType('approved');
                      setDirectiveTransaction(item);
                    }}
                    onReviewModification={(item, req) => {
                      setModReviewTransaction({ tx: item, req });
                    }}
                    onNavigateTab={(tab) => handleSelectTab(tab as NavTab)}
                  />
                ) : (
                  <ClerkDashboard
                    currentUser={currentUser}
                    transactions={permittedTransactions}
                    stats={stats}
                    onOpenNewInboundModal={() => openNewInboundModal('PRIMARY_INBOUND')}
                    onSelectTransaction={(item) => setSelectedTransaction(item)}
                    onDischargeDirective={(item) => setDischargeTransaction(item)}
                    onFinalDispatch={(item) => setDispatchTransaction(item)}
                    onRequestModification={(item) => setModRequestTransaction(item)}
                  />
                )}
              </>
            )}

            {/* Primary Inbound Management View (Strictly gated to PRIMARY_INBOUND scope) */}
            {activeTab === 'inbound' && hasPrimaryAccess && (
              <InboundManagementView
                transactions={permittedTransactions}
                currentUser={currentUser}
                onOpenNewModal={() => openNewInboundModal('PRIMARY_INBOUND')}
                onSelectTransaction={(item) => setSelectedTransaction(item)}
                onOpenPdfViewer={(item) => setPdfViewerTransaction(item)}
                onOpenDirective={(item) => {
                  setTargetDecisionType('approved');
                  setDirectiveTransaction(item);
                }}
                onDischargeDirective={(item) => setDischargeTransaction(item)}
                onFinalDispatch={(item) => setDispatchTransaction(item)}
                onRequestModification={(item) => setModRequestTransaction(item)}
                onReviewModification={(item, req) => setModReviewTransaction({ tx: item, req })}
              />
            )}

            {activeTab === 'finance' && canAccessSection(currentUser, 'FINANCE') && (
              <SectionWorkspaceView
                key={`FINANCE-${sectionRefreshNonce}`}
                section="FINANCE"
                currentUser={currentUser}
                onOpenNewInboundModal={(confidential = false) =>
                  openNewInboundModal('FINANCE', confidential)
                }
                onNavigateReports={() => {
                  setReportInitialSection('FINANCE');
                  handleSelectTab('reports');
                }}
              />
            )}

            {activeTab === 'prosecution_admin' &&
              canAccessSection(currentUser, 'PROSECUTION_ADMINISTRATION') && (
                <SectionWorkspaceView
                  key={`PROSECUTION-${sectionRefreshNonce}`}
                  section="PROSECUTION_ADMINISTRATION"
                  currentUser={currentUser}
                  onOpenNewInboundModal={(confidential = false) =>
                    openNewInboundModal('PROSECUTION_ADMINISTRATION', confidential)
                  }
                  onNavigateReports={() => {
                    setReportInitialSection('PROSECUTION_ADMINISTRATION');
                    handleSelectTab('reports');
                  }}
                />
              )}

            {/* Attorney General Queue */}
            {activeTab === 'ag_queue' &&
              (currentUser.role === 'attorney_general' || currentUser.role === 'admin') && (
                <InboundManagementView
                  transactions={permittedTransactions.filter(
                    (t) => t.status === 'referred_to_ag' || (t.urgency === 'immediate' && !t.directive)
                  )}
                  currentUser={currentUser}
                  onOpenNewModal={() => openNewInboundModal('PRIMARY_INBOUND')}
                  onSelectTransaction={(item) => setSelectedTransaction(item)}
                  onOpenPdfViewer={(item) => setPdfViewerTransaction(item)}
                  onOpenDirective={(item) => {
                    setTargetDecisionType('approved');
                    setDirectiveTransaction(item);
                  }}
                />
              )}

            {/* Users & Section Assignment (Admin Only) */}
            {activeTab === 'users' && hasUserPermission(currentUser, 'canManageUsers') && (
              <UsersRolesView
                users={users}
                currentRole={currentUser.role}
                onSelectRole={handleSelectRole}
                onAddUser={handleAddUser}
                onUpdateUser={handleUpdateUser}
                onDeleteUser={handleDeleteUser}
                onToggleUserStatus={handleToggleUserStatus}
                onOpenCustomPermissions={(targetU) => setCustomPermUser(targetU)}
              />
            )}

            {/* Isolated Reports Center */}
            {activeTab === 'reports' && hasUserPermission(currentUser, 'canViewReports') && (
              <ReportsCenterView
                currentUser={currentUser}
                initialSection={reportInitialSection}
                transactions={permittedTransactions}
                stats={stats}
              />
            )}

            {/* System Settings (Admin Only) */}
            {activeTab === 'settings' && hasUserPermission(currentUser, 'canManageSettings') && (
              <SettingsView />
            )}

            {/* Security Audit Logs (Admin Only) */}
            {activeTab === 'audit' && hasUserPermission(currentUser, 'canViewAuditLogs') && (
              <AuditLogsView logs={auditLogs} onRefresh={() => loadServerData(currentUser)} />
            )}
          </main>

          <footer className="mt-auto py-3 px-6 text-center text-xs text-stone-400 border-t border-stone-200/60 bg-white/60 no-print">
            نظام إدارة المراسلات والأقسام المعزولة | النيابة العامة – مكتب معالي النائب العام © 2026 م / 1448 هـ
          </footer>
        </div>
      </div>

      {/* New Inbound Registration Modal */}
      <NewInboundModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onSave={handleSaveNewInbound}
        currentUser={currentUser}
        section={registrationSection}
        confidential={registrationConfidential}
        nextSequence={Math.max(1, ...transactions.map((t) => t.sequenceNumber || 0)) + 1}
      />

      {hasPrimaryAccess && (
        <>
          <InboundDetailsModal
            isOpen={Boolean(selectedTransaction)}
            onClose={() => setSelectedTransaction(null)}
            transaction={selectedTransaction}
            onOpenDirective={() => {
              setTargetDecisionType('approved');
              setDirectiveTransaction(selectedTransaction);
              setSelectedTransaction(null);
            }}
            onOpenPdfViewer={() => {
              setPdfViewerTransaction(selectedTransaction);
              setSelectedTransaction(null);
            }}
            role={currentUser.role}
          />

          <PdfViewerModal
            isOpen={Boolean(pdfViewerTransaction)}
            onClose={() => setPdfViewerTransaction(null)}
            transaction={pdfViewerTransaction}
            currentUser={currentUser}
            onDirectiveApproved={(updatedTx) => {
              setTransactions((prev) => prev.map((t) => (t.id === updatedTx.id ? updatedTx : t)));
              void loadServerData(currentUser);
              showToast(`تم اعتماد وتوقيع المستند رسمياً للمعاملة ${updatedTx.inboundNumber}`);
            }}
          />

          <DirectiveModal
            isOpen={Boolean(directiveTransaction)}
            onClose={() => setDirectiveTransaction(null)}
            transaction={directiveTransaction}
            onSaveDirective={handleSaveDirective}
            currentUser={currentUser}
          />

          <RequestModificationModal
            isOpen={Boolean(modRequestTransaction)}
            onClose={() => setModRequestTransaction(null)}
            transaction={modRequestTransaction}
            onSubmitRequest={handleSubmitModRequest}
          />

          <ReviewModificationModal
            isOpen={Boolean(modReviewTransaction)}
            onClose={() => setModReviewTransaction(null)}
            transaction={modReviewTransaction?.tx || null}
            request={modReviewTransaction?.req || null}
            onReview={handleReviewModRequest}
          />

          <DischargeDirectiveModal
            isOpen={Boolean(dischargeTransaction)}
            onClose={() => setDischargeTransaction(null)}
            transaction={dischargeTransaction}
            onDischarge={handleDischargeDirective}
          />

          <FinalDispatchModal
            isOpen={Boolean(dispatchTransaction)}
            onClose={() => setDispatchTransaction(null)}
            transaction={dispatchTransaction}
            onFinalDispatch={handleFinalDispatch}
          />
        </>
      )}

      <CustomPermissionsModal
        isOpen={Boolean(customPermUser)}
        onClose={() => setCustomPermUser(null)}
        user={customPermUser}
        onSavePermissions={handleSaveCustomPermissions}
      />
    </div>
  );
}
