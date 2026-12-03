import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Building2, Clock, Download, Landmark, Pencil, Plus, Shield } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { exportToJson } from '../lib/exportUtils.ts';
import { DEFAULT_ROLE_MODULES, seedSchoolResources } from '../lib/seedData.ts';
import {
  CURRICULUM_BOARDS,
  GRADE_RANGE_OPTIONS,
  MEDIUM_OF_INSTRUCTION_OPTIONS,
  SCHOOL_FACILITY_OPTIONS,
  computeDailyTimings,
  formatTime12h,
} from '../lib/schoolConfig.ts';
import {
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';
import { ALL_ROLES, type ModuleKey, type School, type UserRole } from '../types/erp.ts';

const ALL_WORKING_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MODULE_OPTIONS: Array<{ key: ModuleKey; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'super-admin', label: 'Multi-School' },
  { key: 'admissions', label: 'Admissions' },
  { key: 'students', label: 'Students' },
  { key: 'timetable', label: 'Timetable' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'staff-payroll', label: 'Staff & Payroll' },
  { key: 'examinations', label: 'Examinations' },
  { key: 'fees-finance', label: 'Fees & Finance' },
  { key: 'homework-lms', label: 'Homework & LMS' },
  { key: 'transport', label: 'Transport' },
  { key: 'library', label: 'Library' },
  { key: 'parent-portal', label: 'Parent Portal' },
  { key: 'student-portal', label: 'Student Portal' },
  { key: 'ai-intelligence', label: 'AI Intelligence' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'reports', label: 'Reports' },
];

interface SchoolFormState {
  name: string;
  code: string;
  city: string;
  address: string;
  boardSelect: string;
  customBoard: string;
  affiliationNumber: string;
  principalName: string;
  contactEmail: string;
  contactPhone: string;
  mediumOfInstruction: string;
  gradeRange: string;
  facilities: string[];
  plan: School['plan'];
  workingDays: string[];
  periodsPerDay: number;
  periodMinutes: number;
  startTime: string;
  lunchAfterPeriod: number;
  lunchMinutes: number;
  saturdayHalfDay: boolean;
  saturdayPeriods: number;
  bankAccountName: string;
  bankName: string;
  bankBranch: string;
  bankAccountNumber: string;
  bankIfscCode: string;
  upiId: string;
  seedDefaults: boolean;
}

const createEmptySchoolForm = (): SchoolFormState => ({
  name: '',
  code: '',
  city: '',
  address: '',
  boardSelect: 'CBSE (Central Board of Secondary Education)',
  customBoard: '',
  affiliationNumber: '',
  principalName: '',
  contactEmail: '',
  contactPhone: '',
  mediumOfInstruction: 'English',
  gradeRange: 'Grade 1 – Grade 12',
  facilities: ['Science Laboratories', 'Computer Lab', 'Library & Digital Archive'],
  plan: 'Enterprise',
  workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  periodsPerDay: 8,
  periodMinutes: 45,
  startTime: '08:30',
  lunchAfterPeriod: 4,
  lunchMinutes: 45,
  saturdayHalfDay: true,
  saturdayPeriods: 4,
  bankAccountName: '',
  bankName: '',
  bankBranch: '',
  bankAccountNumber: '',
  bankIfscCode: '',
  upiId: '',
  seedDefaults: true,
});

function maskAccountNumber(acct?: string): string {
  const clean = (acct || '').trim();
  if (!clean) return 'Not configured';
  if (clean.length <= 4) return clean;
  return `••••${clean.slice(-4)}`;
}

