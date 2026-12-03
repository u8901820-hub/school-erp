import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useErp } from '../context/ErpContext.tsx';
import { MetricTile, PageHeader, StatusLabel, btnSecondaryCls } from '../components/UiPrimitives.tsx';
import type { ModuleKey } from '../types/erp.ts';

export const OverviewModule: React.FC<{ onNavigate: (key: ModuleKey) => void }> = ({ onNavigate }) => {
  const {
    activeSchool,
    activeRole,
    students,
    staff,
    admissions,
    attendance,
    feePayments,
    examinations,
    examMarks,
    buses,
    auditLogs,
    timetables,
  } = useErp();

  const activeStudents = students.filter((s) => s.status === 'Active').length;
  const studentAttendanceToday = attendance.filter((a) => a.subjectType === 'Student');
  const presentCount = studentAttendanceToday.filter((a) => a.status === 'Present' || a.status === 'Late').length;
  const attendancePct =
    studentAttendanceToday.length > 0 ? Math.round((presentCount / studentAttendanceToday.length) * 100) : 100;

  const totalCollected = feePayments.reduce((acc, p) => acc + p.amountPaid, 0);
  const totalPending = feePayments.reduce((acc, p) => acc + Math.max(0, p.netAmount - p.amountPaid), 0);

  const avgScore =
    examMarks.length > 0
      ? Math.round(examMarks.reduce((acc, m) => acc + (m.marksObtained / m.maxMarks) * 100, 0) / examMarks.length)
      : 0;

  const classStrengthMap = new Map<string, number>();
  students.forEach((s) => {
    const key = `${s.className}-${s.section}`;
    classStrengthMap.set(key, (classStrengthMap.get(key) ?? 0) + 1);
  });
  const classChartData = Array.from(classStrengthMap.entries()).map(([name, count]) => ({ name, count }));

  const feeChartData = [
    { name: 'Collected', value: totalCollected, color: '#16A34A' },
    { name: 'Outstanding', value: totalPending, color: '#D97706' },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={`${activeSchool?.name || 'Campus'} Overview`}
        subtitle={`${activeRole} workspace · ${activeSchool?.board || 'Academic Board'} · ${activeSchool?.city || 'Main Campus'}`}
        actions={
          <>
            <button type="button" onClick={() => onNavigate('timetable')} className={btnSecondaryCls}>
              Timetable Engine
            </button>
            <button type="button" onClick={() => onNavigate('attendance')} className={btnSecondaryCls}>
              Mark Attendance
            </button>
            <button type="button" onClick={() => onNavigate('reports')} className={btnSecondaryCls}>
              Export Reports
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricTile
          label="Enrolled Students"
          value={activeStudents}
          meta={`${admissions.filter((a) => a.status !== 'Enrolled' && a.status !== 'Rejected').length} open admissions`}
        />
        <MetricTile
          label="Daily Attendance Rate"
          value={`${attendancePct}%`}
          meta={`${presentCount} of ${studentAttendanceToday.length || 0} logged records`}
        />
        <MetricTile
          label="Fee Collection"
          value={`$${totalCollected.toLocaleString()}`}
          meta={`$${totalPending.toLocaleString()} pending receivables`}
        />
        <MetricTile
          label="Faculty & Operations"
          value={staff.length}
          meta={`${timetables.length} timetables · ${buses.length} active buses`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Enrollment Distribution by Section
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live headcount per class and section
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">Avg Exam: {avgScore}%</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classChartData.length ? classChartData : [{ name: 'No Data', count: 0 }]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Tuition & Fee Collection Mix
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Collected revenue vs pending invoices
            </p>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={feeChartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={3}
                >
                  {feeChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-center gap-6 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <span>Collected: ${totalCollected.toLocaleString()}</span>
            <span aria-hidden="true">·</span>
            <span>Pending: ${totalPending.toLocaleString()}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Upcoming Examinations</h2>
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Manage Exams
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {examinations.slice(0, 5).map((ex) => (
              <div key={ex.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{ex.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {ex.className} · {ex.subjectName} · {ex.examDate}
                  </div>
                </div>
                <StatusLabel status={ex.status} />
              </div>
            ))}
            {examinations.length === 0 && (
              <p className="text-xs text-slate-500 py-4">No examinations scheduled yet.</p>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Audit Trail</h2>
            <button
              type="button"
              onClick={() => onNavigate('super-admin')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              View All Logs
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {auditLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {log.action} · {log.module}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{log.details}</div>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">{log.actorName}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
