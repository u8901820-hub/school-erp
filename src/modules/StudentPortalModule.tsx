import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { BookOpen, Calendar, CreditCard, FileText } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { printDocument } from '../lib/exportUtils.ts';
import { PageHeader, StatusLabel, btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/UiPrimitives.tsx';

export const StudentPortalModule: React.FC = () => {
  const {
    user,
    activeSchool,
    students,
    attendance,
    homework,
    homeworkSubmissions,
    examMarks,
    timetables,
    bookTransactions,
    notifications,
    createRecord,
  } = useErp();

  const [selectedId, setSelectedId] = useState(students[0]?.id || '');
  const [subText, setSubText] = useState('');
  const [activeHwId, setActiveHwId] = useState('');

  const student = useMemo(
    () => students.find((s) => s.id === selectedId) || students[0] || null,
    [students, selectedId]
  );

  if (!student) {
    return (
      <div className="p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
        No student records available yet.
      </div>
    );
  }

  const myAtt = attendance.filter((a) => a.subjectType === 'Student' && a.subjectId === student.id);
  const myPct = myAtt.length
    ? Math.round((myAtt.filter((a) => a.status !== 'Absent').length / myAtt.length) * 100)
    : 100;
  const myHw = homework.filter((h) => h.className === student.className);
  const myMarks = examMarks.filter((m) => m.studentId === student.id);
  const myBooks = bookTransactions.filter((b) => b.studentId === student.id);
  const mySlots = (timetables[0]?.slots || []).filter(
    (s) => s.className === student.className && s.section === student.section
  );

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeHwId) return;
    await createRecord('homeworkSubmissions', {
      homeworkId: activeHwId,
      studentId: student.id,
      studentName: student.fullName,
      submissionText: subText.trim(),
      attachmentName: 'student_upload.pdf',
      status: 'Submitted',
      studentUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setSubText('');
    setActiveHwId('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Learning Portal"
        subtitle={`${student.fullName} · ${student.studentCode} · ${student.className}-${student.section}`}
        actions={
          <>
            <select
              value={student.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                printDocument(
                  `ID Card — ${student.studentCode}`,
                  `<div class="card"><h2>${activeSchool?.name || 'Academia Nova'}</h2><h3>${student.fullName}</h3><p>ID: ${student.studentCode} · ${student.className}-${student.section}</p></div>`
                )
              }
              className={btnSecondaryCls}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Print Digital ID
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Attendance Standing</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{myPct}%</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Pending Assignments</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{myHw.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Library Books Checked Out</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {myBooks.filter((b) => b.status !== 'Returned').length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FileText className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Homework & Study Materials
          </div>
          <div className="space-y-3 text-xs">
            {myHw.map((hw) => {
              const submitted = homeworkSubmissions.some(
                (s) => s.homeworkId === hw.id && s.studentId === student.id
              );
              return (
                <div key={hw.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between">
                    <span className="font-semibold">{hw.title}</span>
                    <span className="font-mono text-slate-500">Due {hw.dueDate}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{hw.description}</p>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">{hw.subjectName} · {hw.chapter}</span>
                    {submitted ? (
                      <StatusLabel status="Submitted" />
                    ) : (
                      <button type="button" onClick={() => setActiveHwId(hw.id)} className={btnSecondaryCls}>
                        Upload Solution
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {activeHwId && (
              <form onSubmit={handleQuickSubmit} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 space-y-2">
                <textarea required rows={2} placeholder="Paste homework response..." value={subText} onChange={(e) => setSubText(e.target.value)} className={inputCls} />
                <button type="submit" className={btnPrimaryCls}>Submit Assignment</button>
              </form>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Calendar className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Class Timetable
            </div>
            {mySlots.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                {mySlots.slice(0, 8).map((sl) => (
                  <div key={sl.id} className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                    <div className="font-semibold">{sl.day} P{sl.period} · {sl.subjectName}</div>
                    <div className="text-[11px] text-slate-500">{sl.teacherName} · Rm {sl.roomNumber}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">Generate a timetable in the Timetable Engine to view slots.</div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Grades & Library Loans
            </div>
            <div className="space-y-1.5 text-xs">
              {myMarks.map((m) => (
                <div key={m.id} className="flex justify-between tabular-nums">
                  <span>{m.subjectName} ({m.examTitle})</span>
                  <span className="font-mono font-semibold">{m.marksObtained}/{m.maxMarks} · {m.grade}</span>
                </div>
              ))}
              {myBooks.map((b) => (
                <div key={b.id} className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span>Book: {b.bookTitle}</span>
                  <StatusLabel status={b.status} />
                </div>
              ))}
              {notifications.slice(0, 2).map((n) => (
                <div key={n.id} className="pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-500">
                  Announcement: {n.title}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
