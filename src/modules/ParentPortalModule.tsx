import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Bus, Calendar, CreditCard, MessageSquare, Send } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { PageHeader, StatusLabel, btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/UiPrimitives.tsx';

export const ParentPortalModule: React.FC = () => {
  const {
    user,
    students,
    attendance,
    examMarks,
    feePayments,
    homework,
    timetables,
    buses,
    notifications,
    createRecord,
    updateRecord,
  } = useErp();

  const [selectedChildId, setSelectedChildId] = useState(students[0]?.id || '');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveDate, setLeaveDate] = useState(new Date().toISOString().slice(0, 10));
  const [teacherMsg, setTeacherMsg] = useState('');
  const [msgSent, setMsgSent] = useState<string | null>(null);

  const child = useMemo(
    () => students.find((s) => s.id === selectedChildId) || students[0] || null,
    [students, selectedChildId]
  );

  if (!child) {
    return (
      <div className="p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
        No linked children found in this campus.
      </div>
    );
  }

  const childAtt = attendance.filter((a) => a.subjectType === 'Student' && a.subjectId === child.id);
  const presentCount = childAtt.filter((a) => a.status !== 'Absent').length;
  const attPct = childAtt.length ? Math.round((presentCount / childAtt.length) * 100) : 100;
  const childMarks = examMarks.filter((m) => m.studentId === child.id);
  const childFees = feePayments.filter((f) => f.studentId === child.id);
  const childHomework = homework.filter((h) => h.className === child.className);
  const childBus = buses.find((b) => b.id === child.busRouteId) || buses[0];
  const childSlots = (timetables[0]?.slots || []).filter(
    (s) => s.className === child.className && s.section === child.section
  );

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    await createRecord('leaveRequests', {
      applicantType: 'Student',
      applicantId: child.id,
      applicantName: child.fullName,
      startDate: leaveDate,
      endDate: leaveDate,
      reason: leaveReason.trim(),
      status: 'Pending',
      requesterUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setLeaveReason('');
    setMsgSent('Leave application submitted to class teacher.');
  };

  const handleMessageTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRecord('notifications', {
      title: `Parent Message · ${child.fullName}`,
      message: teacherMsg.trim(),
      category: 'Announcement',
      channel: 'In-App',
      targetRole: 'Teacher',
      read: false,
      createdAt: serverTimestamp(),
    });
    setTeacherMsg('');
    setMsgSent('Message delivered to faculty inbox.');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parent Portal"
        subtitle="Monitor your child's daily attendance, grades, fee invoices, homework, class timetable, and school transport."
        actions={
          <select
            value={child.id}
            onChange={(e) => setSelectedChildId(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} ({s.className}-{s.section})
              </option>
            ))}
          </select>
        }
      />

      {msgSent && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
          {msgSent}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="text-xs text-slate-500">Attendance Summary</div>
          <div className="text-3xl font-semibold tabular-nums">{attPct}%</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {presentCount} present out of {childAtt.length || 1} logged sessions
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
            {childAtt.slice(0, 4).map((a) => (
              <div key={a.id} className="flex justify-between">
                <span className="tabular-nums">{a.date} · P{a.period || 1}</span>
                <StatusLabel status={a.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="text-xs text-slate-500">Examination Results</div>
          <div className="space-y-2 text-xs">
            {childMarks.map((m) => (
              <div key={m.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 tabular-nums">
                <div>
                  <div className="font-medium">{m.subjectName}</div>
                  <div className="text-[11px] text-slate-500">{m.examTitle}</div>
                </div>
                <div className="text-right font-mono">
                  <div className="font-semibold">{m.marksObtained}/{m.maxMarks}</div>
                  <div className="text-[11px] text-slate-500">{m.grade} · GPA {m.gpa.toFixed(1)}</div>
                </div>
              </div>
            ))}
            {childMarks.length === 0 && <div className="text-xs text-slate-500">No published marks yet.</div>}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Bus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Live School Bus Status
          </div>
          {childBus ? (
            <div className="text-xs space-y-2">
              <div className="font-medium">{childBus.busNumber} · {childBus.routeName}</div>
              <div className="text-slate-500">Driver: {childBus.driverName} · {childBus.driverPhone}</div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 font-mono text-[11px]">
                Current Stop: {childBus.stops[childBus.currentStopIndex] || childBus.stops[0]} ({childBus.currentStopIndex + 1}/{childBus.stops.length})
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">No bus route assigned.</div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="text-sm font-semibold">Fees & Online Payment</div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {childFees.map((f) => (
              <div key={f.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium">{f.feeTitle}</div>
                  <div className="text-slate-500 font-mono tabular-nums">{f.receiptNumber} · Due {f.dueDate}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold tabular-nums">${f.netAmount}</span>
                  {f.status === 'Paid' ? (
                    <StatusLabel status="Paid" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateRecord('feePayments', f.id, { amountPaid: f.netAmount, paymentMethod: 'Online Card', status: 'Paid' })}
                      className={btnPrimaryCls}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Pay Now
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="text-sm font-semibold">Homework & Daily Timetable</div>
          <div className="space-y-2 text-xs">
            {childHomework.map((hw) => (
              <div key={hw.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 flex justify-between">
                <div>
                  <div className="font-medium">{hw.title}</div>
                  <div className="text-slate-500">{hw.subjectName} · {hw.teacherName}</div>
                </div>
                <span className="font-mono text-slate-500">Due {hw.dueDate}</span>
              </div>
            ))}
          </div>
          {childSlots.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-1.5 font-semibold mb-2">
                <Calendar className="w-3.5 h-3.5" />
                Scheduled Periods ({childSlots.length} weekly)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {childSlots.slice(0, 6).map((sl) => (
                  <div key={sl.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                    {sl.day} P{sl.period}: {sl.subjectName}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleLeaveSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="text-sm font-semibold">Submit Leave Application</div>
          <input type="date" value={leaveDate} onChange={(e) => setLeaveDate(e.target.value)} className={inputCls} />
          <textarea required rows={2} placeholder="Reason for absence..." value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} className={inputCls} />
          <button type="submit" className={btnSecondaryCls}>Submit Leave Request</button>
        </form>

        <form onSubmit={handleMessageTeacher} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <MessageSquare className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Message Class Teacher
          </div>
          <textarea required rows={2} placeholder="Write a message to faculty..." value={teacherMsg} onChange={(e) => setTeacherMsg(e.target.value)} className={inputCls} />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500">{notifications.length} school announcements</span>
            <button type="submit" className={btnPrimaryCls}>
              <Send className="w-3.5 h-3.5" />
              Send Message
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
