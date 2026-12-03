import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { exportToCsv, exportToExcel, exportToJson, printDocument } from '../lib/exportUtils.ts';
import { MetricTile, PageHeader, btnPrimaryCls, btnSecondaryCls } from '../components/UiPrimitives.tsx';

export const ReportsModule: React.FC = () => {
  const {
    activeSchool,
    students,
    staff,
    admissions,
    attendance,
    examMarks,
    feePayments,
    expenses,
    payroll,
    buses,
    libraryBooks,
    bookTransactions,
  } = useErp();

  const metrics = useMemo(() => {
    const stuAtt = attendance.filter((a) => a.subjectType === 'Student');
    const present = stuAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const attendanceRate = stuAtt.length ? Math.round((present / stuAtt.length) * 100) : 100;

    const collected = feePayments.reduce((acc, f) => acc + f.amountPaid, 0);
    const pendingDues = feePayments.reduce((acc, f) => acc + Math.max(0, f.netAmount - f.amountPaid), 0);
    const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
    const totalPayroll = payroll.reduce((acc, p) => acc + p.netPay, 0);

    const passCount = examMarks.filter((m) => m.maxMarks > 0 && m.marksObtained / m.maxMarks >= 0.4).length;
    const passRate = examMarks.length ? Math.round((passCount / examMarks.length) * 100) : 100;

    return {
      attendanceRate,
      collected,
      pendingDues,
      totalExpenses,
      totalPayroll,
      netBalance: collected - totalExpenses - totalPayroll,
      passRate,
    };
  }, [attendance, feePayments, expenses, payroll, examMarks]);

  const classAttendanceChart = useMemo(() => {
    const map = new Map<string, { total: number; present: number }>();
    attendance
      .filter((a) => a.subjectType === 'Student')
      .forEach((a) => {
        const key = a.className || 'General';
        const curr = map.get(key) || { total: 0, present: 0 };
        curr.total += 1;
        if (a.status === 'Present' || a.status === 'Late') curr.present += 1;
        map.set(key, curr);
      });
    return Array.from(map.entries()).map(([className, val]) => ({
      className,
      rate: val.total > 0 ? Math.round((val.present / val.total) * 100) : 0,
    }));
  }, [attendance]);

  const financeChart = [
    { item: 'Collected Fees', amount: metrics.collected },
    { item: 'Pending Dues', amount: metrics.pendingDues },
    { item: 'Campus Expenses', amount: metrics.totalExpenses },
    { item: 'Staff Payroll', amount: metrics.totalPayroll },
  ];

  const gradeChart = useMemo(() => {
    const counts = new Map<string, number>();
    examMarks.forEach((m) => counts.set(m.grade, (counts.get(m.grade) ?? 0) + 1));
    return Array.from(counts.entries()).map(([grade, count]) => ({ grade, count }));
  }, [examMarks]);

  const transportChart = useMemo(
    () =>
      buses.map((b) => ({
        bus: b.busNumber,
        assigned: b.assignedStudents,
        capacity: b.capacity,
      })),
    [buses]
  );

  const reportDefinitions = [
    {
      id: 'students',
      title: 'Student Strength & Directory Report',
      description: `${students.length} enrolled profiles with class, section, RFID, and guardian metadata.`,
      headers: ['Code', 'Name', 'Class', 'Section', 'Roll No', 'Guardian', 'Status'],
      rows: students.map((s) => [s.studentCode, s.fullName, s.className, s.section, s.rollNumber, s.guardianName, s.status]),
    },
    {
      id: 'attendance',
      title: 'Attendance Register Summary',
      description: `${attendance.length} student and staff attendance entries across Manual, QR, RFID, and Biometric modes.`,
      headers: ['Date', 'Type', 'Name', 'Class', 'Status', 'Method', 'Check-In'],
      rows: attendance.map((a) => [a.date, a.subjectType, a.subjectName, a.className || '-', a.status, a.method, a.checkInTime || '-']),
    },
    {
      id: 'exams',
      title: 'Examination Marks & GPA Report',
      description: `${examMarks.length} graded assessment records with calculated GPA.`,
      headers: ['Exam', 'Student', 'Class', 'Subject', 'Obtained', 'Max', 'Grade', 'GPA'],
      rows: examMarks.map((m) => [m.examTitle, m.studentName, m.className, m.subjectName, m.marksObtained, m.maxMarks, m.grade, m.gpa]),
    },
    {
      id: 'finance',
      title: 'Fee Collection & Pending Dues Report',
      description: `${feePayments.length} student fee ledgers tracking discounts, penalties, and paid receipts.`,
      headers: ['Receipt #', 'Student', 'Class', 'Fee Item', 'Net ($)', 'Paid ($)', 'Method', 'Status'],
      rows: feePayments.map((f) => [f.receiptNumber, f.studentName, f.className, f.feeTitle, f.netAmount, f.amountPaid, f.paymentMethod, f.status]),
    },
    {
      id: 'payroll',
      title: 'Staff Directory & Payroll Register',
      description: `${staff.length} staff profiles and ${payroll.length} monthly payslips.`,
      headers: ['Payslip #', 'Staff Name', 'Month', 'Base ($)', 'Allowances ($)', 'Deductions ($)', 'Net Pay ($)', 'Status'],
      rows: payroll.map((p) => [p.payslipNumber, p.staffName, p.month, p.baseSalary, p.allowances, p.deductions, p.netPay, p.status]),
    },
    {
      id: 'transport',
      title: 'Transport Fleet & Library Circulation Report',
      description: `${buses.length} bus routes and ${bookTransactions.length} library circulation records.`,
      headers: ['Bus #', 'Route', 'Driver', 'Assigned', 'Capacity', 'Maintenance'],
      rows: buses.map((b) => [b.busNumber, b.routeName, b.driverName, b.assignedStudents, b.capacity, b.maintenanceStatus]),
    },
  ];

  const handlePrintReport = (title: string, headers: string[], rows: Array<Array<string | number | boolean>>) => {
    const headerRow = headers.map((h) => `<th>${h}</th>`).join('');
    const bodyRows = rows.map((r) => `<tr>${r.map((c) => `<td>${String(c)}</td>`).join('')}</tr>`).join('');
    printDocument(
      title,
      `
      <h1>${activeSchool?.name || 'Academia Nova'} — ${title}</h1>
      <p class="meta">Generated on ${new Date().toLocaleDateString()} · Total Rows: ${rows.length}</p>
      <table><thead><tr>${headerRow}</tr></thead><tbody>${bodyRows}</tbody></table>
      `
    );
  };

  const handleFullBackup = () => {
    exportToJson(`academia_nova_${activeSchool?.code || 'backup'}_${new Date().toISOString().slice(0, 10)}`, {
      exportedAt: new Date().toISOString(),
      school: activeSchool,
      admissions,
      students,
      staff,
      attendance,
      examMarks,
      feePayments,
      expenses,
      payroll,
      buses,
      libraryBooks,
      bookTransactions,
    });
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Reports, Analytics & Data Exports"
        subtitle="Cross-module operational analytics with 1-click CSV, Excel (.xls), PDF print exports, and JSON campus backups."
        actions={
          <button type="button" onClick={handleFullBackup} className={btnPrimaryCls}>
            <Download className="w-3.5 h-3.5" />
            Export Full JSON Backup
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricTile label="Enrolled Students" value={students.length} meta={`${admissions.length} total admissions`} />
        <MetricTile label="Attendance Rate" value={`${metrics.attendanceRate}%`} meta={`${attendance.length} logged records`} />
        <MetricTile label="Exam Pass Rate" value={`${metrics.passRate}%`} meta={`${examMarks.length} graded entries`} />
        <MetricTile
          label="Net Operating Balance"
          value={`$${metrics.netBalance.toLocaleString()}`}
          meta={`$${metrics.pendingDues.toLocaleString()} pending receivables`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-sm font-semibold mb-1">Attendance Rate by Class (%)</h2>
          <p className="text-xs text-slate-500 mb-4">Present & late check-ins across active classes</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classAttendanceChart.length ? classAttendanceChart : [{ className: 'None', rate: 0 }]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="className" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="rate" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-sm font-semibold mb-1">Revenue, Dues, Expenses & Payroll ($)</h2>
          <p className="text-xs text-slate-500 mb-4">Cashflow snapshot across finance and HR</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financeChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="item" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#0F766E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-sm font-semibold mb-1">Examination Grade Distribution</h2>
          <p className="text-xs text-slate-500 mb-4">Count of grades awarded across published marks</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={gradeChart.length ? gradeChart : [{ grade: 'N/A', count: 0 }]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="grade" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#4338CA" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-sm font-semibold mb-1">Transport Capacity Utilization</h2>
          <p className="text-xs text-slate-500 mb-4">Assigned riders vs vehicle seating capacity</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={transportChart.length ? transportChart : [{ bus: 'None', assigned: 0, capacity: 0 }]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="bus" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="assigned" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="capacity" fill="#94A3B8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Structured Report Exports</h2>
          <p className="text-xs text-slate-500">Download tabular datasets as CSV, Excel spreadsheets, or printable PDFs</p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {reportDefinitions.map((rep) => (
            <div key={rep.id} className="p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{rep.title}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{rep.description}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => exportToCsv(`${rep.id}_report`, rep.headers, rep.rows)}
                  className={btnSecondaryCls}
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => exportToExcel(`${rep.id}_report`, rep.title, rep.headers, rep.rows)}
                  className={btnSecondaryCls}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel (.xls)
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintReport(rep.title, rep.headers, rep.rows)}
                  className={btnSecondaryCls}
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