export const SuperAdminModule: React.FC = () => {
  const {
    user,
    schools,
    activeSchool,
    activeSchoolId,
    setActiveSchoolId,
    academicYears,
    rolePermissions,
    auditLogs,
    students,
    staff,
    admissions,
    timetables,
    feePayments,
    createRecord,
    logAudit,
  } = useErp();

  const [tab, setTab] = useState<'schools' | 'rbac' | 'calendar' | 'audit'>('schools');
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [schoolForm, setSchoolForm] = useState<SchoolFormState>(createEmptySchoolForm);
  const [yearModal, setYearModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [newYear, setNewYear] = useState({
    name: '2027–2028 Academic Session',
    activeTerm: 'Term 1 — Autumn',
    startDate: '2027-08-23',
    endDate: '2028-06-10',
  });

  const computedFormTimings = useMemo(
    () =>
      computeDailyTimings({
        startTime: schoolForm.startTime,
        periodsPerDay: schoolForm.periodsPerDay,
        periodMinutes: schoolForm.periodMinutes,
        lunchAfterPeriod: schoolForm.lunchAfterPeriod,
        lunchMinutes: schoolForm.lunchMinutes,
      }),
    [
      schoolForm.startTime,
      schoolForm.periodsPerDay,
      schoolForm.periodMinutes,
      schoolForm.lunchAfterPeriod,
      schoolForm.lunchMinutes,
    ]
  );

  const openCreateSchoolModal = () => {
    setEditingSchool(null);
    setSchoolForm(createEmptySchoolForm());
    setSchoolModalOpen(true);
  };

  const openEditSchoolModal = (sch: School) => {
    const existingBoard = sch.board || 'State Board';
    const isKnownBoard = (CURRICULUM_BOARDS as readonly string[]).includes(existingBoard);
    setEditingSchool(sch);
    setSchoolForm({
      name: sch.name || '',
      code: sch.code || '',
      city: sch.city || '',
      address: sch.address || '',
      boardSelect: isKnownBoard ? existingBoard : 'Other (Custom Board)',
      customBoard: isKnownBoard ? '' : existingBoard,
      affiliationNumber: sch.affiliationNumber || '',
      principalName: sch.principalName || '',
      contactEmail: sch.contactEmail || '',
      contactPhone: sch.contactPhone || '',
      mediumOfInstruction: sch.mediumOfInstruction || 'English',
      gradeRange: sch.gradeRange || 'Grade 1 – Grade 12',
      facilities: sch.facilities || ['Science Laboratories', 'Computer Lab', 'Library & Digital Archive'],
      plan: sch.plan || 'Enterprise',
      workingDays: sch.workingDays?.length ? sch.workingDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      periodsPerDay: sch.periodsPerDay || 8,
      periodMinutes: sch.periodMinutes || 45,
      startTime: sch.startTime || '08:30',
      lunchAfterPeriod: sch.lunchAfterPeriod || 4,
      lunchMinutes: sch.lunchMinutes || 45,
      saturdayHalfDay: sch.saturdayHalfDay ?? true,
      saturdayPeriods: sch.saturdayPeriods ?? sch.lunchAfterPeriod ?? 4,
      bankAccountName: sch.bankAccountName || '',
      bankName: sch.bankName || '',
      bankBranch: sch.bankBranch || '',
      bankAccountNumber: sch.bankAccountNumber || '',
      bankIfscCode: sch.bankIfscCode || '',
      upiId: sch.upiId || '',
      seedDefaults: false,
    });
    setSchoolModalOpen(true);
  };

  const toggleFormDay = (day: string) => {
    setSchoolForm((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.length > 1
          ? prev.workingDays.filter((d) => d !== day)
          : prev.workingDays
        : [...prev.workingDays, day],
    }));
  };

  const toggleFormFacility = (facility: string) => {
    setSchoolForm((prev) => ({
      ...prev,
      facilities: prev.facilities.includes(facility)
        ? prev.facilities.filter((f) => f !== facility)
        : [...prev.facilities, facility],
    }));
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !schoolForm.name.trim() || !schoolForm.code.trim()) return;
    setSaving(true);
    try {
      const resolvedBoard =
        schoolForm.boardSelect === 'Other (Custom Board)'
          ? (schoolForm.customBoard.trim() || 'State Board').slice(0, 80)
          : schoolForm.boardSelect.slice(0, 80);

      const safePeriods = Math.max(4, Math.min(12, Math.round(Number(schoolForm.periodsPerDay) || 8)));
      const safePeriodMins = Math.max(15, Math.min(120, Math.round(Number(schoolForm.periodMinutes) || 45)));
      const safeLunchAfter = Math.max(1, Math.min(safePeriods - 1, Math.round(Number(schoolForm.lunchAfterPeriod) || 4)));
      const safeLunchMins = Math.max(10, Math.min(90, Math.round(Number(schoolForm.lunchMinutes) || 45)));
      const safeSatPeriods = Math.max(1, Math.min(safePeriods, Math.round(Number(schoolForm.saturdayPeriods) || safeLunchAfter)));
      const timings = computeDailyTimings({
        startTime: schoolForm.startTime,
        periodsPerDay: safePeriods,
        periodMinutes: safePeriodMins,
        lunchAfterPeriod: safeLunchAfter,
        lunchMinutes: safeLunchMins,
      });

      const mutablePayload = {
        name: schoolForm.name.trim().slice(0, 150),
        code: schoolForm.code.trim().toUpperCase().slice(0, 32),
        city: schoolForm.city.trim().slice(0, 100),
        address: schoolForm.address.trim().slice(0, 300),
        board: resolvedBoard,
        affiliationNumber: schoolForm.affiliationNumber.trim().slice(0, 60),
        principalName: schoolForm.principalName.trim().slice(0, 120),
        contactEmail: schoolForm.contactEmail.trim().slice(0, 150),
        contactPhone: schoolForm.contactPhone.trim().slice(0, 40),
        mediumOfInstruction: schoolForm.mediumOfInstruction.slice(0, 60),
        gradeRange: schoolForm.gradeRange.slice(0, 60),
        facilities: schoolForm.facilities.slice(0, 15),
        plan: schoolForm.plan,
        workingDays: schoolForm.workingDays.slice(0, 7),
        periodsPerDay: safePeriods,
        periodMinutes: safePeriodMins,
        startTime: (schoolForm.startTime || '08:30').slice(0, 10),
        endTime: timings.computedEndTime.slice(0, 10),
        lunchAfterPeriod: safeLunchAfter,
        lunchMinutes: safeLunchMins,
        saturdayHalfDay: Boolean(schoolForm.saturdayHalfDay),
        saturdayPeriods: safeSatPeriods,
        bankAccountName: schoolForm.bankAccountName.trim().slice(0, 120),
        bankName: schoolForm.bankName.trim().slice(0, 120),
        bankBranch: schoolForm.bankBranch.trim().slice(0, 120),
        bankAccountNumber: schoolForm.bankAccountNumber.trim().slice(0, 40),
        bankIfscCode: schoolForm.bankIfscCode.trim().toUpperCase().slice(0, 32),
        upiId: schoolForm.upiId.trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      };

      if (editingSchool) {
        await updateDoc(doc(db, 'schools', editingSchool.id), mutablePayload);
        await logAudit(
          'SCHOOL_UPDATED',
          'Super Admin',
          `Updated ${mutablePayload.name} (${mutablePayload.board}) timings and banking configuration.`
        );
      } else {
        const id = `sch_${user.uid.slice(0, 6)}_${Date.now().toString(36)}`;
        await setDoc(doc(db, 'schools', id), {
          id,
          ...mutablePayload,
          status: 'Active',
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
        });
        if (schoolForm.seedDefaults) {
          await seedSchoolResources(id, user.uid, user.displayName || 'Campus Director');
        }
        setActiveSchoolId(id);
      }

      setSchoolModalOpen(false);
      setEditingSchool(null);
      setSchoolForm(createEmptySchoolForm());
    } catch (err) {
      handleFirestoreError(
        err,
        editingSchool ? OperationType.UPDATE : OperationType.CREATE,
        editingSchool ? `schools/${editingSchool.id}` : 'schools'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSchoolStatus = async (school: School, nextStatus: School['status']) => {
    try {
      await updateDoc(doc(db, 'schools', school.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAudit('SCHOOL_STATUS_UPDATED', 'Super Admin', `${school.name} set to ${nextStatus}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `schools/${school.id}`);
    }
  };

  const handleCreateAcademicYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createRecord('academicYears', {
        ...newYear,
        isCurrent: true,
        createdAt: serverTimestamp(),
      });
      await logAudit('ACADEMIC_YEAR_CREATED', 'Super Admin', `Added ${newYear.name}`);
      setYearModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePermission = async (role: UserRole, modKey: ModuleKey) => {
    if (!user || !activeSchoolId) return;
    const roleId = role.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const existing = rolePermissions.find((rp) => rp.role === role);
    const currentMods = existing ? existing.allowedModules : DEFAULT_ROLE_MODULES[role].modules;
    const nextMods = currentMods.includes(modKey)
      ? currentMods.filter((m) => m !== modKey)
      : [...currentMods, modKey];

    const payload = {
      schoolId: activeSchoolId,
      tenantOwnerUid: activeSchool?.ownerUid || user.uid,
      role,
      allowedModules: nextMods,
      canEdit: existing ? existing.canEdit : DEFAULT_ROLE_MODULES[role].canEdit,
      canExport: existing ? existing.canExport : DEFAULT_ROLE_MODULES[role].canExport,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'schools', activeSchoolId, 'rolePermissions', roleId), payload);
    await logAudit('RBAC_UPDATED', 'Super Admin', `Updated ${role} module access (${modKey})`);
  };

  const handleFullBackup = () => {
    exportToJson(`academia-nova-backup-${activeSchool?.code || 'tenant'}-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      school: activeSchool,
      academicYears,
      students,
      staff,
      admissions,
      timetables,
      feePayments,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Multi-School Governance & RBAC"
        subtitle="Manage tenant schools, curriculum boards, combined daily timings, banking details, role permissions, backups, and security audit logs."
        actions={
          <>
            <button type="button" onClick={handleFullBackup} className={btnSecondaryCls}>
              <Download className="w-3.5 h-3.5" />
              Database Backup (JSON)
            </button>
            <button type="button" onClick={openCreateSchoolModal} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              New School Tenant
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            ['schools', 'Schools & Plans'],
            ['rbac', 'Role Permissions Matrix'],
            ['calendar', 'Academic Years'],
            ['audit', 'Audit Logs'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === key
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'schools' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">School & Code</th>
                  <th className="px-4 py-3 font-medium">Board & Affiliation</th>
                  <th className="px-4 py-3 font-medium">Combined Timings</th>
                  <th className="px-4 py-3 font-medium">Bank Account</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {schools.map((sch) => {
                  const timings = computeDailyTimings({
                    startTime: sch.startTime || '08:30',
                    periodsPerDay: sch.periodsPerDay || 8,
                    periodMinutes: sch.periodMinutes || 45,
                    lunchAfterPeriod: sch.lunchAfterPeriod || 4,
                    lunchMinutes: sch.lunchMinutes || 45,
                  });
                  return (
                    <tr key={sch.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{sch.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {sch.code} · {sch.city || 'Campus'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{sch.board || 'State Board'}</div>
                        <div className="text-[11px] text-slate-500">
                          {sch.affiliationNumber || sch.gradeRange || 'Standard Affiliation'}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-400">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {formatTime12h(sch.startTime || '08:30')} – {formatTime12h(sch.endTime || timings.computedEndTime)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {sch.periodsPerDay} periods ({sch.periodMinutes}m) · Lunch after P{sch.lunchAfterPeriod || 4}
                          {sch.workingDays?.some((d) => d.toLowerCase() === 'sat') && (sch.saturdayHalfDay ?? true)
                            ? ` · Sat Half Day (P1–P${Math.min(sch.periodsPerDay || 8, sch.saturdayPeriods || sch.lunchAfterPeriod || 4)})`
                            : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {sch.bankName ? (
                          <>
                            <div className="font-medium text-slate-800 dark:text-slate-200">{sch.bankName}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {maskAccountNumber(sch.bankAccountNumber)} {sch.bankIfscCode ? `· ${sch.bankIfscCode}` : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">Pending Bank Setup</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium">{sch.plan}</td>
                      <td className="px-4 py-3">
                        <StatusLabel status={sch.status} />
                      </td>
                      <td className="px-4 py-3 text-right space-x-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setActiveSchoolId(sch.id)}
                          className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {sch.id === activeSchoolId ? 'Active' : 'Switch'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditSchoolModal(sch)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateSchoolStatus(sch, sch.status === 'Active' ? 'Suspended' : 'Active')
                          }
                          className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                        >
                          {sch.status === 'Active' ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Configurable 11-Role Access Matrix</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2.5 font-medium sticky left-0 bg-slate-50 dark:bg-slate-950">Role</th>
                  {MODULE_OPTIONS.map((m) => (
                    <th key={m.key} className="px-2 py-2.5 font-medium text-center whitespace-nowrap">
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ALL_ROLES.map((role) => {
                  const cfg = rolePermissions.find((rp) => rp.role === role);
                  const mods = cfg ? cfg.allowedModules : DEFAULT_ROLE_MODULES[role].modules;
                  return (
                    <tr key={role} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap sticky left-0 bg-white dark:bg-slate-900">
                        {role}
                      </td>
                      {MODULE_OPTIONS.map((m) => {
                        const checked = mods.includes(m.key);
                        return (
                          <td key={m.key} className="px-2 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleTogglePermission(role, m.key)}
                              aria-label={`${role} access to ${m.label}`}
                              className="w-3.5 h-3.5 accent-blue-700 cursor-pointer"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'calendar' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Academic Years & Terms</h2>
            <button type="button" onClick={() => setYearModal(true)} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Session
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {academicYears.map((y) => (
              <div key={y.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{y.name}</div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {y.activeTerm} · {y.startDate} to {y.endDate}
                  </div>
                </div>
                <StatusLabel status={y.isCurrent ? 'Active' : 'Archived'} tone={y.isCurrent ? 'success' : 'neutral'} />
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Module</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-mono font-medium">{log.action}</td>
                  <td className="px-4 py-3">{log.module}</td>
                  <td className="px-4 py-3">{log.actorName}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={schoolModalOpen}
        onClose={() => {
          setSchoolModalOpen(false);
          setEditingSchool(null);
        }}
        title={editingSchool ? 'Edit School Profile, Timings & Bank Details' : 'Provision New School Tenant'}
        subtitle="Configure curriculum board affiliation, combined Morning & Afternoon school timings, institutional contact requirements, and banking accounts."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSaveSchool} className="space-y-6">
          {/* 1. Identity & Curriculum Board */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Building2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              1. School Identity & Curriculum Board
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">School Name *</label>
                <input
                  required
                  value={schoolForm.name}
                  onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
                  placeholder="e.g., Academia Nova — South Campus"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">School Code *</label>
                <input
                  required
                  value={schoolForm.code}
                  onChange={(e) => setSchoolForm({ ...schoolForm, code: e.target.value })}
                  placeholder="AN-SOUTH"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Curriculum Board *</label>
                <select
                  value={schoolForm.boardSelect}
                  onChange={(e) => setSchoolForm({ ...schoolForm, boardSelect: e.target.value })}
                  className={inputCls}
                >
                  {CURRICULUM_BOARDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Affiliation / UDISE / Registration No.</label>
                <input
                  value={schoolForm.affiliationNumber}
                  onChange={(e) => setSchoolForm({ ...schoolForm, affiliationNumber: e.target.value })}
                  placeholder="e.g., CBSE-2130492 or STATE-8841"
                  className={inputCls}
                />
              </div>
            </div>

            {schoolForm.boardSelect === 'Other (Custom Board)' && (
              <div>
                <label className="block text-xs font-medium mb-1">Specify Custom Curriculum Board *</label>
                <input
                  required
                  value={schoolForm.customBoard}
                  onChange={(e) => setSchoolForm({ ...schoolForm, customBoard: e.target.value })}
                  placeholder="Enter board or accreditation name"
                  className={inputCls}
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Medium of Instruction</label>
                <select
                  value={schoolForm.mediumOfInstruction}
                  onChange={(e) => setSchoolForm({ ...schoolForm, mediumOfInstruction: e.target.value })}
                  className={inputCls}
                >
                  {MEDIUM_OF_INSTRUCTION_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Grades Offered</label>
                <select
                  value={schoolForm.gradeRange}
                  onChange={(e) => setSchoolForm({ ...schoolForm, gradeRange: e.target.value })}
                  className={inputCls}
                >
                  {GRADE_RANGE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Subscription Plan</label>
                <select
                  value={schoolForm.plan}
                  onChange={(e) => setSchoolForm({ ...schoolForm, plan: e.target.value as School['plan'] })}
                  className={inputCls}
                >
                  <option value="Starter">Starter</option>
                  <option value="Enterprise">Enterprise</option>
                  <option value="District">District</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Combined Morning & Afternoon Timings */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Clock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                2. Combined School Timings (Morning + Afternoon)
              </div>
              <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 tabular-nums">
                Full Day: {formatTime12h(schoolForm.startTime)} – {formatTime12h(computedFormTimings.computedEndTime)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={schoolForm.startTime}
                  onChange={(e) => setSchoolForm({ ...schoolForm, startTime: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Total Periods/Day</label>
                <input
                  type="number"
                  min={4}
                  max={12}
                  value={schoolForm.periodsPerDay}
                  onChange={(e) => {
                    const nextP = Math.max(4, Math.min(12, Number(e.target.value) || 8));
                    setSchoolForm((prev) => ({
                      ...prev,
                      periodsPerDay: nextP,
                      lunchAfterPeriod: Math.min(prev.lunchAfterPeriod, nextP - 1),
                    }));
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Period Mins</label>
                <input
                  type="number"
                  min={15}
                  max={120}
                  value={schoolForm.periodMinutes}
                  onChange={(e) => setSchoolForm({ ...schoolForm, periodMinutes: Number(e.target.value) || 45 })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Lunch After Period</label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, schoolForm.periodsPerDay - 1)}
                  value={schoolForm.lunchAfterPeriod}
                  onChange={(e) => setSchoolForm({ ...schoolForm, lunchAfterPeriod: Number(e.target.value) || 4 })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Lunch Mins</label>
                <input
                  type="number"
                  min={10}
                  max={90}
                  value={schoolForm.lunchMinutes}
                  onChange={(e) => setSchoolForm({ ...schoolForm, lunchMinutes: Number(e.target.value) || 45 })}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
              <span>
                <strong>Morning Session (P1–P{schoolForm.lunchAfterPeriod}):</strong>{' '}
                {formatTime12h(schoolForm.startTime)} – {formatTime12h(computedFormTimings.morningEnd)}
              </span>
              <span>
                <strong>Lunch Break:</strong> {formatTime12h(computedFormTimings.lunchStart)} –{' '}
                {formatTime12h(computedFormTimings.lunchEnd)}
              </span>
              <span>
                <strong>Afternoon Session (P{schoolForm.lunchAfterPeriod + 1}–P{schoolForm.periodsPerDay}):</strong>{' '}
                {formatTime12h(computedFormTimings.afternoonStart)} – {formatTime12h(computedFormTimings.computedEndTime)}
              </span>
              {schoolForm.workingDays.includes('Sat') && schoolForm.saturdayHalfDay && (
                <span>
                  <strong>Saturday Half Day (P1–P{Math.min(schoolForm.periodsPerDay, schoolForm.saturdayPeriods)}):</strong>{' '}
                  {formatTime12h(schoolForm.startTime)} –{' '}
                  {formatTime12h(
                    computedFormTimings.periods[Math.min(schoolForm.periodsPerDay, schoolForm.saturdayPeriods) - 1]?.end ||
                      computedFormTimings.morningEnd
                  )}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium mb-1.5">Working Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WORKING_DAYS.map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleFormDay(day)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                        schoolForm.workingDays.includes(day)
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={schoolForm.saturdayHalfDay}
                    onChange={(e) => setSchoolForm({ ...schoolForm, saturdayHalfDay: e.target.checked })}
                    className="accent-blue-700"
                  />
                  Saturday Half Day (Morning only)
                </label>
                {schoolForm.saturdayHalfDay && (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <span className="text-[11px] text-slate-500">Sat Periods:</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.min(8, schoolForm.periodsPerDay)}
                      value={schoolForm.saturdayPeriods}
                      onChange={(e) =>
                        setSchoolForm({
                          ...schoolForm,
                          saturdayPeriods: Math.max(1, Math.min(8, Number(e.target.value) || 4)),
                        })
                      }
                      className="w-16 px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3. Leadership & Campus Contact */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              3. Administration, Contact & Facilities Requirements
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Principal / Director Name</label>
                <input
                  value={schoolForm.principalName}
                  onChange={(e) => setSchoolForm({ ...schoolForm, principalName: e.target.value })}
                  placeholder="Dr. Kavita Rao"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Official Email</label>
                <input
                  type="email"
                  value={schoolForm.contactEmail}
                  onChange={(e) => setSchoolForm({ ...schoolForm, contactEmail: e.target.value })}
                  placeholder="office@school.edu"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Contact Phone</label>
                <input
                  value={schoolForm.contactPhone}
                  onChange={(e) => setSchoolForm({ ...schoolForm, contactPhone: e.target.value })}
                  placeholder="+91 98450 12345"
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">City / State</label>
                <input
                  value={schoolForm.city}
                  onChange={(e) => setSchoolForm({ ...schoolForm, city: e.target.value })}
                  placeholder="Bengaluru, KA"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Full Campus Address</label>
                <input
                  value={schoolForm.address}
                  onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
                  placeholder="Street, District, Postal Code"
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Required Infrastructure & Compliance Modules</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {SCHOOL_FACILITY_OPTIONS.map((fac) => (
                  <label key={fac} className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={schoolForm.facilities.includes(fac)}
                      onChange={() => toggleFormFacility(fac)}
                      className="accent-blue-700"
                    />
                    <span className="truncate">{fac}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* 4. Bank Details */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Landmark className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              4. Institutional Bank Details (Fee Receipts & Payroll)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Account Holder / Trust Name *</label>
                <input
                  required
                  value={schoolForm.bankAccountName}
                  onChange={(e) => setSchoolForm({ ...schoolForm, bankAccountName: e.target.value })}
                  placeholder="e.g., Nova Education Society"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Bank Name *</label>
                <input
                  required
                  value={schoolForm.bankName}
                  onChange={(e) => setSchoolForm({ ...schoolForm, bankName: e.target.value })}
                  placeholder="e.g., State Bank of India / HDFC"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Branch Name</label>
                <input
                  value={schoolForm.bankBranch}
                  onChange={(e) => setSchoolForm({ ...schoolForm, bankBranch: e.target.value })}
                  placeholder="e.g., MG Road Main Branch"
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Account Number *</label>
                <input
                  required
                  value={schoolForm.bankAccountNumber}
                  onChange={(e) => setSchoolForm({ ...schoolForm, bankAccountNumber: e.target.value })}
                  placeholder="e.g., 309281746502"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">IFSC / SWIFT / Routing Code *</label>
                <input
                  required
                  value={schoolForm.bankIfscCode}
                  onChange={(e) => setSchoolForm({ ...schoolForm, bankIfscCode: e.target.value })}
                  placeholder="e.g., SBIN0004120"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">UPI ID / Collection Handle (Optional)</label>
                <input
                  value={schoolForm.upiId}
                  onChange={(e) => setSchoolForm({ ...schoolForm, upiId: e.target.value })}
                  placeholder="schoolfees@sbi"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {!editingSchool && (
            <label className="flex items-center gap-2 pt-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={schoolForm.seedDefaults}
                onChange={(e) => setSchoolForm({ ...schoolForm, seedDefaults: e.target.checked })}
                className="accent-blue-700"
              />
              Auto-provision Grades 1–12 classes, curriculum subjects, rooms & teaching staff for this campus
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setSchoolModalOpen(false);
                setEditingSchool(null);
              }}
              className={btnSecondaryCls}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editingSchool ? 'Save School Configuration' : 'Provision School'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={yearModal} onClose={() => setYearModal(false)} title="Create Academic Session">
        <form onSubmit={handleCreateAcademicYear} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Session Name</label>
            <input
              required
              value={newYear.name}
              onChange={(e) => setNewYear({ ...newYear, name: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Active Term</label>
            <input
              required
              value={newYear.activeTerm}
              onChange={(e) => setNewYear({ ...newYear, activeTerm: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                required
                value={newYear.startDate}
                onChange={(e) => setNewYear({ ...newYear, startDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Date</label>
              <input
                type="date"
                required
                value={newYear.endDate}
                onChange={(e) => setNewYear({ ...newYear, endDate: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setYearModal(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              Save Session
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
