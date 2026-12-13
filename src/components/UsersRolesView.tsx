import React, { useState } from 'react';
import {
  Users,
  ShieldCheck,
  Check,
  X,
  UserPlus,
  Pencil,
  Trash2,
  PauseCircle,
  PlayCircle,
  Eye,
  EyeOff,
  AlertTriangle,
} from 'lucide-react';
import { User, UserRole, PermissionKey, SectionCode } from '../types';
import { ROLE_PERMISSIONS } from '../utils/inboundLogic';
import { SECTION_DEFINITIONS } from '../utils/permissionGuard';

interface UsersRolesViewProps {
  users: User[];
  currentRole: UserRole;
  onSelectRole: (role: UserRole) => void;
  onAddUser: (user: User & { password: string }) => Promise<void> | void;
  onUpdateUser: (userId: string, user: User & { password?: string }) => Promise<void> | void;
  onDeleteUser: (user: User) => void;
  onToggleUserStatus: (user: User) => void;
  onOpenCustomPermissions?: (user: User) => void;
}

export const UsersRolesView: React.FC<UsersRolesViewProps> = ({
  users,
  currentRole,
  onSelectRole,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  onToggleUserStatus,
  onOpenCustomPermissions,
}) => {
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('clerk');
  const [newSection, setNewSection] = useState<SectionCode>('PRIMARY_INBOUND');
  const [newStatus, setNewStatus] = useState<'active' | 'suspended'>('active');
  const [newEmail, setNewEmail] = useState('');
  const [newDept, setNewDept] = useState('شعبة الوارد السري والمراسلات الخارجية');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const rolesArray: UserRole[] = [
    'attorney_general',
    'admin',
    'finance_general_manager',
    'prosecution_general_manager',
    'dept_head',
    'clerk',
  ];

  const permissionMatrix: { key: PermissionKey; label: string }[] = [
    { key: 'canCreateInbound', label: 'تسجيل وقيد وارد جديد' },
    { key: 'canEditInbound', label: 'تعديل وتدقيق بيانات القيد' },
    { key: 'canAddDirective', label: 'إصدار التأشيرات والتوجيهات القضائية' },
    { key: 'canViewConfidential', label: 'الاطلاع على المعاملات السرية والمحظورة' },
    { key: 'canViewReports', label: 'استخراج الكشوفات والتقارير الرسمية' },
    { key: 'canManageUsers', label: 'إدارة المستخدمين ومنح الصلاحيات' },
    { key: 'canManageSettings', label: 'تعديل إعدادات النظام وجهات الورود' },
    { key: 'canArchive', label: 'صلاحيات الحفظ والأرشفة النهائية' },
  ];
  const matrixRoles: UserRole[] = [
    'admin',
    'finance_general_manager',
    'prosecution_general_manager',
    'attorney_general',
    'dept_head',
    'clerk',
  ];

  const resolveSectionScopes = (role: UserRole, chosenSection: SectionCode): SectionCode[] => {
    if (role === 'admin' || role === 'attorney_general') {
      return ['PRIMARY_INBOUND', 'FINANCE', 'PROSECUTION_ADMINISTRATION'];
    }
    if (role === 'finance_general_manager') return ['FINANCE'];
    if (role === 'prosecution_general_manager') return ['PROSECUTION_ADMINISTRATION'];
    return [chosenSection];
  };

  const resolvePrimarySectionValue = (role: UserRole, chosenSection: SectionCode): SectionCode => {
    if (role === 'finance_general_manager') return 'FINANCE';
    if (role === 'prosecution_general_manager') return 'PROSECUTION_ADMINISTRATION';
    if (role === 'admin' || role === 'attorney_general') return 'PRIMARY_INBOUND';
    return chosenSection;
  };

  const handleRoleInputChange = (nextRoleValue: UserRole) => {
    setNewRole(nextRoleValue);
    if (nextRoleValue === 'finance_general_manager') {
      setNewSection('FINANCE');
      setNewDept(SECTION_DEFINITIONS.FINANCE.label);
    } else if (nextRoleValue === 'prosecution_general_manager') {
      setNewSection('PROSECUTION_ADMINISTRATION');
      setNewDept(SECTION_DEFINITIONS.PROSECUTION_ADMINISTRATION.label);
    }
  };

  const handleSectionInputChange = (nextSectionValue: SectionCode) => {
    const prevLabel = SECTION_DEFINITIONS[newSection]?.label;
    setNewSection(nextSectionValue);
    if (
      !newDept.trim() ||
      newDept === 'شعبة الوارد السري والمراسلات الخارجية' ||
      newDept === prevLabel ||
      Object.values(SECTION_DEFINITIONS).some((d) => d.label === newDept)
    ) {
      setNewDept(SECTION_DEFINITIONS[nextSectionValue].label);
    }
  };

  const openAddModal = () => {
    setEditingUser(null);
    setNewName('');
    setNewUsername('');
    setNewTitle('');
    setNewRole('clerk');
    setNewSection('PRIMARY_INBOUND');
    setNewStatus('active');
    setNewEmail('');
    setNewDept(SECTION_DEFINITIONS.PRIMARY_INBOUND.label);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setFormError('');
    setShowAddUserModal(true);
  };

  const openEditUser = (user: User) => {
    setShowAddUserModal(false);
    setEditingUser(user);
    setNewName(user.name);
    setNewUsername(user.username || '');
    setNewTitle(user.title);
    setNewRole(user.role);
    setNewSection(user.primarySection || user.sectionScopes?.[0] || 'PRIMARY_INBOUND');
    setNewStatus(user.status || 'active');
    setNewEmail(user.email || '');
    setNewDept(user.department);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setFormError('');
  };

  const closeUserModal = () => {
    setShowAddUserModal(false);
    setEditingUser(null);
    setNewName('');
    setNewUsername('');
    setNewTitle('');
    setNewEmail('');
    setNewDept('شعبة الوارد السري والمراسلات الخارجية');
    setNewPassword('');
    setConfirmPassword('');
    setNewStatus('active');
    setNewSection('PRIMARY_INBOUND');
    setFormError('');
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanName = newName.trim();
    const cleanUsername = newUsername.trim();
    if (!cleanName) {
      setFormError('اسم الموظف الكامل إلزامي.');
      return;
    }
    if (!cleanUsername) {
      setFormError('اسم المستخدم إلزامي.');
      return;
    }
    if (!newPassword) {
      setFormError('كلمة المرور إلزامية عند إنشاء حساب جديد.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('كلمة المرور وتأكيد كلمة المرور غير متطابقتين.');
      return;
    }

    const primarySection = resolvePrimarySectionValue(newRole, newSection);
    const sectionScopes = resolveSectionScopes(newRole, newSection);

    const user: User & { password: string } = {
      id: `u-${Date.now()}`,
      name: cleanName,
      username: cleanUsername,
      role: newRole,
      title: newTitle.trim() || 'عضو إداري بالنيابة العامة',
      email: newEmail.trim() || undefined,
      department: newDept.trim() || SECTION_DEFINITIONS[primarySection].label,
      badgeNumber: `PR-${Math.floor(100 + Math.random() * 900)}`,
      lastLogin: 'لم يسجل بعد',
      status: newStatus,
      primarySection,
      sectionScopes,
      password: newPassword,
    };

    setIsSaving(true);
    try {
      await onAddUser(user);
      closeUserModal();
    } catch (err: any) {
      setFormError(err?.message || 'تعذر إنشاء الحساب.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setFormError('');
    const cleanName = newName.trim();
    const cleanUsername = newUsername.trim();
    if (!cleanName) {
      setFormError('اسم الموظف الكامل إلزامي.');
      return;
    }
    if (!cleanUsername) {
      setFormError('اسم المستخدم إلزامي.');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setFormError('كلمة المرور الجديدة وتأكيدها غير متطابقتين.');
      return;
    }

    const primarySection = resolvePrimarySectionValue(newRole, newSection);
    const sectionScopes = resolveSectionScopes(newRole, newSection);

    setIsSaving(true);
    try {
      await onUpdateUser(editingUser.id, {
        ...editingUser,
        name: cleanName,
        username: cleanUsername,
        title: newTitle.trim() || editingUser.title,
        role: newRole,
        status: newStatus,
        email: newEmail.trim() || '',
        department: newDept.trim() || SECTION_DEFINITIONS[primarySection].label,
        primarySection,
        sectionScopes,
        password: newPassword || undefined,
      });
      closeUserModal();
    } catch (err: any) {
      setFormError(err?.message || 'تعذر حفظ تعديلات المستخدم.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* View Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-semibold text-[#58141E]">إدارة النظم والتحكم</span>
            <span className="text-xs text-stone-300">/</span>
            <span className="text-xs font-medium text-stone-500">المستخدمين والأدوار الإدارية</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
            واجهة المستخدمين ومصفوفة الصلاحيات
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            إنشاء حسابات الموظفين باسم المستخدم وكلمة المرور وتحديد القسم والصلاحيات وحالة الحساب.
          </p>
        </div>

        <button
          onClick={openAddModal}
          type="button"
          className="px-4 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold shadow-sm shadow-[#58141E]/20 flex items-center gap-2"
        >
          <UserPlus className="w-4 h-4 text-[#C5A059]" />
          <span>إضافة مستخدم جديد</span>
        </button>
      </div>

      {/* Role Cards Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {rolesArray.map((r) => {
          const cfg = ROLE_PERMISSIONS[r];
          const isCurrentActive = currentRole === r;

          return (
            <div
              key={r}
              className={`p-4 rounded-2xl border transition-all ${
                isCurrentActive
                  ? 'bg-amber-50/50 border-[#C5A059] shadow-sm ring-1 ring-[#C5A059]/40'
                  : 'bg-white border-stone-200/80 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-stone-900 text-sm">{cfg.label}</span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isCurrentActive
                      ? 'bg-[#58141E] text-white'
                      : 'bg-stone-100 text-stone-500'
                  }`}
                >
                  {isCurrentActive ? 'دورك الحالي' : 'دور مصرح'}
                </span>
              </div>
              <p className="text-[11px] text-stone-500 mt-2 leading-relaxed h-12">
                {cfg.description}
              </p>
              <div className="pt-3 mt-3 border-t border-stone-100 flex items-center justify-between">
                <span className="text-[10px] text-stone-400 font-mono">
                  {users.filter((u) => u.role === r).length} مستخدم مسجل
                </span>
                <button
                  type="button"
                  onClick={() => onSelectRole(r)}
                  className="text-[11px] text-[#58141E] font-bold hover:underline"
                >
                  تجربة الدور
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Permissions Matrix Table */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
        <div className="p-4 bg-stone-50/80 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C5A059]" />
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
              مصفوفة الصلاحيات المقارنة بحسب الأدوار
            </h3>
          </div>
          <span className="text-[11px] text-stone-500">
            ضوابط الوصول وفق اللائحة القضائية
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs" aria-label="مصفوفة الصلاحيات">
            <thead>
              <tr className="bg-stone-100/60 border-b border-stone-200 text-stone-700">
                <th className="py-3 px-4 font-bold text-stone-800">الصلاحية / الوظيفة الإدارية</th>
                {matrixRoles.map((role) => (
                  <th key={role} className="py-3 px-3 font-bold text-center text-[#58141E]">
                    {ROLE_PERMISSIONS[role].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {permissionMatrix.map((item) => (
                <tr key={item.key} className="hover:bg-amber-50/20">
                  <td className="py-3 px-4 font-medium text-stone-800">{item.label}</td>
                  {matrixRoles.map((r) => {
                    const hasAccess = ROLE_PERMISSIONS[r].defaultPermissions[item.key];
                    return (
                      <td key={r} className="py-3 px-3 text-center">
                        {hasAccess ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-800">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-stone-100 text-stone-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users Directory Table */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs overflow-hidden">
        <div className="p-4 bg-stone-50/80 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#58141E]" />
            <h3 className="font-bold text-stone-900 text-xs sm:text-sm">
              دليل المستخدمين المسجلين في النظام
            </h3>
          </div>
          <span className="text-[11px] text-stone-500 font-mono">
            {users.filter((u) => u.status === 'active').length} نشط / {users.length} إجمالي
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs" aria-label="جدول المستخدمين">
            <thead>
              <tr className="bg-stone-100/60 border-b border-stone-200 text-stone-700">
                <th className="py-3 px-4 font-bold">الاسم والصفة الرسمية</th>
                <th className="py-3 px-3 font-bold">اسم المستخدم</th>
                <th className="py-3 px-3 font-bold">الدور الإداري</th>
                <th className="py-3 px-3 font-bold">الإدارة / القسم</th>
                <th className="py-3 px-3 font-bold">البريد الإلكتروني (اختياري)</th>
                <th className="py-3 px-3 font-bold text-center">الصلاحيات الفردية</th>
                <th className="py-3 px-4 font-bold text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {users.map((u) => {
                const customCount = u.customPermissions ? Object.keys(u.customPermissions).length : 0;
                return (
                  <tr
                    key={u.id}
                    className={`hover:bg-stone-50 ${u.status === 'suspended' ? 'opacity-60 bg-stone-50' : ''}`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-stone-900">{u.name}</div>
                      <div className="text-[11px] text-stone-500">{u.title}</div>
                      <span
                        className={`inline-flex mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-200 text-stone-700'
                        }`}
                      >
                        {u.status === 'active' ? 'نشط' : 'موقوف مؤقتاً'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono font-bold text-stone-900 bg-stone-100 px-2 py-0.5 rounded border border-stone-200">
                        {u.username || '—'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-[#58141E] bg-[#58141E]/10 px-2 py-0.5 rounded text-[11px]">
                        {ROLE_PERMISSIONS[u.role]?.label || u.role}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-stone-600">
                      <div>{u.department}</div>
                      <div className="mt-1">
                        <span className="inline-flex px-2 py-0.5 rounded bg-[#58141E]/10 text-[#58141E] text-[10px] font-bold">
                          {u.role === 'admin' || u.role === 'attorney_general'
                            ? 'جميع الأقسام الثلاثة'
                            : SECTION_DEFINITIONS[u.primarySection || u.sectionScopes?.[0] || 'PRIMARY_INBOUND']
                                .label}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-stone-500 font-mono text-[11px]">
                      {u.email ? u.email : <span className="text-stone-400 font-sans">غير محدد</span>}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {customCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                          {customCount} مخصصة
                        </span>
                      ) : (
                        <span className="text-[10px] text-stone-400">افتراضية بحسب الدور</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenCustomPermissions && onOpenCustomPermissions(u)}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-[#58141E] hover:text-white text-stone-700 font-semibold text-[11px] transition-colors"
                          title="تخصيص أو سحب صلاحيات فردية لهذا المستخدم"
                        >
                          تخصيص الصلاحيات
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px] transition-colors"
                          title="تعديل بيانات المستخدم أو إعادة تعيين كلمة المرور"
                        >
                          <Pencil className="w-3.5 h-3.5 inline-block ml-1" />
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleUserStatus(u)}
                          className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition-colors ${
                            u.status === 'active'
                              ? 'bg-orange-50 hover:bg-orange-100 text-orange-800'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                          }`}
                          title={
                            u.status === 'active'
                              ? 'إيقاف الحساب مؤقتاً وإلغاء جلساته'
                              : 'إعادة الحساب للعمل والسماح بالدخول'
                          }
                        >
                          {u.status === 'active' ? (
                            <PauseCircle className="w-3.5 h-3.5 inline-block ml-1" />
                          ) : (
                            <PlayCircle className="w-3.5 h-3.5 inline-block ml-1" />
                          )}
                          {u.status === 'active' ? 'إيقاف مؤقت' : 'إعادة للعمل'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteUser(u)}
                          className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-[11px] transition-colors"
                          title="حذف الحساب نهائياً من قاعدة المستخدمين"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline-block ml-1" />
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit User Modal */}
      {(showAddUserModal || editingUser) && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-stone-200 overflow-hidden text-xs my-6">
            <div className="bg-[#58141E] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingUser ? 'تعديل بيانات الموظف وإعادة تعيين كلمة المرور' : 'إضافة موظف جديد للنظام'}
              </h3>
              <button
                type="button"
                onClick={closeUserModal}
                className="text-white/70 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={editingUser ? handleUpdateUser : handleCreateUser}
              className="p-4 sm:p-5 space-y-3"
            >
              {formError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    اسم الموظف <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="مثال: الأستاذ / محمد القحطاني"
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    اسم المستخدم <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    dir="auto"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="حروف عربية أو إنجليزية أو أرقام أو رموز"
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    {editingUser ? 'كلمة مرور جديدة (اختيارية للتعديل)' : 'كلمة المرور'}{' '}
                    {!editingUser && <span className="text-rose-600">*</span>}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editingUser}
                      dir="auto"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={
                        editingUser ? 'اتركها فارغة للإبقاء على الحالية' : 'تقبل أي طول أو رموز أو حروف'
                      }
                      className="w-full px-3 pl-9 py-2 rounded-lg bg-stone-50 border border-stone-200"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-stone-400 hover:text-stone-600"
                      aria-label="تبديل إظهار كلمة المرور"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    تأكيد كلمة المرور{' '}
                    {(!editingUser || newPassword.length > 0) && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required={!editingUser || newPassword.length > 0}
                    dir="auto"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    نوع الصلاحية <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => handleRoleInputChange(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
                  >
                    <option value="clerk">الموظف (مأمور قيد الوارد)</option>
                    <option value="dept_head">مدير القسم</option>
                    <option value="finance_general_manager">مدير عام الشؤون المالية</option>
                    <option value="prosecution_general_manager">مدير عام إدارة النيابات</option>
                    <option value="attorney_general">النائب العام</option>
                    <option value="admin">مدير النظام</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    القسم <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={newSection}
                    onChange={(e) => handleSectionInputChange(e.target.value as SectionCode)}
                    disabled={
                      newRole === 'admin' ||
                      newRole === 'attorney_general' ||
                      newRole === 'finance_general_manager' ||
                      newRole === 'prosecution_general_manager'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 disabled:opacity-60 font-semibold"
                  >
                    {(Object.keys(SECTION_DEFINITIONS) as SectionCode[]).map((section) => (
                      <option key={section} value={section}>
                        {SECTION_DEFINITIONS[section].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">المسمى الوظيفي</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="مثال: مأمور قيد وتدقيق"
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">حالة الحساب</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as 'active' | 'suspended')}
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
                  >
                    <option value="active">نشط</option>
                    <option value="suspended">موقوف مؤقتاً</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">الإدارة / الشعبة</label>
                  <input
                    type="text"
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    البريد الإلكتروني <span className="text-stone-400 font-normal">(اختياري)</span>
                  </label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="اختياري — name@prosecution.gov"
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 font-mono"
                    dir="ltr"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-stone-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeUserModal}
                  disabled={isSaving}
                  className="px-3 py-2 rounded-lg border border-stone-200 text-stone-600 font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold disabled:opacity-60"
                >
                  {isSaving ? 'جارٍ الحفظ...' : editingUser ? 'حفظ التعديلات' : 'إضافة الموظف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
