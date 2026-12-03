import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { analyzeStudentRiskAI, askSchoolAssistantAI, generateQuestionPaperAI } from './src/server/geminiService.ts';
import { generateConstrainedTimetable, validateTimetableSlots } from './src/server/timetableSolver.ts';
import type { TimetableSlot } from './src/types/erp.ts';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.post('/api/timetable/generate', (req, res) => {
  try {
    const body = req.body;
    if (
      !body ||
      !Array.isArray(body.workingDays) ||
      !Array.isArray(body.classes) ||
      !Array.isArray(body.subjects) ||
      !Array.isArray(body.teachers) ||
      !Array.isArray(body.classrooms)
    ) {
      return res.status(400).json({ error: 'Invalid timetable input payload.' });
    }

    const result = generateConstrainedTimetable({
      shift: 'Combined',
      workingDays: body.workingDays,
      periodsPerDay: Number(body.periodsPerDay) || 8,
      lunchAfterPeriod: Number(body.lunchAfterPeriod) || 4,
      saturdayHalfDay: body.saturdayHalfDay !== false,
      saturdayPeriods: Number(body.saturdayPeriods) || Number(body.lunchAfterPeriod) || 4,
      classes: body.classes,
      subjects: body.subjects,
      teachers: body.teachers,
      classrooms: body.classrooms,
    });

    return res.json(result);
  } catch (error) {
    console.error('Timetable generation error:', error);
    return res.status(500).json({ error: 'Failed to run timetable constraint solver.' });
  }
});

app.post('/api/timetable/validate', (req, res) => {
  try {
    const { slots, teachers, classrooms, subjects, saturdayHalfDay, saturdayPeriods } = req.body ?? {};
    if (!Array.isArray(slots) || !Array.isArray(teachers) || !Array.isArray(classrooms) || !Array.isArray(subjects)) {
      return res.status(400).json({ error: 'Missing slots, teachers, classrooms, or subjects array.' });
    }
    const conflicts = validateTimetableSlots(slots as TimetableSlot[], teachers, classrooms, subjects, {
      saturdayHalfDay: Boolean(saturdayHalfDay),
      saturdayPeriods: Number(saturdayPeriods) || 4,
    });
    return res.json({ valid: conflicts.length === 0, conflicts });
  } catch (error) {
    console.error('Timetable validation error:', error);
    return res.status(500).json({ error: 'Failed to validate timetable slots.' });
  }
});

app.post('/api/substitute/recommend', (req, res) => {
  try {
    const { absentTeacherId, day, period, slots, staff } = req.body ?? {};
    if (!absentTeacherId || !day || !Array.isArray(slots) || !Array.isArray(staff)) {
      return res.status(400).json({ error: 'Missing required substitute matching parameters.' });
    }

    const absentTeacher = staff.find((s: { id: string }) => s.id === absentTeacherId);
    const busyTeacherIds = new Set(
      (slots as TimetableSlot[])
        .filter((sl) => sl.day === day && sl.period === Number(period))
        .map((sl) => sl.teacherId)
    );

    const slotLoad = new Map<string, number>();
    for (const sl of slots as TimetableSlot[]) {
      slotLoad.set(sl.teacherId, (slotLoad.get(sl.teacherId) ?? 0) + 1);
    }

    const candidates = staff
      .filter(
        (s: { id: string; status: string; maxWeeklyPeriods: number }) =>
          s.id !== absentTeacherId &&
          s.status === 'Active' &&
          s.maxWeeklyPeriods > 0 &&
          !busyTeacherIds.has(s.id)
      )
      .map((s: { id: string; fullName: string; department: string; subjects: string[]; maxWeeklyPeriods: number }) => {
        const currentLoad = slotLoad.get(s.id) ?? 0;
        const sameDept = absentTeacher && s.department === absentTeacher.department;
        const sharedSubjects = absentTeacher
          ? s.subjects.filter((sub: string) => absentTeacher.subjects.includes(sub))
          : [];
        const score = (sameDept ? 40 : 0) + sharedSubjects.length * 30 + Math.max(0, s.maxWeeklyPeriods - currentLoad);
        const reasonParts: string[] = ['Free during this period'];
        if (sharedSubjects.length > 0) reasonParts.push(`Qualified in ${sharedSubjects.join(', ')}`);
        else if (sameDept) reasonParts.push(`Same department (${s.department})`);
        reasonParts.push(`${currentLoad}/${s.maxWeeklyPeriods} weekly periods used`);

        return {
          teacherId: s.id,
          teacherName: s.fullName,
          department: s.department,
          score,
          reason: reasonParts.join(' · '),
        };
      })
      .sort((a: { score: number }, b: { score: number }) => b.score - a.score)
      .slice(0, 5);

    return res.json({ candidates });
  } catch (error) {
    console.error('Substitute recommendation error:', error);
    return res.status(500).json({ error: 'Failed to compute substitute recommendations.' });
  }
});

app.post('/api/ai/question-paper', async (req, res) => {
  try {
    const { subject, className, topic, difficulty, questionCount } = req.body ?? {};
    if (!subject || !className || !topic) {
      return res.status(400).json({ error: 'Subject, className, and topic are required.' });
    }
    const paper = await generateQuestionPaperAI({
      subject: String(subject).slice(0, 100),
      className: String(className).slice(0, 40),
      topic: String(topic).slice(0, 140),
      difficulty: String(difficulty || 'Medium').slice(0, 20),
      questionCount: Number(questionCount) || 5,
    });
    return res.json(paper);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI question paper generation failed.';
    return res.status(502).json({ error: message });
  }
});

app.post('/api/ai/student-risk', async (req, res) => {
  try {
    const { schoolName, studentsSummary } = req.body ?? {};
    if (!schoolName || !Array.isArray(studentsSummary)) {
      return res.status(400).json({ error: 'schoolName and studentsSummary array are required.' });
    }
    const analysis = await analyzeStudentRiskAI({ schoolName, studentsSummary });
    return res.json(analysis);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI academic risk analysis failed.';
    return res.status(502).json({ error: message });
  }
});

app.post('/api/ai/assistant', async (req, res) => {
  try {
    const { question, role, schoolContext } = req.body ?? {};
    if (!question || typeof question !== 'string') {
      return res.status(400).json({ error: 'Question string is required.' });
    }
    const result = await askSchoolAssistantAI({
      question: question.slice(0, 800),
      role: String(role || 'Administrator').slice(0, 60),
      schoolContext: String(schoolContext || '').slice(0, 3000),
    });
    return res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI assistant request failed.';
    return res.status(502).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        return res.sendFile(indexPath);
      }
      return res.status(404).send('Build output not found.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Academia Nova ERP running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
