import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { AlertCircle, BookOpen, BrainCircuit, CheckCircle2, Printer, Send, Sparkles } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { printDocument } from '../lib/exportUtils.ts';
import {
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';

interface GeneratedMcq {
  questionText: string;
  options: string[];
  correctIndex: number;
  marks: number;
  explanation?: string;
}

interface GeneratedShortAnswer {
  prompt: string;
  marks: number;
  rubric: string;
}

interface GeneratedPaper {
  paperTitle: string;
  instructions: string;
  mcqs: GeneratedMcq[];
  shortAnswers: GeneratedShortAnswer[];
}

interface StudentRiskAssessment {
  studentName: string;
  riskLevel: string;
  reasoning: string;
  recommendedAction: string;
}

interface RiskAnalysisResponse {
  cohortSummary: string;
  assessments: StudentRiskAssessment[];
}

interface ChatTurn {
  id: string;
  question: string;
  answer: string;
  timestamp: string;
}

export const AiIntelligenceModule: React.FC = () => {
  const {
    activeSchool,
    activeRole,
    students,
    staff,
    attendance,
    examMarks,
    feePayments,
    timetables,
    homework,
    createRecord,
    logAudit,
  } = useErp();

  const [tab, setTab] = useState<'risk' | 'paper' | 'assistant'>('risk');

  // Academic Risk State
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskError, setRiskError] = useState<string | null>(null);
  const [riskResult, setRiskResult] = useState<RiskAnalysisResponse | null>(null);

  // Question Paper Generator State
  const [paperForm, setPaperForm] = useState({
    subject: 'Mathematics',
    className: 'Grade 9',
    topic: 'Quadratic Equations & Factoring',
    difficulty: 'Medium',
    questionCount: 5,
  });
  const [paperLoading, setPaperLoading] = useState(false);
  const [paperError, setPaperError] = useState<string | null>(null);
  const [generatedPaper, setGeneratedPaper] = useState<GeneratedPaper | null>(null);
  const [savedToBankNotice, setSavedToBankNotice] = useState<string | null>(null);

  // Assistant State
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);

  const studentSignals = useMemo(() => {
    return students.map((stu) => {
      const stuAtt = attendance.filter((a) => a.subjectType === 'Student' && a.subjectId === stu.id);
      const presentCnt = stuAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
      const attendancePct = stuAtt.length > 0 ? Math.round((presentCnt / stuAtt.length) * 100) : 100;

      const stuMarks = examMarks.filter((m) => m.studentId === stu.id);
      const avgScorePct =
        stuMarks.length > 0
          ? Math.round(
              stuMarks.reduce((acc, m) => acc + (m.maxMarks > 0 ? (m.marksObtained / m.maxMarks) * 100 : 0), 0) /
                stuMarks.length
            )
          : 78;

      const pendingFees = feePayments
        .filter((f) => f.studentId === stu.id && f.status !== 'Paid')
        .reduce((acc, f) => acc + Math.max(0, f.netAmount - f.amountPaid), 0);

      return {
        id: stu.id,
        name: stu.fullName,
        className: `${stu.className}-${stu.section}`,
        attendancePct,
        avgScorePct,
        pendingFees: Math.round(pendingFees),
      };
    });
  }, [students, attendance, examMarks, feePayments]);

  const schoolContext = useMemo(() => {
    const collected = feePayments.reduce((acc, f) => acc + f.amountPaid, 0);
    const pending = feePayments.reduce((acc, f) => acc + Math.max(0, f.netAmount - f.amountPaid), 0);
    const publishedTt = timetables.find((t) => t.status === 'Published') || timetables[0];
    return [
      `Campus: ${activeSchool?.name || 'Academia Nova'} (${activeSchool?.code || 'ERP'})`,
      `Students: ${students.length}, Active Staff: ${staff.length}`,
      `Timetables: ${timetables.length} (${publishedTt ? `${publishedTt.slots.length} scheduled periods` : 'none'})`,
      `Homework Assigned: ${homework.length}`,
      `Fees Collected: $${collected}, Pending Receivables: $${pending}`,
      `Sample Student Signals: ${studentSignals
        .slice(0, 6)
        .map((s) => `${s.name}(${s.className}: Att ${s.attendancePct}%, Avg ${s.avgScorePct}%, Due $${s.pendingFees})`)
        .join('; ')}`,
    ].join('\n');
  }, [activeSchool, students.length, staff.length, timetables, homework.length, feePayments, studentSignals]);

  const handleRunRiskAnalysis = async () => {
    setRiskLoading(true);
    setRiskError(null);
    try {
      const resp = await fetch('/api/ai/student-risk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolName: activeSchool?.name || 'Academia Nova',
          studentsSummary: studentSignals.map(({ name, className, attendancePct, avgScorePct, pendingFees }) => ({
            name,
            className,
            attendancePct,
            avgScorePct,
            pendingFees,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to run AI risk diagnostics.');
      setRiskResult(data as RiskAnalysisResponse);
      await logAudit('AI_RISK_DIAGNOSTICS', 'AI Intelligence', `Analyzed ${studentSignals.length} students`);
    } catch (err) {
      setRiskError(err instanceof Error ? err.message : 'Unable to complete AI risk analysis.');
    } finally {
      setRiskLoading(false);
    }
  };

  const handleGeneratePaper = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaperLoading(true);
    setPaperError(null);
    setSavedToBankNotice(null);
    try {
      const resp = await fetch('/api/ai/question-paper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paperForm),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate question paper.');
      setGeneratedPaper(data as GeneratedPaper);
      await logAudit(
        'AI_PAPER_GENERATED',
        'AI Intelligence',
        `${paperForm.subject} (${paperForm.className}) — ${paperForm.topic}`
      );
    } catch (err) {
      setPaperError(err instanceof Error ? err.message : 'Failed to generate question paper.');
    } finally {
      setPaperLoading(false);
    }
  };

  const handleSaveMcqsToBank = async () => {
    if (!generatedPaper || !generatedPaper.mcqs?.length) return;
    let savedCount = 0;
    const diff =
      paperForm.difficulty === 'Easy' || paperForm.difficulty === 'Hard' ? paperForm.difficulty : 'Medium';
    for (const q of generatedPaper.mcqs) {
      const opts = (q.options || []).map((o) => String(o).trim()).filter(Boolean).slice(0, 6);
      if (opts.length < 2) continue;
      const safeIdx = Math.min(Math.max(Math.round(Number(q.correctIndex) || 0), 0), opts.length - 1);
      await createRecord('questionBank', {
        subjectName: paperForm.subject.slice(0, 100),
        className: paperForm.className.slice(0, 40),
        questionText: String(q.questionText).slice(0, 600),
        options: opts,
        correctIndex: safeIdx,
        difficulty: diff,
        marks: Math.min(Math.max(Math.round(Number(q.marks) || 2), 1), 100),
        createdAt: serverTimestamp(),
      });
      savedCount += 1;
    }
    await logAudit('QUESTION_BANK_AI_IMPORT', 'Examinations', `Saved ${savedCount} AI-generated MCQs`);
    setSavedToBankNotice(`Saved ${savedCount} questions to the Examinations Question Bank.`);
  };

  const handlePrintPaper = () => {
    if (!generatedPaper) return;
    const mcqHtml = (generatedPaper.mcqs || [])
      .map(
        (q, i) => `
        <div style="margin-bottom:14px;">
          <div><strong>Q${i + 1}.</strong> ${q.questionText} <em>(${q.marks} marks)</em></div>
          <ol type="A" style="margin:6px 0 0 20px;">
            ${(q.options || []).map((opt) => `<li>${opt}</li>`).join('')}
          </ol>
        </div>`
      )
      .join('');
    const shortHtml = (generatedPaper.shortAnswers || [])
      .map(
        (s, i) => `
        <div style="margin-bottom:14px;">
          <div><strong>S${i + 1}.</strong> ${s.prompt} <em>(${s.marks} marks)</em></div>
          <div class="meta">Grading Rubric: ${s.rubric}</div>
        </div>`
      )
      .join('');

    printDocument(
      generatedPaper.paperTitle || 'Exam Paper',
      `
      <h1>${activeSchool?.name || 'Academia Nova'} — Assessment Paper</h1>
      <h2>${generatedPaper.paperTitle || `${paperForm.subject} Assessment`}</h2>
      <p class="meta">Class: ${paperForm.className} · Subject: ${paperForm.subject} · Topic: ${paperForm.topic} · Difficulty: ${paperForm.difficulty}</p>
      <p>${generatedPaper.instructions || ''}</p>
      <h3>Section A: Multiple Choice Questions</h3>
      ${mcqHtml}
      <h3>Section B: Structured Short Answers</h3>
      ${shortHtml}
      `
    );
  };

  const askAssistant = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean) return;
    setChatLoading(true);
    setChatError(null);
    try {
      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          role: activeRole,
          schoolContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI Assistant request failed.');
      setChatTurns((prev) => [
        {
          id: `turn_${Date.now()}`,
          question: clean,
          answer: data.answer || 'No response returned.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev,
      ]);
      setChatInput('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach AI Assistant.');
    } finally {
      setChatLoading(false);
    }
  };

  const quickPrompts = [
    'Analyze our current timetable load and suggest workload improvements.',
    'Summarize fee collection bottlenecks and suggest parent reminder steps.',
    'Identify attendance patterns that need counselor follow-up.',
    'Draft a concise homework study plan guide for Grade 9 students.',
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Academic & Operations Intelligence"
        subtitle="Explainable student risk detection, curriculum question paper generation, and live campus analytics assistant."
      />

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            ['risk', 'Early Warning Risk Detection'],
            ['paper', 'Question Paper Generator'],
            ['assistant', 'Campus & Homework Assistant'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === k
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'risk' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <BrainCircuit className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Cohort Academic Risk Diagnostics
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Advisory analysis using attendance rate, exam scores, and fee status. Academic staff review and decide
                all student interventions.
              </p>
            </div>
            <button
              type="button"
              disabled={riskLoading || studentSignals.length === 0}
              onClick={handleRunRiskAnalysis}
              className={btnPrimaryCls}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {riskLoading ? 'Analyzing Cohort...' : 'Run AI Risk Diagnostics'}
            </button>
          </div>

          {riskError && (
            <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>{riskError}</div>
            </div>
          )}

          {riskResult && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI Advisory Summary</h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {riskResult.cohortSummary}
                </p>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(riskResult.assessments || []).map((a, idx) => (
                  <div key={idx} className="py-3.5 grid sm:grid-cols-12 gap-3 items-start text-xs">
                    <div className="sm:col-span-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{a.studentName}</div>
                      <StatusLabel
                        status={a.riskLevel}
                        tone={
                          a.riskLevel.toLowerCase().includes('high')
                            ? 'danger'
                            : a.riskLevel.toLowerCase().includes('medium')
                              ? 'warning'
                              : 'success'
                        }
                      />
                    </div>
                    <div className="sm:col-span-5 text-slate-600 dark:text-slate-300">{a.reasoning}</div>
                    <div className="sm:col-span-4 text-slate-800 dark:text-slate-200 font-medium">
                      {a.recommendedAction}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
              Live Student Telemetry Input ({studentSignals.length} students)
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Section</th>
                  <th className="px-4 py-3 font-medium text-right">Attendance</th>
                  <th className="px-4 py-3 font-medium text-right">Avg Exam Score</th>
                  <th className="px-4 py-3 font-medium text-right">Pending Dues</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {studentSignals.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium">{s.name}</td>
                    <td className="px-4 py-3">{s.className}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{s.attendancePct}%</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{s.avgScorePct}%</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">${s.pendingFees}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'paper' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleGeneratePaper}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Assessment Specification
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subject</label>
              <input
                required
                value={paperForm.subject}
                onChange={(e) => setPaperForm({ ...paperForm, subject: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Class / Grade</label>
              <input
                required
                value={paperForm.className}
                onChange={(e) => setPaperForm({ ...paperForm, className: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Syllabus Topic</label>
              <input
                required
                value={paperForm.topic}
                onChange={(e) => setPaperForm({ ...paperForm, topic: e.target.value })}
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Difficulty</label>
                <select
                  value={paperForm.difficulty}
                  onChange={(e) => setPaperForm({ ...paperForm, difficulty: e.target.value })}
                  className={inputCls}
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">MCQ Count</label>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={paperForm.questionCount}
                  onChange={(e) => setPaperForm({ ...paperForm, questionCount: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
            </div>
            <button type="submit" disabled={paperLoading} className={`${btnPrimaryCls} w-full`}>
              <Sparkles className="w-3.5 h-3.5" />
              {paperLoading ? 'Generating Assessment...' : 'Generate Exam Paper'}
            </button>

            {paperError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                {paperError}
              </div>
            )}
          </form>

          <div className="lg:col-span-8 space-y-4">
            {!generatedPaper ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                <h3 className="text-sm font-semibold">Generate a structured exam paper</h3>
                <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                  Configure the subject, grade, and syllabus topic to generate verified MCQs, answer explanations, and
                  short-answer grading rubrics ready for export or question-bank import.
                </p>
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="text-base font-semibold">{generatedPaper.paperTitle}</h2>
                    <p className="text-xs text-slate-500 mt-1">{generatedPaper.instructions}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button type="button" onClick={handleSaveMcqsToBank} className={btnSecondaryCls}>
                      Save MCQs to Bank
                    </button>
                    <button type="button" onClick={handlePrintPaper} className={btnPrimaryCls}>
                      <Printer className="w-3.5 h-3.5" />
                      Print PDF Paper
                    </button>
                  </div>
                </div>

                {savedToBankNotice && (
                  <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{savedToBankNotice}</span>
                  </div>
                )}

                <div className="space-y-4">
                  <h3 className="text-xs font-semibold text-slate-500">Multiple Choice Questions</h3>
                  {(generatedPaper.mcqs || []).map((q, idx) => (
                    <div key={idx} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex justify-between text-xs font-medium">
                        <span>
                          Q{idx + 1}. {q.questionText}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0 ml-3">{q.marks}m</span>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-1.5 text-xs">
                        {(q.options || []).map((opt, optIdx) => (
                          <div
                            key={optIdx}
                            className={`px-2.5 py-1.5 rounded border ${
                              optIdx === q.correctIndex
                                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 font-medium'
                                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}. {opt}
                          </div>
                        ))}
                      </div>
                      {q.explanation && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Key rationale: {q.explanation}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-3 pt-2">
                  <h3 className="text-xs font-semibold text-slate-500">Short-Answer Prompts & Rubrics</h3>
                  {(generatedPaper.shortAnswers || []).map((s, idx) => (
                    <div key={idx} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex justify-between text-xs font-medium">
                        <span>
                          S{idx + 1}. {s.prompt}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0 ml-3">{s.marks}m</span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Rubric: {s.rubric}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'assistant' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="text-sm font-semibold">Quick Operational Prompts</div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Grounded with live metrics for {activeSchool?.name || 'your active campus'}.
              </p>
              <div className="space-y-2">
                {quickPrompts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={chatLoading}
                    onClick={() => askAssistant(p)}
                    className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                askAssistant(chatInput);
              }}
              className="flex gap-2"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about timetable conflicts, attendance trends, homework support, or finances..."
                className={inputCls}
              />
              <button type="submit" disabled={chatLoading || !chatInput.trim()} className={btnPrimaryCls}>
                <Send className="w-3.5 h-3.5" />
                {chatLoading ? 'Thinking...' : 'Ask'}
              </button>
            </form>

            {chatError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                {chatError}
              </div>
            )}

            <div className="space-y-4">
              {chatTurns.map((t) => (
                <div key={t.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{t.question}</span>
                    <span className="font-mono text-slate-400 tabular-nums">{t.timestamp}</span>
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {t.answer}
                  </div>
                </div>
              ))}
              {chatTurns.length === 0 && (
                <div className="text-xs text-slate-500 py-6 text-center">
                  Enter a question above or select a quick operational prompt to consult the assistant.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
