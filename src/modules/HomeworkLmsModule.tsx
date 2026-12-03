import React, { useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { BookOpen, CheckCircle2, Plus } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import {
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';

export const HomeworkLmsModule: React.FC = () => {
  const { user, homework, homeworkSubmissions, students, createRecord, updateRecord, logAudit } = useErp();

  const [hwModal, setHwModal] = useState(false);
  const [subModalFor, setSubModalFor] = useState<string | null>(null);
  const [hwForm, setHwForm] = useState({
    title: '',
    className: 'Grade 9',
    subjectName: 'Mathematics',
    chapter: 'Chapter 5',
    description: '',
    resourceUrl: '',
    dueDate: '2026-12-20',
    maxScore: 25,
    teacherName: 'Prof. Arjun Mehta',
  });

  const [subText, setSubText] = useState('');
  const [subFile, setSubFile] = useState('');
  const [gradeMap, setGradeMap] = useState<Record<string, { score: number; feedback: string }>>({});

  const handleCreateHw = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRecord('homework', {
      ...hwForm,
      maxScore: Math.round(Number(hwForm.maxScore) || 25),
      createdAt: serverTimestamp(),
    });
    await logAudit('HOMEWORK_CREATED', 'Homework & LMS', `Assigned ${hwForm.title} to ${hwForm.className}`);
    setHwModal(false);
    setHwForm({ title: '', className: 'Grade 9', subjectName: 'Mathematics', chapter: 'Chapter 5', description: '', resourceUrl: '', dueDate: '2026-12-20', maxScore: 25, teacherName: 'Prof. Arjun Mehta' });
  };

  const handleSubmitHw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subModalFor) return;
    const stu = students[0];
    await createRecord('homeworkSubmissions', {
      homeworkId: subModalFor,
      studentId: stu?.id || 'stu_1',
      studentName: stu?.fullName || user.displayName || 'Student',
      submissionText: subText.trim(),
      attachmentName: subFile.trim() || 'solution_notes.pdf',
      status: 'Submitted',
      studentUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setSubModalFor(null);
    setSubText('');
    setSubFile('');
  };

  const handleEvaluate = async (subId: string) => {
    const g = gradeMap[subId] || { score: 20, feedback: 'Well structured work.' };
    await updateRecord('homeworkSubmissions', subId, {
      score: Number(g.score) || 0,
      feedback: g.feedback,
      status: 'Graded',
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Homework, LMS & Study Resources"
        subtitle="Create chapter-wise homework, publish study materials, collect student submissions, and record teacher evaluations."
        actions={
          <button type="button" onClick={() => setHwModal(true)} className={btnPrimaryCls}>
            <Plus className="w-3.5 h-3.5" />
            Create Assignment
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {homework.map((hw) => {
          const subs = homeworkSubmissions.filter((s) => s.homeworkId === hw.id);
          return (
            <div key={hw.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">
                    {hw.className} · {hw.subjectName} · {hw.chapter}
                  </div>
                  <h3 className="text-base font-semibold mt-1">{hw.title}</h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">Due {hw.dueDate}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{hw.description}</p>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-3 text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5" />
                    {hw.teacherName}
                  </span>
                  <span className="tabular-nums">Max {hw.maxScore} pts</span>
                  {hw.resourceUrl && (
                    <a
                      href={hw.resourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Study Material
                    </a>
                  )}
                </div>
                <button type="button" onClick={() => setSubModalFor(hw.id)} className={btnSecondaryCls}>
                  Submit Work ({subs.length})
                </button>
              </div>

              {subs.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold">Student Submissions</div>
                  {subs.map((s) => (
                    <div key={s.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="font-medium">{s.studentName}</span>
                        <StatusLabel status={s.status} />
                      </div>
                      <p className="text-slate-600 dark:text-slate-400">{s.submissionText}</p>
                      {s.status === 'Submitted' ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            placeholder="Score"
                            value={gradeMap[s.id]?.score ?? hw.maxScore}
                            onChange={(e) =>
                              setGradeMap((p) => ({
                                ...p,
                                [s.id]: { score: Number(e.target.value), feedback: p[s.id]?.feedback || 'Good work' },
                              }))
                            }
                            className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <input
                            placeholder="Feedback"
                            value={gradeMap[s.id]?.feedback ?? 'Good work'}
                            onChange={(e) =>
                              setGradeMap((p) => ({
                                ...p,
                                [s.id]: { score: p[s.id]?.score ?? hw.maxScore, feedback: e.target.value },
                              }))
                            }
                            className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <button type="button" onClick={() => handleEvaluate(s.id)} className={btnPrimaryCls}>
                            Grade
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Score: {s.score}/{hw.maxScore} · {s.feedback}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal open={hwModal} onClose={() => setHwModal(false)} title="Create Homework & Study Resource">
        <form onSubmit={handleCreateHw} className="space-y-3">
          <input required placeholder="Assignment Title" value={hwForm.title} onChange={(e) => setHwForm({ ...hwForm, title: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-3 gap-2">
            <input required placeholder="Class" value={hwForm.className} onChange={(e) => setHwForm({ ...hwForm, className: e.target.value })} className={inputCls} />
            <input required placeholder="Subject" value={hwForm.subjectName} onChange={(e) => setHwForm({ ...hwForm, subjectName: e.target.value })} className={inputCls} />
            <input required placeholder="Chapter" value={hwForm.chapter} onChange={(e) => setHwForm({ ...hwForm, chapter: e.target.value })} className={inputCls} />
          </div>
          <textarea required rows={3} placeholder="Instructions & learning objectives" value={hwForm.description} onChange={(e) => setHwForm({ ...hwForm, description: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required value={hwForm.dueDate} onChange={(e) => setHwForm({ ...hwForm, dueDate: e.target.value })} className={inputCls} />
            <input type="number" min={5} max={200} value={hwForm.maxScore} onChange={(e) => setHwForm({ ...hwForm, maxScore: Number(e.target.value) })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setHwModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Publish Homework</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!subModalFor} onClose={() => setSubModalFor(null)} title="Submit Assignment">
        <form onSubmit={handleSubmitHw} className="space-y-3">
          <textarea required rows={4} placeholder="Write your solution summary or notes..." value={subText} onChange={(e) => setSubText(e.target.value)} className={inputCls} />
          <input placeholder="Attachment filename (e.g., lab_report.pdf)" value={subFile} onChange={(e) => setSubFile(e.target.value)} className={inputCls} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSubModalFor(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Submit</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
