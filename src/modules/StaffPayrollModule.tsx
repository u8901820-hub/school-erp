import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { DollarSign, Eye, Landmark, Plus, Printer } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { printDocument } from '../lib/exportUtils.ts';
import {
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';
import type { PayrollRecord } from '../types/erp.ts';

type PreviewablePayslip = Omit<PayrollRecord, 'status'> & { status: PayrollRecord['status'] | 'Preview' };

function maskAccountNumber(acct?: string): string {
  const clean = (acct || '').trim();
  if (!clean) return 'Not configured';
  if (clean.length <= 4) return clean;
  return `••••${clean.slice(-4)}`;
}

export const StaffPayrollModule: React.FC = () => {
  const { user, activeSchool, staff, payroll, timetables, createRecord, logAudit } = useErp();
  const [tab, setTab] = useState<'directory' | 'payroll'>('directory');
  const [modalOpen, setModalOpen] = useState(false);
  const [payMonth, setPayMonth] = useState('2026-12');
  const [previewPayslip, setPreviewPayslip] = useState<PreviewablePayslip | null>(null);
  const [batchPreviewOpen, setBatchPreviewOpen] = useState(false);
  const [processing, setProcessing] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    role: 'Teacher',
    department: 'Mathematics',
    subjects: 'Mathematics',
    maxWeeklyPeriods: 24,
    baseSalary: 5400,
  });

  const workloadMap = useMemo(() => {
    const counts = new Map<string, number>();
    const slots = timetables[0]?.slots ?? [];
    slots.forEach((s) => counts.set(s.teacherId, (counts.get(s.teacherId) ?? 0) + 1));
    return counts;
  }, [timetables]);

  const monthBatchPreview = useMemo<PreviewablePayslip[]>(() => {
    const existingForMonth = payroll.filter((p) => p.month === payMonth);
    if (existingForMonth.length > 0) {
      return existingForMonth;
    }
    return staff
      .filter((s) => s.status === 'Active')
      .map((member) => {
        const allowances = Math.round(member.baseSalary * 0.08);
        const deductions = Math.round(member.baseSalary * 0.06);
        const netPay = member.baseSalary + allowances - deductions;
        return {
          id: `draft_${member.id}_${payMonth}`,
          schoolId: member.schoolId,
          tenantOwnerUid: member.tenantOwnerUid,
          payslipNumber: `PSL-${payMonth}-${member.employeeCode}`,
          staffId: member.id,
          staffName: member.fullName,
          month: payMonth,
          baseSalary: member.baseSalary,
          allowances,
          deductions,
          netPay,
          status: 'Preview',
        };
      });
  }, [payroll, staff, payMonth]);

  const batchTotals = useMemo(() => {
    return monthBatchPreview.reduce(
      (acc, p) => {
        acc.base += p.baseSalary;
        acc.allowances += p.allowances;
        acc.deductions += p.deductions;
        acc.net += p.netPay;
        return acc;
      },
      { base: 0, allowances: 0, deductions: 0, net: 0 }
    );
  }, [monthBatchPreview]);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const employeeCode = `EMP-${100 + staff.length + 1}`;
    await createRecord('staff', {
      employeeCode,
      fullName: form.fullName.trim(),
      role: form.role,
      department: form.department.trim(),
      subjects: form.subjects
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      maxWeeklyPeriods: Math.round(Number(form.maxWeeklyPeriods) || 0),
      baseSalary: Number(form.baseSalary) || 0,
      leaveBalance: 15,
      status: 'Active',
      staffUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('STAFF_REGISTERED', 'Staff & Payroll', `Added ${form.fullName} (${employeeCode})`);
    setModalOpen(false);
    setForm({ fullName: '', role: 'Teacher', department: 'Mathematics', subjects: 'Mathematics', maxWeeklyPeriods: 24, baseSalary: 5400 });
  };

  const handleRunPayroll = async () => {
    setProcessing(true);
    try {
      for (const member of staff.filter((s) => s.status === 'Active')) {
        const exists = payroll.some((p) => p.staffId === member.id && p.month === payMonth);
        if (exists) continue;
        const allowances = Math.round(member.baseSalary * 0.08);
        const deductions = Math.round(member.baseSalary * 0.06);
        const netPay = member.baseSalary + allowances - deductions;
        const payslipNumber = `PSL-${payMonth}-${member.employeeCode}`;
        await createRecord('payroll', {
          payslipNumber,
          staffId: member.id,
          staffName: member.fullName,
          month: payMonth,
          baseSalary: member.baseSalary,
          allowances,
          deductions,
          netPay,
          status: 'Paid',
          createdAt: serverTimestamp(),
        });
      }
      await logAudit('PAYROLL_PROCESSED', 'Staff & Payroll', `Processed monthly payroll batch for ${payMonth}`);
      setTab('payroll');
      setBatchPreviewOpen(false);
    } finally {
      setProcessing(false);
    }
  };

  const handlePrintPayslip = (p: PreviewablePayslip) => {
    const member = staff.find((s) => s.id === p.staffId);
    const bankLine = activeSchool?.bankName
      ? `${activeSchool.bankName} (${maskAccountNumber(activeSchool.bankAccountNumber)}${activeSchool.bankIfscCode ? ` · ${activeSchool.bankIfscCode}` : ''})`
      : 'Institutional Treasury Account';
    printDocument(
      `Payslip ${p.payslipNumber}`,
      `
      <h1>${activeSchool?.name || 'Academia Nova'} — Monthly Payslip</h1>
      <p class="meta">Payslip #: ${p.payslipNumber} · Pay Period: ${p.month} · Status: ${p.status}</p>
      <div class="card">
        <p><strong>Employee:</strong> ${p.staffName}${member ? ` (${member.employeeCode})` : ''}</p>
        ${member ? `<p><strong>Role & Department:</strong> ${member.role} · ${member.department}</p>` : ''}
        <p><strong>Disbursement Bank:</strong> ${bankLine}</p>
        <table>
          <thead><tr><th>Component</th><th>Amount</th></tr></thead>
          <tbody>
            <tr><td>Base Salary</td><td>$${p.baseSalary.toLocaleString()}</td></tr>
            <tr><td>Allowances (8%)</td><td>+$${p.allowances.toLocaleString()}</td></tr>
            <tr><td>Gross Earnings</td><td>$${(p.baseSalary + p.allowances).toLocaleString()}</td></tr>
            <tr><td>Tax & Deductions (6%)</td><td>-$${p.deductions.toLocaleString()}</td></tr>
            <tr><td><strong>Net Payout</strong></td><td><strong>$${p.netPay.toLocaleString()}</strong></td></tr>
          </tbody>
        </table>
      </div>
      `
    );
  };

  const previewMember = previewPayslip ? staff.find((s) => s.id === previewPayslip.staffId) : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teacher, Staff & Payroll Management"
        subtitle="Manage faculty profiles, subject allocation, weekly workload limits, payroll previews, and monthly payslips."
        actions={
          <>
            <button type="button" onClick={() => setBatchPreviewOpen(true)} className={btnSecondaryCls}>
              <Eye className="w-3.5 h-3.5" />
              Preview Payroll ({payMonth})
            </button>
            <button type="button" onClick={handleRunPayroll} disabled={processing} className={btnSecondaryCls}>
              <DollarSign className="w-3.5 h-3.5" />
              {processing ? 'Processing...' : `Run Payroll (${payMonth})`}
            </button>
            <button type="button" onClick={() => setModalOpen(true)} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Register Staff
            </button>
          </>
        }
      />

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'directory' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Faculty & Workload
          </button>
          <button
            type="button"
            onClick={() => setTab('payroll')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'payroll' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Payroll & Payslips ({payroll.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setBatchPreviewOpen(true)}
            className={btnSecondaryCls}
          >
            <Eye className="w-3.5 h-3.5" />
            Preview Payslips Batch
          </button>
          <input
            type="month"
            value={payMonth}
            onChange={(e) => setPayMonth(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>
      </div>

      {tab === 'directory' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Staff Member</th>
                  <th className="px-4 py-3 font-medium">Role & Dept</th>
                  <th className="px-4 py-3 font-medium">Subjects</th>
                  <th className="px-4 py-3 font-medium">Weekly Workload</th>
                  <th className="px-4 py-3 font-medium text-right">Base Salary</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {staff.map((st) => {
                  const assigned = workloadMap.get(st.id) ?? 0;
                  return (
                    <tr key={st.id}>
                      <td className="px-4 py-3 font-mono">{st.employeeCode}</td>
                      <td className="px-4 py-3 font-medium flex items-center gap-2.5">
                        <img
                          src="/src/assets/images/avatar_teacher_portrait_1796296288361.jpg"
                          alt={st.fullName}
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <span>{st.fullName}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {st.role} · {st.department}
                      </td>
                      <td className="px-4 py-3">{st.subjects.length ? st.subjects.join(', ') : 'Non-Teaching'}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {assigned} / {st.maxWeeklyPeriods} periods
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        ${st.baseSalary.toLocaleString()}
                      </td>
                      <td className="px-4 py-3"><StatusLabel status={st.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Payslip #</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Month</th>
                  <th className="px-4 py-3 font-medium text-right">Base</th>
                  <th className="px-4 py-3 font-medium text-right">Net Pay</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Payslip Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payroll.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500 space-y-2">
                      <div>No finalized payslips for this campus yet. Click &ldquo;Preview Payroll&rdquo; to inspect draft payslips or &ldquo;Run Payroll&rdquo; to issue them.</div>
                    </td>
                  </tr>
                ) : (
                  payroll.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono">{p.payslipNumber}</td>
                      <td className="px-4 py-3 font-medium">{p.staffName}</td>
                      <td className="px-4 py-3 tabular-nums">{p.month}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">${p.baseSalary.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">${p.netPay.toLocaleString()}</td>
                      <td className="px-4 py-3"><StatusLabel status={p.status} /></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => setPreviewPayslip(p)}
                          className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 font-medium hover:underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintPayslip(p)}
                          className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print Payslip
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Monthly Payroll Batch Preview Modal */}
      <Modal
        open={batchPreviewOpen}
        onClose={() => setBatchPreviewOpen(false)}
        title={`Payroll Batch Preview — ${payMonth}`}
        subtitle={`${activeSchool?.name || 'Academia Nova'} · ${monthBatchPreview.length} active staff members`}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Total Base</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums">${batchTotals.base.toLocaleString()}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Allowances (+8%)</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                +${batchTotals.allowances.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Deductions (-6%)</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-red-700 dark:text-red-400">
                -${batchTotals.deductions.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
              <div className="text-blue-700 dark:text-blue-400 font-medium">Total Net Payout</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-blue-800 dark:text-blue-300">
                ${batchTotals.net.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
            <Landmark className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>
              <strong>Disbursement Account:</strong>{' '}
              {activeSchool?.bankName
                ? `${activeSchool.bankName} · ${maskAccountNumber(activeSchool.bankAccountNumber)} · ${activeSchool.bankIfscCode || ''}`
                : 'Not configured (set in Multi-School Governance)'}
            </span>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 sticky top-0">
                <tr>
                  <th className="px-3 py-2 font-medium">Payslip #</th>
                  <th className="px-3 py-2 font-medium">Employee</th>
                  <th className="px-3 py-2 font-medium text-right">Base</th>
                  <th className="px-3 py-2 font-medium text-right">Net Pay</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium text-right">Payslip</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monthBatchPreview.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2 font-mono">{item.payslipNumber}</td>
                    <td className="px-3 py-2 font-medium">{item.staffName}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">${item.baseSalary.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">${item.netPay.toLocaleString()}</td>
                    <td className="px-3 py-2">
                      <StatusLabel status={item.status} tone={item.status === 'Preview' ? 'info' : undefined} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setPreviewPayslip(item)}
                        className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview Slip
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setBatchPreviewOpen(false)} className={btnSecondaryCls}>
              Close
            </button>
            {monthBatchPreview.some((m) => m.status === 'Preview') && (
              <button type="button" onClick={handleRunPayroll} disabled={processing} className={btnPrimaryCls}>
                <DollarSign className="w-3.5 h-3.5" />
                {processing ? 'Processing...' : `Confirm & Issue Payroll (${payMonth})`}
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* Individual Formatted Payslip Preview Modal */}
      <Modal
        open={!!previewPayslip}
        onClose={() => setPreviewPayslip(null)}
        title="Payslip Preview"
        subtitle={previewPayslip ? `${previewPayslip.payslipNumber} · Pay Period ${previewPayslip.month}` : undefined}
      >
        {previewPayslip && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeSchool?.name || 'Academia Nova'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {activeSchool?.board || 'Curriculum Institution'} · {activeSchool?.city || 'Campus'}
                  </div>
                </div>
                <StatusLabel status={previewPayslip.status} tone={previewPayslip.status === 'Preview' ? 'info' : undefined} />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500">Employee:</span>{' '}
                  <strong className="text-slate-900 dark:text-slate-100">{previewPayslip.staffName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Code:</span>{' '}
                  <span className="font-mono">{previewMember?.employeeCode || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Role & Dept:</span>{' '}
                  <span>{previewMember ? `${previewMember.role} · ${previewMember.department}` : 'Faculty / Staff'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Pay Month:</span>{' '}
                  <span className="font-mono">{previewPayslip.month}</span>
                </div>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Salary Component</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="px-4 py-2.5">Basic Salary</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      ${previewPayslip.baseSalary.toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5">Allowances (HRA / Academic 8%)</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      +${previewPayslip.allowances.toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium">Gross Earnings</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                      ${(previewPayslip.baseSalary + previewPayslip.allowances).toLocaleString()}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5">Tax & Provident Deductions (6%)</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                      -${previewPayslip.deductions.toLocaleString()}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-950 font-semibold">
                    <td className="px-4 py-3 text-slate-900 dark:text-slate-100">Net Payout</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-sm text-blue-700 dark:text-blue-400">
                      ${previewPayslip.netPay.toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {activeSchool?.bankName && (
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 shrink-0" />
                Remitted from {activeSchool.bankName} ({maskAccountNumber(activeSchool.bankAccountNumber)}
                {activeSchool.bankIfscCode ? ` · ${activeSchool.bankIfscCode}` : ''})
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setPreviewPayslip(null)} className={btnSecondaryCls}>
                Close
              </button>
              <button
                type="button"
                onClick={() => handlePrintPayslip(previewPayslip)}
                className={btnPrimaryCls}
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Register Teacher / Staff Member">
        <form onSubmit={handleAddStaff} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Role</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls}>
                <option value="Teacher">Teacher</option>
                <option value="Vice Principal">Vice Principal</option>
                <option value="HR Manager">HR Manager</option>
                <option value="Accountant">Accountant</option>
                <option value="Librarian">Librarian</option>
                <option value="Transport Manager">Transport Manager</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Allocated Subjects (comma separated)</label>
            <input value={form.subjects} onChange={(e) => setForm({ ...form, subjects: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Max Weekly Periods</label>
              <input type="number" min={0} max={45} value={form.maxWeeklyPeriods} onChange={(e) => setForm({ ...form, maxWeeklyPeriods: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Monthly Base Salary ($)</label>
              <input type="number" min={0} value={form.baseSalary} onChange={(e) => setForm({ ...form, baseSalary: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Staff</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
