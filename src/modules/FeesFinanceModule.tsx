import React, { useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Bell, CreditCard, Plus, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useErp } from '../context/ErpContext.tsx';
import { printDocument } from '../lib/exportUtils.ts';
import {
  MetricTile,
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';
import type { FeePayment } from '../types/erp.ts';

export const FeesFinanceModule: React.FC = () => {
  const { user, activeSchool, feeStructures, feePayments, expenses, students, createRecord, updateRecord, logAudit } = useErp();

  const [tab, setTab] = useState<'invoices' | 'structures' | 'expenses'>('invoices');
  const [structModal, setStructModal] = useState(false);
  const [expModal, setExpModal] = useState(false);

  const [structForm, setStructForm] = useState({
    title: '',
    category: 'Tuition' as 'Tuition' | 'Transport' | 'Examination' | 'Library' | 'Annual',
    className: 'Grade 9',
    frequency: 'Quarterly' as 'Monthly' | 'Quarterly' | 'Annual' | 'One-Time',
    amount: 1500,
    latePenalty: 50,
    dueDate: '2026-12-20',
  });

  const [expForm, setExpForm] = useState({
    title: '',
    category: 'Facilities' as 'Facilities' | 'Utilities' | 'Equipment' | 'Transport' | 'Supplies' | 'Payroll',
    amount: 500,
    expenseDate: new Date().toISOString().slice(0, 10),
    vendor: '',
  });

  const totalCollected = feePayments.reduce((a, b) => a + b.amountPaid, 0);
  const totalPending = feePayments.reduce((a, b) => a + Math.max(0, b.netAmount - b.amountPaid), 0);
  const totalExpenses = expenses.reduce((a, b) => a + b.amount, 0);

  const handleCreateStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRecord('feeStructures', {
      ...structForm,
      amount: Number(structForm.amount) || 0,
      latePenalty: Number(structForm.latePenalty) || 0,
      createdAt: serverTimestamp(),
    });
    setStructModal(false);
    setStructForm({ title: '', category: 'Tuition', className: 'Grade 9', frequency: 'Quarterly', amount: 1500, latePenalty: 50, dueDate: '2026-12-20' });
  };

  const handleGenerateInvoicesForStructure = async (fsId: string) => {
    if (!user) return;
    const fs = feeStructures.find((x) => x.id === fsId);
    if (!fs) return;
    const targetStudents = students.filter((s) => s.status === 'Active' && s.className === fs.className);
    for (const stu of targetStudents) {
      const receiptNumber = `RCP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      await createRecord('feePayments', {
        receiptNumber,
        studentId: stu.id,
        studentName: stu.fullName,
        className: stu.className,
        feeTitle: fs.title,
        baseAmount: fs.amount,
        discountAmount: 0,
        penaltyAmount: 0,
        netAmount: fs.amount,
        amountPaid: 0,
        paymentMethod: 'Pending',
        status: 'Pending',
        dueDate: fs.dueDate,
        guardianUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logAudit('INVOICES_GENERATED', 'Fees & Finance', `Generated ${targetStudents.length} invoices for ${fs.title}`);
  };

  const handlePayInvoice = async (p: FeePayment) => {
    await updateRecord('feePayments', p.id, {
      amountPaid: p.netAmount,
      paymentMethod: 'Online Card',
      status: 'Paid',
    });
    await logAudit('FEE_PAID', 'Fees & Finance', `Payment recorded for ${p.receiptNumber} ($${p.netAmount})`);
  };

  const handleSendReminder = async (p: FeePayment) => {
    await createRecord('notifications', {
      title: `Fee Reminder · ${p.receiptNumber}`,
      message: `Invoice ${p.feeTitle} for ${p.studentName} ($${p.netAmount - p.amountPaid} due ${p.dueDate}) is ${p.status}.`,
      category: 'Fees',
      channel: 'WhatsApp',
      targetRole: 'Parent',
      read: false,
      createdAt: serverTimestamp(),
    });
    await logAudit('FEE_REMINDER_SENT', 'Fees & Finance', `Dispatched reminder for ${p.receiptNumber}`);
  };

  const handlePrintReceipt = (p: FeePayment) => {
    printDocument(
      `Receipt ${p.receiptNumber}`,
      `
      <h1>${activeSchool?.name || 'Academia Nova'} — Fee Receipt</h1>
      <p class="meta">Receipt #: ${p.receiptNumber} · Status: ${p.status}</p>
      <div class="card">
        <p><strong>Student:</strong> ${p.studentName} (${p.className})</p>
        <p><strong>Fee Item:</strong> ${p.feeTitle}</p>
        <table>
          <thead><tr><th>Line Item</th><th>Amount</th></tr></thead>
          <tbody>
            <tr><td>Base Amount</td><td>$${p.baseAmount}</td></tr>
            <tr><td>Scholarship / Discount</td><td>-$${p.discountAmount}</td></tr>
            <tr><td>Late Penalty</td><td>+$${p.penaltyAmount}</td></tr>
            <tr><td><strong>Total Paid (${p.paymentMethod})</strong></td><td><strong>$${p.amountPaid}</strong></td></tr>
          </tbody>
        </table>
      </div>
      `
    );
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRecord('expenses', {
      ...expForm,
      amount: Number(expForm.amount) || 0,
      createdAt: serverTimestamp(),
    });
    setExpModal(false);
    setExpForm({ title: '', category: 'Facilities', amount: 500, expenseDate: new Date().toISOString().slice(0, 10), vendor: '' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees, Scholarships & Finance Ledger"
        subtitle="Configure fee structures, apply scholarships and late penalties, collect online payments, print receipts, and track school expenses."
        actions={
          <>
            <button type="button" onClick={() => setExpModal(true)} className={btnSecondaryCls}>
              Log Expense
            </button>
            <button type="button" onClick={() => setStructModal(true)} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              New Fee Structure
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Total Collected" value={`$${totalCollected.toLocaleString()}`} meta="Verified payments" />
        <MetricTile label="Outstanding Dues" value={`$${totalPending.toLocaleString()}`} meta="Pending & overdue" />
        <MetricTile label="Operational Expenses" value={`$${totalExpenses.toLocaleString()}`} meta="Logged vendor spend" />
        <MetricTile
          label="Net Operating Balance"
          value={`$${(totalCollected - totalExpenses).toLocaleString()}`}
          meta="Collected minus expenses"
        />
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="text-sm font-semibold mb-3">Income vs. Expenditure Overview</div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={[
                { name: 'Collected Fees', amount: totalCollected },
                { name: 'Pending Dues', amount: totalPending },
                { name: 'Expenses', amount: totalExpenses },
              ]}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="amount" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            ['invoices', 'Fee Invoices & Receipts'],
            ['structures', 'Fee Structures'],
            ['expenses', 'Expense Ledger'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === k ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'invoices' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Receipt #</th>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Fee Item</th>
                  <th className="px-4 py-3 font-medium text-right">Net Due</th>
                  <th className="px-4 py-3 font-medium text-right">Paid</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {feePayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono">{p.receiptNumber}</td>
                    <td className="px-4 py-3 font-medium">{p.studentName} · {p.className}</td>
                    <td className="px-4 py-3">{p.feeTitle}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">${p.netAmount}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">${p.amountPaid}</td>
                    <td className="px-4 py-3"><StatusLabel status={p.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {p.status !== 'Paid' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePayInvoice(p)}
                            className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Collect Online
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendReminder(p)}
                            className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium hover:underline cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            Remind
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handlePrintReceipt(p)}
                        className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'structures' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium">Frequency</th>
                <th className="px-4 py-3 font-medium text-right">Amount</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {feeStructures.map((fs) => (
                <tr key={fs.id}>
                  <td className="px-4 py-3 font-medium">{fs.title}</td>
                  <td className="px-4 py-3">{fs.category}</td>
                  <td className="px-4 py-3">{fs.className}</td>
                  <td className="px-4 py-3">{fs.frequency}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">${fs.amount}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleGenerateInvoicesForStructure(fs.id)}
                      className="text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                    >
                      Generate Class Invoices
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Vendor</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {expenses.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3 font-medium">{ex.title}</td>
                  <td className="px-4 py-3">{ex.category}</td>
                  <td className="px-4 py-3">{ex.vendor}</td>
                  <td className="px-4 py-3 tabular-nums">{ex.expenseDate}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">${ex.amount.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={structModal} onClose={() => setStructModal(false)} title="Create Fee Structure">
        <form onSubmit={handleCreateStructure} className="space-y-3">
          <input required placeholder="Fee Title" value={structForm.title} onChange={(e) => setStructForm({ ...structForm, title: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <select value={structForm.category} onChange={(e) => setStructForm({ ...structForm, category: e.target.value as typeof structForm.category })} className={inputCls}>
              <option value="Tuition">Tuition</option>
              <option value="Transport">Transport</option>
              <option value="Examination">Examination</option>
              <option value="Library">Library</option>
              <option value="Annual">Annual</option>
            </select>
            <input required placeholder="Class (Grade 9)" value={structForm.className} onChange={(e) => setStructForm({ ...structForm, className: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <input type="number" min={0} value={structForm.amount} onChange={(e) => setStructForm({ ...structForm, amount: Number(e.target.value) })} className={inputCls} />
            <input type="number" min={0} value={structForm.latePenalty} onChange={(e) => setStructForm({ ...structForm, latePenalty: Number(e.target.value) })} className={inputCls} />
            <input type="date" value={structForm.dueDate} onChange={(e) => setStructForm({ ...structForm, dueDate: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStructModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Fee Structure</button>
          </div>
        </form>
      </Modal>

      <Modal open={expModal} onClose={() => setExpModal(false)} title="Log School Expense">
        <form onSubmit={handleCreateExpense} className="space-y-3">
          <input required placeholder="Expense Description" value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value as typeof expForm.category })} className={inputCls}>
              <option value="Facilities">Facilities</option>
              <option value="Utilities">Utilities</option>
              <option value="Equipment">Equipment</option>
              <option value="Transport">Transport</option>
              <option value="Supplies">Supplies</option>
              <option value="Payroll">Payroll</option>
            </select>
            <input required placeholder="Vendor Name" value={expForm.vendor} onChange={(e) => setExpForm({ ...expForm, vendor: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min={1} value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} className={inputCls} />
            <input type="date" value={expForm.expenseDate} onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Record Expense</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
