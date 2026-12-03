import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { AlertCircle, BellRing, QrCode, Sparkles } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { ALL_GRADE_LEVELS } from '../lib/seedData.ts';
import { exportToCsv } from '../lib/exportUtils.ts';
import {
  MetricTile,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';
import type { AttendanceRecord } from '../types/erp.ts';

interface SubstituteCandidate {
  teacherId: string;
  teacherName: string;
  department: string;
  score: number;
  reason: string;
}

export const AttendanceModule: React.FC = () => {
  const { user, activeSchool, students, staff, attendance, leaveRequests, timetables, createRecord, updateRecord, logAudit } = useErp();

  const periodOptions = useMemo(
    () => Array.from({ length: Math.max(8, activeSchool?.periodsPerDay || 8) }, (_, i) => i + 1),
    [activeSchool?.periodsPerDay]
  );

  const [tab, setTab] = useState<'students' | 'scanner' | 'staff' | 'leaves'>('students');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [classFilter, setClassFilter] = useState('All');
  const [period, setPeriod] = useState(1);

  const [scanCode, setScanCode] = useState('');
  const [scanMethod, setScanMethod] = useState<AttendanceRecord['method']>('QR');
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const [absentTeacherId, setAbsentTeacherId] = useState(staff[1]?.id || '');
  const [subDay, setSubDay] = useState('Mon');
  const [subPeriod, setSubPeriod] = useState(1);
  const [substitutes, setSubstitutes] = useState<SubstituteCandidate[]>([]);

  const studentRecords = useMemo(
    () =>
      attendance.filter(
        (a) =>
          a.subjectType === 'Student' &&
          a.date === selectedDate &&
          (classFilter === 'All' || a.className === classFilter)
      ),
    [attendance, selectedDate, classFilter]
  );

  const lowAttendanceStudents = useMemo(() => {
    return students
      .map((stu) => {
        const recs = attendance.filter((a) => a.subjectType === 'Student' && a.subjectId === stu.id);
        const total = recs.length;
        const present = recs.filter((r) => r.status !== 'Absent').length;
        const pct = total > 0 ? Math.round((present / total) * 100) : 100;
        return { student: stu, pct, total };
      })
      .filter((x) => x.pct < 75);
  }, [students, attendance]);

  const handleMarkStudent = async (studentId: string, studentName: string, className: string, status: AttendanceRecord['status']) => {
    if (!user) return;
    const nowTime = new Date().toTimeString().slice(0, 5);
    await createRecord('attendance', {
      subjectType: 'Student',
      subjectId: studentId,
      subjectName: studentName,
      className,
      date: selectedDate,
      period: Math.round(period),
      status,
      method: 'Manual',
      checkInTime: status === 'Present' || status === 'Late' ? nowTime : '',
      guardianUid: user.uid,
      studentUid: user.uid,
      createdAt: serverTimestamp(),
    });

    if (status === 'Absent') {
      await createRecord('notifications', {
        title: `Absentee Alert · ${studentName}`,
        message: `${studentName} (${className}) marked Absent on ${selectedDate} Period ${period}. Parent alert queued.`,
        category: 'Attendance',
        channel: 'SMS',
        targetRole: 'Parent',
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await logAudit('ATTENDANCE_MARKED', 'Attendance', `${studentName} marked ${status} on ${selectedDate}`);
  };

  const handleScanCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const q = scanCode.trim().toLowerCase();
    const stu = students.find(
      (s) => s.studentCode.toLowerCase() === q || (s.rfidTag && s.rfidTag.toLowerCase() === q)
    );
    if (!stu) {
      setScanMessage('No matching Student Code or RFID tag found.');
      return;
    }
    if (scanMethod === 'FaceConsent' && !stu.biometricConsent) {
      setScanMessage(`Privacy Safeguard: ${stu.fullName} has not granted biometric/face consent. Use QR or Manual.`);
      return;
    }

    const now = new Date();
    const timeStr = now.toTimeString().slice(0, 5);
    const isLate = now.getHours() > 8 || (now.getHours() === 8 && now.getMinutes() > 10);
    const status: AttendanceRecord['status'] = isLate ? 'Late' : 'Present';

    await createRecord('attendance', {
      subjectType: 'Student',
      subjectId: stu.id,
      subjectName: stu.fullName,
      className: stu.className,
      date: selectedDate,
      period: Math.round(period),
      status,
      method: scanMethod,
      checkInTime: timeStr,
      guardianUid: user.uid,
      studentUid: user.uid,
      createdAt: serverTimestamp(),
    });
    setScanMessage(`${stu.fullName} checked in via ${scanMethod} at ${timeStr} (${status}).`);
    setScanCode('');
  };

  const handleStaffCheckIn = async (stfId: string, fullName: string, action: 'in' | 'out') => {
    const timeStr = new Date().toTimeString().slice(0, 5);
    await createRecord('attendance', {
      subjectType: 'Staff',
      subjectId: stfId,
      subjectName: fullName,
      date: selectedDate,
      status: 'Present',
      method: 'Biometric',
      checkInTime: action === 'in' ? timeStr : '',
      checkOutTime: action === 'out' ? timeStr : '',
      createdAt: serverTimestamp(),
    });
    await logAudit('STAFF_ATTENDANCE', 'Attendance', `${fullName} logged check-${action} at ${timeStr}`);
  };

  const handleFindSubstitutes = async () => {
    const slots = timetables[0]?.slots ?? [];
    const res = await fetch('/api/substitute/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        absentTeacherId,
        day: subDay,
        period: subPeriod,
        shift: 'Full Day',
        slots,
        staff,
      }),
    });
    const data = await res.json();
    setSubstitutes(data.candidates || []);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automated Student & Staff Attendance"
        subtitle="Class-wise and period-wise tracking, QR/RFID/Biometric check-in with privacy safeguards, absentee alerts, and substitute recommendations."
        actions={
          <button
            type="button"
            onClick={() =>
              exportToCsv(
                `attendance-${selectedDate}.csv`,
                ['Date', 'Type', 'Name', 'Class', 'Period', 'Status', 'Method', 'CheckIn'],
                attendance.map((a) => [
                  a.date,
                  a.subjectType,
                  a.subjectName,
                  a.className || '—',
                  a.period || 0,
                  a.status,
                  a.method,
                  a.checkInTime || '—',
                ])
              )
            }
            className={btnSecondaryCls}
          >
            Export Monthly CSV
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          label="Present / Late Today"
          value={studentRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length}
          meta={`For ${selectedDate}`}
        />
        <MetricTile
          label="Absent Alerts Triggered"
          value={studentRecords.filter((r) => r.status === 'Absent').length}
          meta="Auto-notifies parents"
        />
        <MetricTile
          label="Low Attendance (<75%)"
          value={lowAttendanceStudents.length}
          meta="Students flagged for review"
        />
        <MetricTile
          label="Pending Leave Requests"
          value={leaveRequests.filter((l) => l.status === 'Pending').length}
          meta="Student & staff applications"
        />
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            ['students', 'Class & Period Roll'],
            ['scanner', 'QR / RFID / Biometric Terminal'],
            ['staff', 'Staff Check-In & Substitutes'],
            ['leaves', 'Leave Requests'],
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

      {tab === 'students' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="All">All Classes</option>
              {ALL_GRADE_LEVELS.map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
            </select>
            <select
              value={period}
              onChange={(e) => setPeriod(Number(e.target.value))}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {periodOptions.map((p) => (
                <option key={p} value={p}>
                  Period {p}
                </option>
              ))}
            </select>
          </div>

          {lowAttendanceStudents.length > 0 && (
            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Low-Attendance Warning:{' '}
                {lowAttendanceStudents.map((x) => `${x.student.fullName} (${x.pct}%)`).join(', ')}
              </span>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Class</th>
                  <th className="px-4 py-3 font-medium">Latest Status ({selectedDate})</th>
                  <th className="px-4 py-3 font-medium text-right">Mark Period {period}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {students
                  .filter((s) => s.status === 'Active' && (classFilter === 'All' || s.className === classFilter))
                  .map((stu) => {
                    const rec = studentRecords.find((r) => r.subjectId === stu.id);
                    return (
                      <tr key={stu.id}>
                        <td className="px-4 py-3 font-medium">
                          {stu.fullName}{' '}
                          <span className="font-mono text-[11px] text-slate-400">· {stu.studentCode}</span>
                        </td>
                        <td className="px-4 py-3">
                          {stu.className}-{stu.section}
                        </td>
                        <td className="px-4 py-3">
                          {rec ? <StatusLabel status={rec.status} /> : <span className="text-slate-400">Unmarked</span>}
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          {(['Present', 'Late', 'Half-Day', 'Absent'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleMarkStudent(stu.id, stu.fullName, stu.className, st)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {st}
                            </button>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'scanner' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-xl space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <QrCode className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Automated Gate Check-In Terminal (QR / RFID / Opt-In Face Consent)
          </div>
          <form onSubmit={handleScanCheckIn} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1">Verification Method</label>
              <select
                value={scanMethod}
                onChange={(e) => setScanMethod(e.target.value as AttendanceRecord['method'])}
                className={inputCls}
              >
                <option value="QR">QR Student Pass</option>
                <option value="RFID">RFID Smart Card</option>
                <option value="Biometric">Fingerprint Terminal</option>
                <option value="FaceConsent">Opt-in Facial Recognition (Consent Checked)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Scan Student Code or RFID Tag</label>
              <input
                required
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="e.g., STU-2026-0001 or RF-9003"
                className={inputCls}
              />
            </div>
            <button type="submit" className={btnPrimaryCls}>
              Process Check-In
            </button>
          </form>
          {scanMessage && (
            <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs flex items-center gap-2">
              <BellRing className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              {scanMessage}
            </div>
          )}
        </div>
      )}

      {tab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Staff Member</th>
                  <th className="px-4 py-3 font-medium">Role & Dept</th>
                  <th className="px-4 py-3 font-medium text-right">Check-In / Out</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {staff.map((st) => (
                  <tr key={st.id}>
                    <td className="px-4 py-3 font-medium">{st.fullName}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {st.role} · {st.department}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleStaffCheckIn(st.id, st.fullName, 'in')}
                        className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                      >
                        Check In
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffCheckIn(st.id, st.fullName, 'out')}
                        className="text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                      >
                        Check Out
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Substitute Teacher Recommender
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <select value={absentTeacherId} onChange={(e) => setAbsentTeacherId(e.target.value)} className={inputCls}>
                {staff.filter((s) => s.maxWeeklyPeriods > 0).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
              <select value={subDay} onChange={(e) => setSubDay(e.target.value)} className={inputCls}>
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select value={subPeriod} onChange={(e) => setSubPeriod(Number(e.target.value))} className={inputCls}>
                {periodOptions.map((p) => (
                  <option key={p} value={p}>P{p}</option>
                ))}
              </select>
            </div>
            <button type="button" onClick={handleFindSubstitutes} className={btnPrimaryCls}>
              Recommend Substitutes
            </button>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {substitutes.map((cand) => (
                <div key={cand.teacherId} className="py-2.5 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{cand.teacherName}</div>
                  <div className="text-slate-500">{cand.reason}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'leaves' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Applicant</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Dates</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaveRequests.map((lv) => (
                <tr key={lv.id}>
                  <td className="px-4 py-3 font-medium">{lv.applicantName}</td>
                  <td className="px-4 py-3">{lv.applicantType}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {lv.startDate} to {lv.endDate}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{lv.reason}</td>
                  <td className="px-4 py-3"><StatusLabel status={lv.status} /></td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {lv.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => updateRecord('leaveRequests', lv.id, { status: 'Approved' })}
                          className="text-emerald-700 font-medium hover:underline cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRecord('leaveRequests', lv.id, { status: 'Rejected' })}
                          className="text-red-700 font-medium hover:underline cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {leaveRequests.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No leave applications submitted yet. Parents or Staff can file requests from their portals.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
