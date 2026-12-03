import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Award, CheckCircle2, Plus, Printer } from 'lucide-react';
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

function computeGradeAndGpa(marks: number, maxMarks: number): { grade: string; gpa: number } {
  const pct = maxMarks > 0 ? (marks / maxMarks) * 100 : 0;
  if (pct >= 90) return { grade: 'A+', gpa: 4.0 };
  if (pct >= 85) return { grade: 'A', gpa: 3.8 };
  if (pct >= 80) return { grade: 'A-', gpa: 3.6 };
  if (pct >= 75) return { grade: 'B+', gpa: 3.3 };
  if (pct >= 70) return { grade: 'B', gpa: 3.0 };
  if (pct >= 60) return { grade: 'B-', gpa: 2.7 };
  if (pct >= 50) return { grade: 'C', gpa: 2.0 };
  if (pct >= 40) return { grade: 'D', gpa: 1.3 };
  return { grade: 'F', gpa: 0.0 };
}

export const ExaminationsModule: React.FC = () => {
  const { user, activeSchool, examinations, examMarks, questionBank, students, createRecord, logAudit } = useErp();

  const [tab, setTab] = useState<'exams' | 'marks' | 'merit' | 'quiz'>('exams');
  const [examModal, setExamModal] = useState(false);
  const [markModal, setMarkModal] = useState(false);
  const [qModal, setQModal] = useState(false);

  const [examForm, setExamForm] = useState({
    title: '',
    examType: 'Mid-Term' as 'Unit Test' | 'Mid-Term' | 'Final' | 'Online Quiz',
    className: 'Grade 9',
    subjectName: 'Mathematics',
    examDate: '2026-12-18',
    maxMarks: 100,
    passingMarks: 40,
  });

  const [markForm, setMarkForm] = useState({
    examId: examinations[0]?.id || '',
    studentId: students[0]?.id || '',
    marksObtained: 85,
  });

  const [qForm, setQForm] = useState({
    subjectName: 'Mathematics',
    className: 'Grade 9',
    questionText: '',
    optA: '',
    optB: '',
    optC: '',
    optD: '',
    correctIndex: 0,
    difficulty: 'Medium' as 'Easy' | 'Medium' | 'Hard',
    marks: 5,
  });

  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizScore, setQuizScore] = useState<string | null>(null);

  const meritList = useMemo(() => {
    const map = new Map<string, { studentId: string; studentName: string; className: string; totalObtained: number; totalMax: number; gpas: number[] }>();
    examMarks.forEach((m) => {
      const curr = map.get(m.studentId) || {
        studentId: m.studentId,
        studentName: m.studentName,
        className: m.className,
        totalObtained: 0,
        totalMax: 0,
        gpas: [],
      };
      curr.totalObtained += m.marksObtained;
      curr.totalMax += m.maxMarks;
      curr.gpas.push(m.gpa);
      map.set(m.studentId, curr);
    });
    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        pct: entry.totalMax > 0 ? Math.round((entry.totalObtained / entry.totalMax) * 1000) / 10 : 0,
        avgGpa: entry.gpas.length ? Math.round((entry.gpas.reduce((a, b) => a + b, 0) / entry.gpas.length) * 100) / 100 : 0,
      }))
      .sort((a, b) => b.pct - a.pct);
  }, [examMarks]);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRecord('examinations', {
      ...examForm,
      maxMarks: Math.round(Number(examForm.maxMarks) || 100),
      passingMarks: Math.round(Number(examForm.passingMarks) || 40),
      status: 'Scheduled',
      createdAt: serverTimestamp(),
    });
    await logAudit('EXAM_CREATED', 'Examinations', `Scheduled ${examForm.title} (${examForm.className})`);
    setExamModal(false);
  };

  const handleRecordMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const ex = examinations.find((x) => x.id === (markForm.examId || examinations[0]?.id));
    const stu = students.find((x) => x.id === (markForm.studentId || students[0]?.id));
    if (!ex || !stu) return;
    const obtained = Number(markForm.marksObtained) || 0;
    const { grade, gpa } = computeGradeAndGpa(obtained, ex.maxMarks);

    await createRecord('examMarks', {
      examId: ex.id,
      examTitle: ex.title,
      studentId: stu.id,
      studentName: stu.fullName,
      className: stu.className,
      subjectName: ex.subjectName,
      marksObtained: obtained,
      maxMarks: ex.maxMarks,
      grade,
      gpa,
      guardianUid: user.uid,
      studentUid: user.uid,
      createdAt: serverTimestamp(),
    });
    await logAudit('MARKS_RECORDED', 'Examinations', `${stu.fullName}: ${obtained}/${ex.maxMarks} (${grade})`);
    setMarkModal(false);
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRecord('questionBank', {
      subjectName: qForm.subjectName,
      className: qForm.className,
      questionText: qForm.questionText.trim(),
      options: [qForm.optA, qForm.optB, qForm.optC, qForm.optD].map((o) => o.trim()).filter(Boolean),
      correctIndex: Math.round(Number(qForm.correctIndex) || 0),
      difficulty: qForm.difficulty,
      marks: Math.round(Number(qForm.marks) || 5),
      createdAt: serverTimestamp(),
    });
    setQModal(false);
    setQForm({ subjectName: 'Mathematics', className: 'Grade 9', questionText: '', optA: '', optB: '', optC: '', optD: '', correctIndex: 0, difficulty: 'Medium', marks: 5 });
  };

  const handleGradeQuiz = () => {
    let earned = 0;
    let total = 0;
    questionBank.forEach((q) => {
      total += q.marks;
      if (quizAnswers[q.id] === q.correctIndex) earned += q.marks;
    });
    setQuizScore(`Scored ${earned} / ${total} (${total > 0 ? Math.round((earned / total) * 100) : 0}%)`);
  };

  const handlePrintReportCard = (studentId: string) => {
    const stu = students.find((s) => s.id === studentId);
    const marks = examMarks.filter((m) => m.studentId === studentId);
    if (!stu) return;
    const rows = marks
      .map(
        (m) =>
          `<tr><td>${m.examTitle}</td><td>${m.subjectName}</td><td>${m.marksObtained} / ${m.maxMarks}</td><td>${m.grade}</td><td>${m.gpa.toFixed(2)}</td></tr>`
      )
      .join('');
    printDocument(
      `Report Card — ${stu.fullName}`,
      `
      <h1>${activeSchool?.name || 'Academia Nova'} — Official Academic Report Card</h1>
      <p class="meta">Student: ${stu.fullName} (${stu.studentCode}) · Class: ${stu.className}-${stu.section}</p>
      <table>
        <thead><tr><th>Examination</th><th>Subject</th><th>Score</th><th>Grade</th><th>GPA</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      `
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examination & Assessment Management"
        subtitle="Schedule exams, enter subject marks with automatic GPA/grade calculation, generate merit ranks, report cards, and run online quizzes."
        actions={
          <>
            <button type="button" onClick={() => setMarkModal(true)} className={btnSecondaryCls}>
              Enter Marks
            </button>
            <button type="button" onClick={() => setExamModal(true)} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Schedule Exam
            </button>
          </>
        }
      />

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            ['exams', 'Exam Schedule'],
            ['marks', 'Marks & Grades'],
            ['merit', 'Merit List & Report Cards'],
            ['quiz', 'Question Bank & Online Quiz'],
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

      {tab === 'exams' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Exam Title</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Class & Subject</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium tabular-nums">Max / Pass</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {examinations.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3 font-medium">{ex.title}</td>
                  <td className="px-4 py-3">{ex.examType}</td>
                  <td className="px-4 py-3">{ex.className} · {ex.subjectName}</td>
                  <td className="px-4 py-3 tabular-nums">{ex.examDate}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{ex.maxMarks} / {ex.passingMarks}</td>
                  <td className="px-4 py-3"><StatusLabel status={ex.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'marks' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Exam</th>
                <th className="px-4 py-3 font-medium">Subject</th>
                <th className="px-4 py-3 font-medium text-right">Marks</th>
                <th className="px-4 py-3 font-medium text-right">Grade</th>
                <th className="px-4 py-3 font-medium text-right">GPA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {examMarks.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-medium">{m.studentName}</td>
                  <td className="px-4 py-3">{m.examTitle}</td>
                  <td className="px-4 py-3">{m.subjectName}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{m.marksObtained} / {m.maxMarks}</td>
                  <td className="px-4 py-3 text-right font-semibold">{m.grade}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{m.gpa.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'merit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Rank</th>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium text-right">Percentage</th>
                <th className="px-4 py-3 font-medium text-right">Cumulative GPA</th>
                <th className="px-4 py-3 font-medium text-right">Report Card</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {meritList.map((row, idx) => (
                <tr key={row.studentId}>
                  <td className="px-4 py-3 font-mono font-semibold tabular-nums">#{idx + 1}</td>
                  <td className="px-4 py-3 font-medium flex items-center gap-1.5">
                    {idx === 0 && <Award className="w-3.5 h-3.5 text-amber-500" />}
                    {row.studentName}
                  </td>
                  <td className="px-4 py-3">{row.className}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{row.pct}%</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{row.avgGpa.toFixed(2)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handlePrintReportCard(row.studentId)}
                      className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      PDF Report Card
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'quiz' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div className="text-xs text-slate-500">{questionBank.length} questions in bank</div>
            <button type="button" onClick={() => setQModal(true)} className={btnSecondaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Question
            </button>
          </div>
          <div className="space-y-3">
            {questionBank.map((q, idx) => (
              <div key={q.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Q{idx + 1} · {q.subjectName} · {q.difficulty}</span>
                  <span className="font-mono tabular-nums">{q.marks} marks</span>
                </div>
                <div className="text-sm font-medium">{q.questionText}</div>
                <div className="grid sm:grid-cols-2 gap-2 text-xs">
                  {q.options.map((opt, optIdx) => (
                    <label
                      key={optIdx}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                        quizAnswers[q.id] === optIdx
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q_${q.id}`}
                        checked={quizAnswers[q.id] === optIdx}
                        onChange={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4">
            <button type="button" onClick={handleGradeQuiz} className={btnPrimaryCls}>
              Submit & Auto-Grade Quiz
            </button>
            {quizScore && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                {quizScore}
              </span>
            )}
          </div>
        </div>
      )}

      <Modal open={examModal} onClose={() => setExamModal(false)} title="Schedule Examination">
        <form onSubmit={handleCreateExam} className="space-y-4">
          <input required placeholder="Examination Title" value={examForm.title} onChange={(e) => setExamForm({ ...examForm, title: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <select value={examForm.examType} onChange={(e) => setExamForm({ ...examForm, examType: e.target.value as typeof examForm.examType })} className={inputCls}>
              <option value="Unit Test">Unit Test</option>
              <option value="Mid-Term">Mid-Term</option>
              <option value="Final">Final</option>
              <option value="Online Quiz">Online Quiz</option>
            </select>
            <input type="date" required value={examForm.examDate} onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Class (Grade 9)" value={examForm.className} onChange={(e) => setExamForm({ ...examForm, className: e.target.value })} className={inputCls} />
            <input required placeholder="Subject" value={examForm.subjectName} onChange={(e) => setExamForm({ ...examForm, subjectName: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min={10} max={500} value={examForm.maxMarks} onChange={(e) => setExamForm({ ...examForm, maxMarks: Number(e.target.value) })} className={inputCls} />
            <input type="number" min={1} max={500} value={examForm.passingMarks} onChange={(e) => setExamForm({ ...examForm, passingMarks: Number(e.target.value) })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExamModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Exam</button>
          </div>
        </form>
      </Modal>

      <Modal open={markModal} onClose={() => setMarkModal(false)} title="Record Student Marks">
        <form onSubmit={handleRecordMark} className="space-y-4">
          <select value={markForm.examId || examinations[0]?.id || ''} onChange={(e) => setMarkForm({ ...markForm, examId: e.target.value })} className={inputCls}>
            {examinations.map((ex) => (
              <option key={ex.id} value={ex.id}>{ex.title} · {ex.subjectName}</option>
            ))}
          </select>
          <select value={markForm.studentId || students[0]?.id || ''} onChange={(e) => setMarkForm({ ...markForm, studentId: e.target.value })} className={inputCls}>
            {students.map((st) => (
              <option key={st.id} value={st.id}>{st.fullName} ({st.className})</option>
            ))}
          </select>
          <div>
            <label className="block text-xs font-medium mb-1">Marks Obtained</label>
            <input type="number" min={0} max={500} value={markForm.marksObtained} onChange={(e) => setMarkForm({ ...markForm, marksObtained: Number(e.target.value) })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMarkModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save & Calculate Grade</button>
          </div>
        </form>
      </Modal>

      <Modal open={qModal} onClose={() => setQModal(false)} title="Add Question Bank Item">
        <form onSubmit={handleAddQuestion} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Subject" value={qForm.subjectName} onChange={(e) => setQForm({ ...qForm, subjectName: e.target.value })} className={inputCls} />
            <input required placeholder="Class" value={qForm.className} onChange={(e) => setQForm({ ...qForm, className: e.target.value })} className={inputCls} />
          </div>
          <textarea required rows={2} placeholder="Question prompt" value={qForm.questionText} onChange={(e) => setQForm({ ...qForm, questionText: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="Option 1" value={qForm.optA} onChange={(e) => setQForm({ ...qForm, optA: e.target.value })} className={inputCls} />
            <input required placeholder="Option 2" value={qForm.optB} onChange={(e) => setQForm({ ...qForm, optB: e.target.value })} className={inputCls} />
            <input required placeholder="Option 3" value={qForm.optC} onChange={(e) => setQForm({ ...qForm, optC: e.target.value })} className={inputCls} />
            <input required placeholder="Option 4" value={qForm.optD} onChange={(e) => setQForm({ ...qForm, optD: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select value={qForm.correctIndex} onChange={(e) => setQForm({ ...qForm, correctIndex: Number(e.target.value) })} className={inputCls}>
              <option value={0}>Correct: Option 1</option>
              <option value={1}>Correct: Option 2</option>
              <option value={2}>Correct: Option 3</option>
              <option value={3}>Correct: Option 4</option>
            </select>
            <input type="number" min={1} max={20} value={qForm.marks} onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setQModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Add Question</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
