import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertTriangle, Calendar, CheckCircle2, Clock, Download, Edit3, Plus, Printer, RefreshCw } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { db } from '../lib/firebase.ts';
import { exportToExcel, printDocument } from '../lib/exportUtils.ts';
import { computeDailyTimings, formatTime12h } from '../lib/schoolConfig.ts';
import { seedSchoolResources } from '../lib/seedData.ts';
import {
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';
import type { TimetableConflict, TimetableSlot } from '../types/erp.ts';

const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const TimetableModule: React.FC = () => {
  const {
    user,
    activeSchool,
    activeSchoolId,
    classes,
    subjects,
    staff,
    classrooms,
    timetables,
    createRecord,
    updateRecord,
    logAudit,
  } = useErp();

  const [workingDays, setWorkingDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  const [startTime, setStartTime] = useState<string>('08:30');
  const [periodsPerDay, setPeriodsPerDay] = useState<number>(8);
  const [periodMinutes, setPeriodMinutes] = useState<number>(45);
  const [lunchAfterPeriod, setLunchAfterPeriod] = useState<number>(4);
  const [lunchMinutes, setLunchMinutes] = useState<number>(45);
  const [saturdayHalfDay, setSaturdayHalfDay] = useState<boolean>(true);
  const [saturdayPeriods, setSaturdayPeriods] = useState<number>(4);

  const [viewMode, setViewMode] = useState<'class' | 'teacher' | 'room'>('class');
  const [selectedEntity, setSelectedEntity] = useState<string>('');
  const [teacherUnavailable, setTeacherUnavailable] = useState<Record<string, string[]>>({});
  const [conflicts, setConflicts] = useState<TimetableConflict[]>([]);
  const [generating, setGenerating] = useState(false);

  const [editSlot, setEditSlot] = useState<TimetableSlot | null>(null);
  const [configModal, setConfigModal] = useState<'subject' | 'room' | 'class' | null>(null);
  const [newSub, setNewSub] = useState({ code: '', name: '', department: 'Sciences', periodsPerWeek: 4, requiresLab: false, isPractical: false });
  const [newRoom, setNewRoom] = useState({ roomNumber: '', building: 'North Hall', roomType: 'Lecture', capacity: 36 });
  const [newClass, setNewClass] = useState({ name: 'Grade 10', section: 'C', capacity: 30 });
  const [classFormError, setClassFormError] = useState('');

  useEffect(() => {
    if (!activeSchool) return;
    setWorkingDays(activeSchool.workingDays?.length ? activeSchool.workingDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    setStartTime(activeSchool.startTime || '08:30');
    setPeriodsPerDay(activeSchool.periodsPerDay || 8);
    setPeriodMinutes(activeSchool.periodMinutes || 45);
    setLunchAfterPeriod(activeSchool.lunchAfterPeriod || 4);
    setLunchMinutes(activeSchool.lunchMinutes || 45);
    setSaturdayHalfDay(activeSchool.saturdayHalfDay ?? true);
    setSaturdayPeriods(activeSchool.saturdayPeriods ?? activeSchool.lunchAfterPeriod ?? 4);
  }, [activeSchool?.id]);

  const teachers = useMemo(
    () => staff.filter((s) => s.status === 'Active' && s.maxWeeklyPeriods > 0),
    [staff]
  );

  const activeTimetable = timetables[0] || null;
  const activeSlots = activeTimetable?.slots ?? [];

  const liveTimings = useMemo(
    () =>
      computeDailyTimings({
        startTime,
        periodsPerDay,
        periodMinutes,
        lunchAfterPeriod,
        lunchMinutes,
      }),
    [startTime, periodsPerDay, periodMinutes, lunchAfterPeriod, lunchMinutes]
  );

  const tableTimings = useMemo(
    () =>
      computeDailyTimings({
        startTime: activeTimetable?.startTime || startTime,
        periodsPerDay: activeTimetable?.periodsPerDay || periodsPerDay,
        periodMinutes: activeTimetable?.periodMinutes || periodMinutes,
        lunchAfterPeriod: activeTimetable?.lunchAfterPeriod || lunchAfterPeriod,
        lunchMinutes: activeTimetable?.lunchMinutes || lunchMinutes,
      }),
    [activeTimetable, startTime, periodsPerDay, periodMinutes, lunchAfterPeriod, lunchMinutes]
  );

  const uniqueClasses = useMemo(() => {
    const seen = new Map<string, (typeof classes)[number]>();
    for (const c of classes) {
      const key = `${c.name.trim()}-${c.section.trim()}`;
      if (!seen.has(key)) seen.set(key, c);
    }
    return Array.from(seen.values());
  }, [classes]);

  const classKeys = useMemo(() => {
    return Array.from(new Set(uniqueClasses.map((c) => `${c.name.trim()}-${c.section.trim()}`))).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [uniqueClasses]);

  const effectiveSelected = useMemo(() => {
    if (viewMode === 'class') {
      return selectedEntity && classKeys.includes(selectedEntity) ? selectedEntity : classKeys[0] || '';
    }
    if (viewMode === 'teacher') {
      return selectedEntity && teachers.some((t) => t.id === selectedEntity) ? selectedEntity : teachers[0]?.id || '';
    }
    return selectedEntity && classrooms.some((r) => r.id === selectedEntity) ? selectedEntity : classrooms[0]?.id || '';
  }, [viewMode, selectedEntity, classKeys, teachers, classrooms]);

  const handleGenerate = async () => {
    setGenerating(true);
    setConflicts([]);
    try {
      const safePeriods = Math.max(4, Math.min(12, Math.round(periodsPerDay)));
      const safePeriodMins = Math.max(15, Math.min(120, Math.round(periodMinutes)));
      const safeLunchAfter = Math.max(1, Math.min(safePeriods - 1, Math.round(lunchAfterPeriod)));
      const safeLunchMins = Math.max(10, Math.min(90, Math.round(lunchMinutes)));
      const safeSatPeriods = Math.max(1, Math.min(Math.min(8, safePeriods), Math.round(saturdayPeriods)));

      const payload = {
        shift: 'Combined',
        workingDays,
        periodsPerDay: safePeriods,
        lunchAfterPeriod: safeLunchAfter,
        saturdayHalfDay,
        saturdayPeriods: safeSatPeriods,
        classes: uniqueClasses,
        subjects,
        teachers: teachers.map((t) => ({
          id: t.id,
          fullName: t.fullName,
          subjects: t.subjects,
          maxWeeklyPeriods: t.maxWeeklyPeriods,
          unavailableSlots: teacherUnavailable[t.id] || [],
        })),
        classrooms,
      };
      const res = await fetch('/api/timetable/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setConflicts([{ type: 'CAPACITY_SHORTAGE', message: data.error || 'Timetable solver failed.' }]);
        return;
      }
      if (!data.feasible) {
        setConflicts(data.conflicts || []);
        return;
      }

      const scheduleMeta = {
        name: 'Combined Morning & Afternoon Schedule',
        shift: 'Combined (Morning & Afternoon)',
        workingDays,
        periodsPerDay: safePeriods,
        lunchAfterPeriod: safeLunchAfter,
        startTime,
        endTime: liveTimings.computedEndTime,
        periodMinutes: safePeriodMins,
        lunchMinutes: safeLunchMins,
        saturdayHalfDay,
        saturdayPeriods: safeSatPeriods,
        slots: data.slots,
        status: 'Published' as const,
      };

      if (activeTimetable) {
        await updateRecord('timetables', activeTimetable.id, scheduleMeta);
      } else {
        await createRecord('timetables', {
          ...scheduleMeta,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (activeSchoolId) {
        await updateDoc(doc(db, 'schools', activeSchoolId), {
          workingDays,
          periodsPerDay: safePeriods,
          periodMinutes: safePeriodMins,
          startTime,
          endTime: liveTimings.computedEndTime,
          lunchAfterPeriod: safeLunchAfter,
          lunchMinutes: safeLunchMins,
          saturdayHalfDay,
          saturdayPeriods: safeSatPeriods,
          updatedAt: serverTimestamp(),
        });
      }

      await logAudit(
        'TIMETABLE_GENERATED',
        'Timetable',
        `Solved ${data.slots.length} combined Morning + Afternoon periods (${formatTime12h(startTime)} – ${formatTime12h(liveTimings.computedEndTime)}${saturdayHalfDay && workingDays.includes('Sat') ? `, Sat half day P1–P${safeSatPeriods}` : ''}).`
      );
    } finally {
      setGenerating(false);
    }
  };

  const isSaturdayDay = (day: string) => {
    const normalized = day.trim().toLowerCase();
    return normalized === 'sat' || normalized === 'saturday';
  };
  const effectiveSatHalfDay = activeTimetable?.saturdayHalfDay ?? saturdayHalfDay;
  const effectiveSatPeriods = Math.min(
    activeTimetable?.periodsPerDay || periodsPerDay,
    activeTimetable?.saturdayPeriods ?? saturdayPeriods
  );
  const isHalfDayOffCell = (day: string, period: number) =>
    effectiveSatHalfDay && isSaturdayDay(day) && period > effectiveSatPeriods;

  const handleSaveManualEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSlot || !activeTimetable) return;
    const updatedSlots = activeSlots.map((s) => (s.id === editSlot.id ? editSlot : s));

    const res = await fetch('/api/timetable/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slots: updatedSlots,
        teachers: teachers.map((t) => ({
          id: t.id,
          fullName: t.fullName,
          subjects: t.subjects,
          maxWeeklyPeriods: t.maxWeeklyPeriods,
          unavailableSlots: teacherUnavailable[t.id] || [],
        })),
        classrooms,
        subjects,
        saturdayHalfDay: effectiveSatHalfDay,
        saturdayPeriods: effectiveSatPeriods,
      }),
    });
    const validation = await res.json();
    if (!validation.valid) {
      setConflicts(validation.conflicts || []);
      return;
    }

    setConflicts([]);
    await updateRecord('timetables', activeTimetable.id, { slots: updatedSlots });
    await logAudit('TIMETABLE_EDITED', 'Timetable', `Validated & saved manual update on ${editSlot.day} P${editSlot.period}`);
    setEditSlot(null);
  };

  const getSlotForCell = (day: string, period: number) => {
    return activeSlots.find((s) => {
      if (s.day !== day || s.period !== period) return false;
      if (viewMode === 'class') return `${s.className}-${s.section}` === effectiveSelected;
      if (viewMode === 'teacher') return s.teacherId === effectiveSelected;
      return s.roomId === effectiveSelected;
    });
  };

  const handleExportExcel = () => {
    const days = activeTimetable?.workingDays || workingDays;
    const lunchAfter = activeTimetable?.lunchAfterPeriod || lunchAfterPeriod;
    const headers = [
      'Period / Session',
      'Timing',
      ...days.map((d) => (effectiveSatHalfDay && isSaturdayDay(d) ? `${d} (Half Day)` : d)),
    ];
    const rows: Array<Array<string | number>> = [];
    for (const pt of tableTimings.periods) {
      rows.push([
        `P${pt.period} (${pt.session})`,
        `${formatTime12h(pt.start)} – ${formatTime12h(pt.end)}`,
        ...days.map((d) => {
          if (isHalfDayOffCell(d, pt.period)) return 'Half Day Off';
          const slot = getSlotForCell(d, pt.period);
          return slot ? `${slot.subjectName} (${slot.teacherName} · Rm ${slot.roomNumber})` : 'Free';
        }),
      ]);
      if (pt.period === lunchAfter) {
        rows.push([
          'Lunch Break',
          `${formatTime12h(tableTimings.lunchStart)} – ${formatTime12h(tableTimings.lunchEnd)}`,
          ...days.map((d) =>
            effectiveSatHalfDay && isSaturdayDay(d) && effectiveSatPeriods <= lunchAfter
              ? 'Half Day Dismissed'
              : 'Lunch & Mid-Day Recess'
          ),
        ]);
      }
    }
    exportToExcel(
      'timetable-schedule.xls',
      `${activeSchool?.name || 'School'} Combined Timetable (${effectiveSelected})`,
      headers,
      rows
    );
  };

  const handlePrintPdf = () => {
    const days = activeTimetable?.workingDays || workingDays;
    const lunchAfter = activeTimetable?.lunchAfterPeriod || lunchAfterPeriod;
    const bodyRows = tableTimings.periods
      .map((pt) => {
        const mainRow = `<tr><td><strong>P${pt.period}</strong> · ${pt.session}<br/><small>${formatTime12h(pt.start)} – ${formatTime12h(pt.end)}</small></td>${days
          .map((d) => {
            if (isHalfDayOffCell(d, pt.period)) {
              return '<td style="color:#94a3b8;font-style:italic;">Half Day Off</td>';
            }
            const slot = getSlotForCell(d, pt.period);
            return `<td>${slot ? `<strong>${slot.subjectName}</strong><br/>${slot.teacherName} · Rm ${slot.roomNumber}` : '—'}</td>`;
          })
          .join('')}</tr>`;
        const lunchRow =
          pt.period === lunchAfter
            ? `<tr><td colspan="${days.length + 1}" style="text-align:center;background:#f1f5f9;"><strong>Lunch & Mid-Day Recess</strong> (${formatTime12h(tableTimings.lunchStart)} – ${formatTime12h(tableTimings.lunchEnd)})</td></tr>`
            : '';
        return mainRow + lunchRow;
      })
      .join('');
    printDocument(
      `Timetable — ${effectiveSelected}`,
      `<h1>${activeSchool?.name || 'Academia Nova'} — Combined Daily Timetable</h1><p class="meta">Perspective: ${viewMode.toUpperCase()} (${effectiveSelected}) · Mon–Fri: ${formatTime12h(activeTimetable?.startTime || startTime)} – ${formatTime12h(tableTimings.computedEndTime)}${effectiveSatHalfDay && days.some(isSaturdayDay) ? ` · Sat Half Day: P1–P${effectiveSatPeriods}` : ''}</p><table><thead><tr><th>Period & Time</th>${days.map((d) => `<th>${effectiveSatHalfDay && isSaturdayDay(d) ? `${d} (Half Day)` : d}</th>`).join('')}</tr></thead><tbody>${bodyRows}</tbody></table>`
    );
  };

  const toggleDay = (day: string) => {
    setWorkingDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automatic Constraint-Based Timetable Engine"
        subtitle="Generates a unified Morning & Afternoon daily timetable based on school timings with zero teacher, room, or lab conflicts."
        actions={
          <>
            <button type="button" onClick={handleExportExcel} className={btnSecondaryCls} disabled={activeSlots.length === 0}>
              <Download className="w-3.5 h-3.5" />
              Excel (.xls)
            </button>
            <button type="button" onClick={handlePrintPdf} className={btnSecondaryCls} disabled={activeSlots.length === 0}>
              <Printer className="w-3.5 h-3.5" />
              PDF / Print
            </button>
            <button type="button" onClick={handleGenerate} disabled={generating} className={btnPrimaryCls}>
              <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
              {generating ? 'Solving Constraints...' : 'Auto-Generate Timetable'}
            </button>
          </>
        }
      />

      {conflicts.length > 0 && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Hard Constraint Conflict Detected — Timetable Not Applied
          </div>
          <ul className="space-y-1 text-xs text-red-700 dark:text-red-300 list-disc pl-5">
            {conflicts.map((c, idx) => (
              <li key={idx}>
                <span className="font-mono font-semibold">{c.type}</span>: {c.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {conflicts.length === 0 && activeSlots.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl text-xs text-emerald-800 dark:text-emerald-300">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Combined Morning & Afternoon timetable active ({formatTime12h(activeTimetable?.startTime || startTime)} –{' '}
            {formatTime12h(tableTimings.computedEndTime)}) · {activeSlots.length} periods verified conflict-free.
          </span>
          <StatusLabel status={activeTimetable?.status || 'Published'} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              School Timings & Solver
            </h2>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setConfigModal('class')} className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">+ Class</button>
              <button type="button" onClick={() => setConfigModal('subject')} className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">+ Subject</button>
              <button type="button" onClick={() => setConfigModal('room')} className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">+ Room</button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">School Start Time</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Period Duration (min)</label>
              <input
                type="number"
                min={15}
                max={120}
                value={periodMinutes}
                onChange={(e) => setPeriodMinutes(Number(e.target.value) || 45)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block font-medium mb-1">Periods/Day</label>
              <input
                type="number"
                min={4}
                max={12}
                value={periodsPerDay}
                onChange={(e) => {
                  const nextP = Math.max(4, Math.min(12, Number(e.target.value) || 8));
                  setPeriodsPerDay(nextP);
                  setLunchAfterPeriod((prev) => Math.min(prev, nextP - 1));
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Lunch After P</label>
              <input
                type="number"
                min={1}
                max={Math.max(1, periodsPerDay - 1)}
                value={lunchAfterPeriod}
                onChange={(e) => setLunchAfterPeriod(Number(e.target.value) || 4)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Lunch (min)</label>
              <input
                type="number"
                min={10}
                max={90}
                value={lunchMinutes}
                onChange={(e) => setLunchMinutes(Number(e.target.value) || 45)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            <div className="flex justify-between">
              <span className="font-medium">Morning Session (P1–P{lunchAfterPeriod})</span>
              <span className="font-mono">{formatTime12h(startTime)} – {formatTime12h(liveTimings.morningEnd)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-medium">Lunch Break ({lunchMinutes}m)</span>
              <span className="font-mono">{formatTime12h(liveTimings.lunchStart)} – {formatTime12h(liveTimings.lunchEnd)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-medium">Afternoon Session (P{lunchAfterPeriod + 1}–P{periodsPerDay})</span>
              <span className="font-mono">{formatTime12h(liveTimings.afternoonStart)} – {formatTime12h(liveTimings.computedEndTime)}</span>
            </div>
            {workingDays.includes('Sat') && saturdayHalfDay && (
              <div className="flex justify-between text-blue-700 dark:text-blue-400">
                <span className="font-medium">Saturday Half Day (P1–P{Math.min(periodsPerDay, saturdayPeriods)})</span>
                <span className="font-mono">
                  {formatTime12h(startTime)} –{' '}
                  {formatTime12h(
                    liveTimings.periods[Math.min(periodsPerDay, saturdayPeriods) - 1]?.end || liveTimings.morningEnd
                  )}
                </span>
              </div>
            )}
          </div>

          <div className="text-xs space-y-2.5">
            <div>
              <label className="block font-medium mb-1.5">School Working Days</label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_DAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                      workingDays.includes(day)
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>

            {workingDays.includes('Sat') && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={saturdayHalfDay}
                    onChange={(e) => setSaturdayHalfDay(e.target.checked)}
                    className="accent-blue-700"
                  />
                  Saturday Half Day
                </label>
                {saturdayHalfDay && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Periods:</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.min(8, periodsPerDay)}
                      value={saturdayPeriods}
                      onChange={(e) => setSaturdayPeriods(Math.max(1, Math.min(8, Number(e.target.value) || 4)))}
                      className="w-14 px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Resource Summary</span>
              {classes.length === 0 && user && activeSchoolId && (
                <button
                  type="button"
                  onClick={() => seedSchoolResources(activeSchoolId, user.uid, user.displayName || 'Director')}
                  className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Load Grades 1–12 Defaults
                </button>
              )}
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400 tabular-nums">
              <span>All School Classes (Combined Day)</span>
              <span className="font-mono">{uniqueClasses.length}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400 tabular-nums">
              <span>Curriculum Subjects</span>
              <span className="font-mono">
                {subjects.length} ({subjects.reduce((a, b) => a + b.periodsPerWeek, 0)} periods/wk)
              </span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400 tabular-nums">
              <span>Available Rooms / Labs</span>
              <span className="font-mono">{classrooms.filter((r) => r.available).length}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400 tabular-nums">
              <span>Active Teaching Faculty</span>
              <span className="font-mono">{teachers.length}</span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs space-y-2">
            <div className="font-semibold">Test Teacher Unavailability Constraint</div>
            <p className="text-[11px] text-slate-500">Block Mon-P1 for a teacher to test solver adaptation:</p>
            {teachers.slice(0, 3).map((t) => {
              const blocked = (teacherUnavailable[t.id] || []).includes('Mon-1');
              return (
                <label key={t.id} className="flex items-center justify-between cursor-pointer py-0.5">
                  <span className="truncate">{t.fullName}</span>
                  <input
                    type="checkbox"
                    checked={blocked}
                    onChange={() => {
                      setTeacherUnavailable((prev) => {
                        const list = prev[t.id] || [];
                        return {
                          ...prev,
                          [t.id]: blocked ? list.filter((x) => x !== 'Mon-1') : [...list, 'Mon-1'],
                        };
                      });
                    }}
                    className="accent-blue-700"
                  />
                </label>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg w-fit">
              {(
                [
                  ['class', 'Class-wise'],
                  ['teacher', 'Teacher-wise'],
                  ['room', 'Classroom-wise'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setViewMode(mode);
                    setSelectedEntity('');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    viewMode === mode
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={effectiveSelected}
              onChange={(e) => setSelectedEntity(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {viewMode === 'class' &&
                classKeys.map((ck) => (
                  <option key={ck} value={ck}>
                    {ck}
                  </option>
                ))}
              {viewMode === 'teacher' &&
                teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              {viewMode === 'room' &&
                classrooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.roomNumber} ({r.roomType})
                  </option>
                ))}
            </select>
          </div>

          {activeSlots.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500 space-y-3">
              <Calendar className="w-8 h-8 mx-auto text-slate-400" />
              <div>No timetable generated yet. Configure school timings and click "Auto-Generate Timetable".</div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="px-3 py-2.5 font-medium">Period & Timing</th>
                    {(activeTimetable?.workingDays || workingDays).map((day) => (
                      <th key={day} className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {day}
                        {effectiveSatHalfDay && isSaturdayDay(day) && (
                          <span className="ml-1 text-[10px] font-normal text-blue-700 dark:text-blue-400">
                            (Half Day)
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tableTimings.periods.map((pt) => (
                    <React.Fragment key={pt.period}>
                      <tr>
                        <td className="px-3 py-3 whitespace-nowrap align-top">
                          <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                            P{pt.period} · <span className="font-sans text-[11px] font-medium text-blue-700 dark:text-blue-400">{pt.session}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {formatTime12h(pt.start)} – {formatTime12h(pt.end)}
                          </div>
                        </td>
                        {(activeTimetable?.workingDays || workingDays).map((day) => {
                          if (isHalfDayOffCell(day, pt.period)) {
                            return (
                              <td key={day} className="px-2 py-2 align-middle min-w-[130px] bg-slate-50/50 dark:bg-slate-950/30">
                                <div className="p-2 text-[11px] italic text-slate-400 dark:text-slate-500">Half Day Off</div>
                              </td>
                            );
                          }
                          const slot = getSlotForCell(day, pt.period);
                          return (
                            <td key={day} className="px-2 py-2 align-top min-w-[130px]">
                              {slot ? (
                                <button
                                  type="button"
                                  onClick={() => setEditSlot(slot)}
                                  className="w-full text-left p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600 transition-colors cursor-pointer bg-slate-50/70 dark:bg-slate-950/60"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {slot.subjectName}
                                    </span>
                                    <Edit3 className="w-3 h-3 text-slate-400 shrink-0" />
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {viewMode === 'teacher'
                                      ? `${slot.className}-${slot.section}`
                                      : slot.teacherName}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                                    Rm {slot.roomNumber} {slot.isPractical ? '· Lab' : ''}
                                  </div>
                                </button>
                              ) : (
                                <div className="p-2 text-[11px] text-slate-400">Free</div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                      {pt.period === (activeTimetable?.lunchAfterPeriod || lunchAfterPeriod) && (
                        <tr className="bg-slate-100/70 dark:bg-slate-800/40">
                          <td
                            colSpan={(activeTimetable?.workingDays || workingDays).length + 1}
                            className="px-3 py-1.5 text-center text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums"
                          >
                            Lunch & Mid-Day Recess · {formatTime12h(tableTimings.lunchStart)} – {formatTime12h(tableTimings.lunchEnd)} (Transitions Morning → Afternoon Session)
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={!!editSlot}
        onClose={() => setEditSlot(null)}
        title="Manual Timetable Slot Editor"
        subtitle="Changes are validated against all teacher, room, lab, and workload hard constraints."
      >
        {editSlot && (
          <form onSubmit={handleSaveManualEdit} className="space-y-4">
            <div className="text-xs text-slate-500">
              {editSlot.className}-{editSlot.section} · {editSlot.day} Period {editSlot.period}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Teacher</label>
              <select
                value={editSlot.teacherId}
                onChange={(e) => {
                  const t = teachers.find((x) => x.id === e.target.value);
                  if (t) setEditSlot({ ...editSlot, teacherId: t.id, teacherName: t.fullName });
                }}
                className={inputCls}
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName} ({t.subjects.join(', ')})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Classroom / Laboratory</label>
              <select
                value={editSlot.roomId}
                onChange={(e) => {
                  const r = classrooms.find((x) => x.id === e.target.value);
                  if (r) setEditSlot({ ...editSlot, roomId: r.id, roomNumber: r.roomNumber });
                }}
                className={inputCls}
              >
                {classrooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.roomNumber} · {r.roomType}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditSlot(null)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" className={btnPrimaryCls}>
                Validate & Save Change
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={configModal === 'subject'}
        onClose={() => setConfigModal(null)}
        title="Add Curriculum Subject"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await createRecord('subjects', {
              ...newSub,
              periodsPerWeek: Math.round(Number(newSub.periodsPerWeek) || 4),
              createdAt: serverTimestamp(),
            });
            setConfigModal(null);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Code (BIO101)" value={newSub.code} onChange={(e) => setNewSub({ ...newSub, code: e.target.value })} className={inputCls} />
            <input required placeholder="Subject Name" value={newSub.name} onChange={(e) => setNewSub({ ...newSub, name: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Department" value={newSub.department} onChange={(e) => setNewSub({ ...newSub, department: e.target.value })} className={inputCls} />
            <input type="number" min={1} max={12} value={newSub.periodsPerWeek} onChange={(e) => setNewSub({ ...newSub, periodsPerWeek: Number(e.target.value) })} className={inputCls} />
          </div>
          <div className="flex gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={newSub.requiresLab} onChange={(e) => setNewSub({ ...newSub, requiresLab: e.target.checked })} />
              Requires Laboratory
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={newSub.isPractical} onChange={(e) => setNewSub({ ...newSub, isPractical: e.target.checked })} />
              Double-Period Practical
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setConfigModal(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}><Plus className="w-3.5 h-3.5" /> Add Subject</button>
          </div>
        </form>
      </Modal>

      <Modal open={configModal === 'room'} onClose={() => setConfigModal(null)} title="Add Classroom or Lab">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await createRecord('classrooms', {
              ...newRoom,
              capacity: Math.round(Number(newRoom.capacity) || 35),
              available: true,
              createdAt: serverTimestamp(),
            });
            setConfigModal(null);
          }}
          className="space-y-3"
        >
          <input required placeholder="Room Number (e.g., 104)" value={newRoom.roomNumber} onChange={(e) => setNewRoom({ ...newRoom, roomNumber: e.target.value })} className={inputCls} />
          <input required placeholder="Building" value={newRoom.building} onChange={(e) => setNewRoom({ ...newRoom, building: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <select value={newRoom.roomType} onChange={(e) => setNewRoom({ ...newRoom, roomType: e.target.value })} className={inputCls}>
              <option value="Lecture">Lecture</option>
              <option value="Science Lab">Science Lab</option>
              <option value="Computer Lab">Computer Lab</option>
              <option value="Auditorium">Auditorium</option>
            </select>
            <input type="number" min={10} max={200} value={newRoom.capacity} onChange={(e) => setNewRoom({ ...newRoom, capacity: Number(e.target.value) })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setConfigModal(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Add Room</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={configModal === 'class'}
        onClose={() => {
          setConfigModal(null);
          setClassFormError('');
        }}
        title="Add Class & Section"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cleanName = newClass.name.trim();
            const cleanSection = newClass.section.trim().toUpperCase();
            if (classKeys.some((ck) => ck.toLowerCase() === `${cleanName}-${cleanSection}`.toLowerCase())) {
              setClassFormError(`${cleanName}-${cleanSection} is already configured.`);
              return;
            }
            setClassFormError('');
            await createRecord('classes', {
              name: cleanName,
              section: cleanSection,
              shift: 'Full Day',
              capacity: Math.round(Number(newClass.capacity) || 30),
              classTeacherId: teachers[0]?.id || '',
              createdAt: serverTimestamp(),
            });
            setConfigModal(null);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Class (Grade 10)" value={newClass.name} onChange={(e) => { setNewClass({ ...newClass, name: e.target.value }); setClassFormError(''); }} className={inputCls} />
            <input required placeholder="Section (C)" value={newClass.section} onChange={(e) => { setNewClass({ ...newClass, section: e.target.value }); setClassFormError(''); }} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Student Capacity</label>
            <input type="number" min={10} max={100} value={newClass.capacity} onChange={(e) => setNewClass({ ...newClass, capacity: Number(e.target.value) })} className={inputCls} />
          </div>
          {classFormError && (
            <p className="text-xs text-red-600 dark:text-red-400 font-medium">{classFormError}</p>
          )}
          <p className="text-[11px] text-slate-500">
            Classes run across both Morning & Afternoon sessions using the school&apos;s unified daily timings.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setConfigModal(null); setClassFormError(''); }} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Add Class</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
