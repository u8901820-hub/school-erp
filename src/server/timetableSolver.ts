import type {
  Classroom,
  SchoolClass,
  StaffMember,
  Subject,
  TimetableConflict,
  TimetableSlot,
} from '../types/erp.ts';

export interface SolverTeacherInput extends Pick<StaffMember, 'id' | 'fullName' | 'subjects' | 'maxWeeklyPeriods'> {
  unavailableSlots?: string[];
}

export interface GenerateTimetableInput {
  shift?: string;
  workingDays: string[];
  periodsPerDay: number;
  lunchAfterPeriod: number;
  saturdayHalfDay?: boolean;
  saturdayPeriods?: number;
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: SolverTeacherInput[];
  classrooms: Classroom[];
}

export interface GenerateTimetableResult {
  feasible: boolean;
  slots: TimetableSlot[];
  conflicts: TimetableConflict[];
  summary: {
    totalSlotsPlaced: number;
    classesScheduled: number;
    utilizationPct: number;
  };
}

interface PlacementTask {
  classItem: SchoolClass;
  subject: Subject;
  blockSize: 1 | 2;
  eligibleTeachers: SolverTeacherInput[];
  eligibleRooms: Classroom[];
}

function getMatchingRoomTypes(subject: Subject): Classroom['roomType'][] {
  if (!subject.requiresLab) {
    return ['Lecture', 'Auditorium'];
  }
  const lower = subject.name.toLowerCase();
  if (lower.includes('computer') || lower.includes('coding') || lower.includes('cs') || lower.includes('it')) {
    return ['Computer Lab', 'Science Lab'];
  }
  return ['Science Lab', 'Computer Lab'];
}

export function generateConstrainedTimetable(input: GenerateTimetableInput): GenerateTimetableResult {
  const {
    workingDays,
    periodsPerDay,
    lunchAfterPeriod,
    classes,
    subjects,
    teachers,
    classrooms,
  } = input;

  // Combined Morning + Afternoon school schedule across all unique configured class-sections
  const classMap = new Map<string, SchoolClass>();
  for (const c of classes) {
    const key = `${c.name.trim()}-${c.section.trim()}`;
    if (!classMap.has(key)) classMap.set(key, c);
  }
  const scheduledClasses = Array.from(classMap.values());
  const activeRooms = classrooms.filter((r) => r.available);
  const conflicts: TimetableConflict[] = [];

  if (scheduledClasses.length === 0) {
    return {
      feasible: false,
      slots: [],
      conflicts: [
        {
          type: 'CAPACITY_SHORTAGE',
          message: 'No classes are configured for this school. Add at least one class or load default classes first.',
        },
      ],
      summary: { totalSlotsPlaced: 0, classesScheduled: 0, utilizationPct: 0 },
    };
  }

  if (subjects.length === 0) {
    return {
      feasible: false,
      slots: [],
      conflicts: [
        {
          type: 'CAPACITY_SHORTAGE',
          message: 'No curriculum subjects are configured. Add subjects before generating a timetable.',
        },
      ],
      summary: { totalSlotsPlaced: 0, classesScheduled: 0, utilizationPct: 0 },
    };
  }

  const satHalfDay = input.saturdayHalfDay ?? false;
  const satPeriodsLimit = Math.max(1, Math.min(periodsPerDay, Number(input.saturdayPeriods) || lunchAfterPeriod || 4));
  const isSaturdayDay = (day: string) => {
    const normalized = day.trim().toLowerCase();
    return normalized === 'sat' || normalized === 'saturday';
  };
  const getMaxPeriodsForDay = (day: string): number =>
    satHalfDay && isSaturdayDay(day) ? satPeriodsLimit : periodsPerDay;

  const totalWeeklySlotsPerClass = workingDays.reduce((sum, day) => sum + getMaxPeriodsForDay(day), 0);
  const totalRequiredPeriodsPerClass = subjects.reduce((acc, s) => acc + s.periodsPerWeek, 0);

  if (totalRequiredPeriodsPerClass > totalWeeklySlotsPerClass) {
    conflicts.push({
      type: 'CAPACITY_SHORTAGE',
      message: `Required weekly subject periods (${totalRequiredPeriodsPerClass}) exceed combined school timing capacity (${totalWeeklySlotsPerClass} periods/week across ${workingDays.join(', ')}). Reduce subject periods or increase daily periods.`,
    });
  }

  const lectureRooms = activeRooms.filter((r) => r.roomType === 'Lecture' || r.roomType === 'Auditorium');
  if (lectureRooms.length < scheduledClasses.length) {
    conflicts.push({
      type: 'CAPACITY_SHORTAGE',
      message: `Combined Morning & Afternoon timings require at least ${scheduledClasses.length} available Lecture/Auditorium rooms for ${scheduledClasses.length} concurrent classes, but only ${lectureRooms.length} are available.`,
    });
  }

  // Validate subject-level resources once before generating tasks
  const subjectResources = new Map<string, { eligibleTeachers: SolverTeacherInput[]; eligibleRooms: Classroom[] }>();
  for (const subject of subjects) {
    const eligibleTeachers = teachers.filter(
      (t) =>
        t.maxWeeklyPeriods > 0 &&
        (t.subjects.some((s) => s.toLowerCase() === subject.name.toLowerCase()) ||
          t.subjects.some((s) => s.toLowerCase() === subject.code.toLowerCase()))
    );

    if (eligibleTeachers.length === 0) {
      conflicts.push({
        type: 'UNAVAILABILITY_VIOLATION',
        entityName: subject.name,
        message: `No active teacher is assigned to teach "${subject.name}" (${subject.code}). Allocate a qualified teacher in Staff Management.`,
      });
      continue;
    }

    const totalTeacherCap = eligibleTeachers.reduce((sum, t) => sum + t.maxWeeklyPeriods, 0);
    const demandAcrossClasses = scheduledClasses.length * subject.periodsPerWeek;
    if (totalTeacherCap < demandAcrossClasses) {
      conflicts.push({
        type: 'WORKLOAD_EXCEEDED',
        entityName: subject.name,
        message: `Qualified teachers for "${subject.name}" have ${totalTeacherCap} combined weekly capacity, which is below the ${demandAcrossClasses} periods required across ${scheduledClasses.length} classes.`,
      });
    }

    const allowedRoomTypes = getMatchingRoomTypes(subject);
    const eligibleRooms = activeRooms.filter((r) => allowedRoomTypes.includes(r.roomType));
    if (eligibleRooms.length === 0) {
      conflicts.push({
        type: 'LAB_ROOM_MISMATCH',
        entityName: subject.name,
        message: `Subject "${subject.name}" requires a ${allowedRoomTypes.join(' or ')} room, but none are marked available.`,
      });
      continue;
    }

    subjectResources.set(subject.id, { eligibleTeachers, eligibleRooms });
  }

  // Build tasks for every class x subject
  const canFitPracticalBlock = lunchAfterPeriod >= 2 || periodsPerDay - lunchAfterPeriod >= 2;
  const tasks: PlacementTask[] = [];
  for (const classItem of scheduledClasses) {
    for (const subject of subjects) {
      const res = subjectResources.get(subject.id);
      if (!res) continue;
      const eligibleRooms = res.eligibleRooms.filter((r) => r.capacity >= Math.min(classItem.capacity, r.capacity));
      if (eligibleRooms.length === 0) continue;

      let remaining = subject.periodsPerWeek;
      if (subject.isPractical && remaining >= 2 && periodsPerDay >= 2 && canFitPracticalBlock) {
        tasks.push({
          classItem,
          subject,
          blockSize: 2,
          eligibleTeachers: res.eligibleTeachers,
          eligibleRooms,
        });
        remaining -= 2;
      }

      while (remaining > 0) {
        tasks.push({
          classItem,
          subject,
          blockSize: 1,
          eligibleTeachers: res.eligibleTeachers,
          eligibleRooms,
        });
        remaining -= 1;
      }
    }
  }

  if (conflicts.length > 0) {
    return {
      feasible: false,
      slots: [],
      conflicts,
      summary: { totalSlotsPlaced: 0, classesScheduled: 0, utilizationPct: 0 },
    };
  }

  const teacherBusy = new Set<string>();
  const roomBusy = new Set<string>();
  const classBusy = new Set<string>();
  const classSubjectDayCount = new Map<string, number>();
  const subjectSlotCount = new Map<string, number>();
  const teacherLoad = new Map<string, number>();
  const placedSlots: TimetableSlot[] = [];
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));

  const isTeacherAvailable = (teacher: SolverTeacherInput, day: string, period: number): boolean => {
    const load = teacherLoad.get(teacher.id) ?? 0;
    if (load + 1 > teacher.maxWeeklyPeriods) return false;
    if (teacher.unavailableSlots?.includes(`${day}-${period}`)) return false;
    return !teacherBusy.has(`${day}|${period}|${teacher.id}`);
  };

  const classIndexMap = new Map<string, number>();
  scheduledClasses.forEach((c, idx) => classIndexMap.set(`${c.name}-${c.section}`, idx));

  const getSessionLabel = (period: number): 'Morning' | 'Afternoon' =>
    period <= lunchAfterPeriod ? 'Morning' : 'Afternoon';

  const getCandidatesForTask = (task: PlacementTask, salt: number) => {
    const classKey = `${task.classItem.name}-${task.classItem.section}`;
    const cIdx = classIndexMap.get(classKey) ?? 0;

    const candidates: Array<{
      day: string;
      period: number;
      teacher: SolverTeacherInput;
      room: Classroom;
      score: number;
    }> = [];

    for (let dIdx = 0; dIdx < workingDays.length; dIdx++) {
      const day = workingDays[dIdx];
      const dayMaxPeriods = getMaxPeriodsForDay(day);
      const maxStartPeriod = task.blockSize === 2 ? dayMaxPeriods - 1 : dayMaxPeriods;
      for (let period = 1; period <= maxStartPeriod; period++) {
        // Double-period practicals cannot cross the lunch break
        if (task.blockSize === 2 && period === lunchAfterPeriod) continue;
        if (classBusy.has(`${day}|${period}|${classKey}`)) continue;
        if (task.blockSize === 2 && classBusy.has(`${day}|${period + 1}|${classKey}`)) continue;

        const sameDayCount = classSubjectDayCount.get(`${classKey}|${day}|${task.subject.id}`) ?? 0;
        if (sameDayCount >= 2) continue;

        const subjConcurrency = subjectSlotCount.get(`${day}|${period}|${task.subject.id}`) ?? 0;

        for (const teacher of task.eligibleTeachers) {
          const currentLoad = teacherLoad.get(teacher.id) ?? 0;
          if (currentLoad + task.blockSize > teacher.maxWeeklyPeriods) continue;
          if (!isTeacherAvailable(teacher, day, period)) continue;
          if (task.blockSize === 2 && !isTeacherAvailable(teacher, day, period + 1)) continue;

          for (const room of task.eligibleRooms) {
            if (roomBusy.has(`${day}|${period}|${room.id}`)) continue;
            if (task.blockSize === 2 && roomBusy.has(`${day}|${period + 1}|${room.id}`)) continue;

            const alignBonus =
              task.blockSize === 2 && (period === 1 || period === lunchAfterPeriod + 1) ? -15 : 0;
            const phaseOffset = ((period * 7 + cIdx * 3 + dIdx * 5 + salt * 11) % (periodsPerDay * 2));
            const score = sameDayCount * 200 + subjConcurrency * 25 + currentLoad * 2 + phaseOffset + alignBonus;
            candidates.push({ day, period, teacher, room, score });
            break;
          }
        }
      }
    }

    candidates.sort((a, b) => a.score - b.score);
    return candidates;
  };

  const resetState = () => {
    teacherBusy.clear();
    roomBusy.clear();
    classBusy.clear();
    classSubjectDayCount.clear();
    subjectSlotCount.clear();
    teacherLoad.clear();
    placedSlots.length = 0;
  };

  const placeTask = (task: PlacementTask, day: string, period: number, teacher: SolverTeacherInput, room: Classroom) => {
    const classKey = `${task.classItem.name}-${task.classItem.section}`;
    const periodsToFill = task.blockSize === 2 ? [period, period + 1] : [period];
    for (const p of periodsToFill) {
      teacherBusy.add(`${day}|${p}|${teacher.id}`);
      roomBusy.add(`${day}|${p}|${room.id}`);
      classBusy.add(`${day}|${p}|${classKey}`);
      const scKey = `${day}|${p}|${task.subject.id}`;
      subjectSlotCount.set(scKey, (subjectSlotCount.get(scKey) ?? 0) + 1);
    }
    teacherLoad.set(teacher.id, (teacherLoad.get(teacher.id) ?? 0) + task.blockSize);
    const daySubKey = `${classKey}|${day}|${task.subject.id}`;
    classSubjectDayCount.set(daySubKey, (classSubjectDayCount.get(daySubKey) ?? 0) + task.blockSize);
    for (const p of periodsToFill) {
      placedSlots.push({
        id: `${classKey}-${day}-P${p}-${task.subject.code}`,
        day,
        period: p,
        shift: getSessionLabel(p),
        className: task.classItem.name,
        section: task.classItem.section,
        subjectId: task.subject.id,
        subjectName: task.subject.name,
        teacherId: teacher.id,
        teacherName: teacher.fullName,
        roomId: room.id,
        roomNumber: room.roomNumber,
        isPractical: task.subject.isPractical,
      });
    }
  };

  // Fast Multi-Start Greedy + Swap Repair
  let solved = false;
  const practicalTasks = tasks.filter((t) => t.blockSize === 2).sort((a, b) => {
    if (a.eligibleTeachers.length !== b.eligibleTeachers.length) {
      return a.eligibleTeachers.length - b.eligibleTeachers.length;
    }
    return a.eligibleRooms.length - b.eligibleRooms.length;
  });
  const singleTasks = tasks.filter((t) => t.blockSize === 1).sort((a, b) => {
    if (a.eligibleTeachers.length !== b.eligibleTeachers.length) {
      return a.eligibleTeachers.length - b.eligibleTeachers.length;
    }
    return a.eligibleRooms.length - b.eligibleRooms.length;
  });
  const taskOrder = [...practicalTasks, ...singleTasks];

  for (let attempt = 0; attempt < 30 && !solved; attempt++) {
    resetState();
    const unplaced: PlacementTask[] = [];

    for (let idx = 0; idx < taskOrder.length; idx++) {
      const task = taskOrder[idx];
      const cands = getCandidatesForTask(task, attempt);
      if (cands.length > 0) {
        placeTask(task, cands[0].day, cands[0].period, cands[0].teacher, cands[0].room);
      } else {
        unplaced.push(task);
      }
    }

    if (unplaced.length > 0 && unplaced.every((u) => u.blockSize === 1)) {
      const stillUnplaced: PlacementTask[] = [];
      for (const task of unplaced) {
        let repaired = false;
        const classKey = `${task.classItem.name}-${task.classItem.section}`;

        for (const maxSameDay of [2, 3]) {
          if (repaired) break;
          for (const openDay of workingDays) {
            if (repaired) break;
            const openDayMaxPeriods = getMaxPeriodsForDay(openDay);
            for (let openP = 1; openP <= openDayMaxPeriods; openP++) {
              if (repaired) break;
              if (classBusy.has(`${openDay}|${openP}|${classKey}`)) continue;

              // Direct placement fallback if maxSameDay relaxed on tight schedules
              if (maxSameDay === 3) {
                const directTeacher = task.eligibleTeachers.find(
                  (t) =>
                    (teacherLoad.get(t.id) ?? 0) + 1 <= t.maxWeeklyPeriods &&
                    !t.unavailableSlots?.includes(`${openDay}-${openP}`) &&
                    !teacherBusy.has(`${openDay}|${openP}|${t.id}`)
                );
                const directRoom = task.eligibleRooms.find(
                  (r) => !roomBusy.has(`${openDay}|${openP}|${r.id}`)
                );
                if (directTeacher && directRoom) {
                  placeTask(task, openDay, openP, directTeacher, directRoom);
                  repaired = true;
                  break;
                }
              }

              for (let sIdx = 0; sIdx < placedSlots.length; sIdx++) {
                const sl = placedSlots[sIdx];
                if (`${sl.className}-${sl.section}` !== classKey) continue;
                const isDouble = placedSlots.some(
                  (other, oIdx) =>
                    oIdx !== sIdx &&
                    other.day === sl.day &&
                    `${other.className}-${other.section}` === classKey &&
                    other.subjectId === sl.subjectId &&
                    Math.abs(other.period - sl.period) === 1
                );
                if (isDouble) continue;

                const slTeacher = teacherMap.get(sl.teacherId);
                const slTeacherUnavailableAtOpen = slTeacher?.unavailableSlots?.includes(`${openDay}-${openP}`);
                const slTeacherFreeAtOpen =
                  !slTeacherUnavailableAtOpen && !teacherBusy.has(`${openDay}|${openP}|${sl.teacherId}`);
                const slRoomFreeAtOpen = !roomBusy.has(`${openDay}|${openP}|${sl.roomId}`);
                const slDayCountAtOpen =
                  classSubjectDayCount.get(`${classKey}|${openDay}|${sl.subjectId}`) ?? 0;

                if (!slTeacherFreeAtOpen || !slRoomFreeAtOpen) continue;
                if (sl.day !== openDay && slDayCountAtOpen >= maxSameDay) continue;

                const taskDayCountAtSl =
                  classSubjectDayCount.get(`${classKey}|${sl.day}|${task.subject.id}`) ?? 0;
                if (taskDayCountAtSl >= maxSameDay) continue;

                const freeTeacher = task.eligibleTeachers.find(
                  (t) =>
                    (teacherLoad.get(t.id) ?? 0) + 1 <= t.maxWeeklyPeriods &&
                    !t.unavailableSlots?.includes(`${sl.day}-${sl.period}`) &&
                    !teacherBusy.has(`${sl.day}|${sl.period}|${t.id}`)
                );
                const freeRoom = task.eligibleRooms.find(
                  (r) => !roomBusy.has(`${sl.day}|${sl.period}|${r.id}`)
                );

                if (freeTeacher && freeRoom) {
                  const origDay = sl.day;
                  const origP = sl.period;

                  teacherBusy.delete(`${origDay}|${origP}|${sl.teacherId}`);
                  roomBusy.delete(`${origDay}|${origP}|${sl.roomId}`);
                  classBusy.delete(`${origDay}|${origP}|${classKey}`);
                  const slOrigKey = `${classKey}|${origDay}|${sl.subjectId}`;
                  classSubjectDayCount.set(slOrigKey, (classSubjectDayCount.get(slOrigKey) ?? 1) - 1);
                  const oldScKey = `${origDay}|${origP}|${sl.subjectId}`;
                  subjectSlotCount.set(oldScKey, Math.max(0, (subjectSlotCount.get(oldScKey) ?? 1) - 1));

                  sl.day = openDay;
                  sl.period = openP;
                  sl.shift = getSessionLabel(openP);
                  sl.id = `${classKey}-${openDay}-P${openP}-${sl.subjectId}`;
                  teacherBusy.add(`${openDay}|${openP}|${sl.teacherId}`);
                  roomBusy.add(`${openDay}|${openP}|${sl.roomId}`);
                  classBusy.add(`${openDay}|${openP}|${classKey}`);
                  const slOpenKey = `${classKey}|${openDay}|${sl.subjectId}`;
                  classSubjectDayCount.set(slOpenKey, (classSubjectDayCount.get(slOpenKey) ?? 0) + 1);
                  const newScKey = `${openDay}|${openP}|${sl.subjectId}`;
                  subjectSlotCount.set(newScKey, (subjectSlotCount.get(newScKey) ?? 0) + 1);

                  placeTask(task, origDay, origP, freeTeacher, freeRoom);
                  repaired = true;
                  break;
                }
              }
            }
          }
        }
        if (!repaired) stillUnplaced.push(task);
      }
      if (stillUnplaced.length === 0) {
        solved = true;
      }
    } else if (unplaced.length === 0) {
      solved = true;
    }

    if (!solved) {
      // Deterministic Fisher-Yates shuffle on singles for next attempt
      let seed = (attempt + 1) * 2654435761;
      for (let i = singleTasks.length - 1; i > 0; i--) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const j = seed % (i + 1);
        const tmp = singleTasks[i];
        singleTasks[i] = singleTasks[j];
        singleTasks[j] = tmp;
      }
      taskOrder.splice(0, taskOrder.length, ...practicalTasks, ...singleTasks);
    }
  }

  // Time-bounded backtracking fallback (max 1500ms)
  if (!solved) {
    resetState();
    const startTime = Date.now();
    let backtrackSteps = 0;
    const MAX_STEPS = 4000;
    const usedTask = new Array<boolean>(tasks.length).fill(false);

    function solveBacktrack(placedCount: number): boolean {
      if (placedCount >= tasks.length) return true;
      backtrackSteps++;
      if (backtrackSteps > MAX_STEPS || Date.now() - startTime > 1500) return false;

      let bestIdx = -1;
      let bestCandidates: ReturnType<typeof getCandidatesForTask> = [];
      let bestCount = Infinity;

      for (let i = 0; i < tasks.length; i++) {
        if (usedTask[i]) continue;
        const cands = getCandidatesForTask(tasks[i], 0);
        if (cands.length === 0) return false;
        const effectiveCount = tasks[i].blockSize === 2 ? cands.length * 0.5 : cands.length;
        if (effectiveCount < bestCount) {
          bestCount = effectiveCount;
          bestIdx = i;
          bestCandidates = cands;
          if (cands.length === 1) break;
        }
      }

      if (bestIdx === -1) return false;
      const task = tasks[bestIdx];
      const classKey = `${task.classItem.name}-${task.classItem.section}`;
      usedTask[bestIdx] = true;

      for (const cand of bestCandidates.slice(0, 16)) {
        const periodsToFill = task.blockSize === 2 ? [cand.period, cand.period + 1] : [cand.period];
        placeTask(task, cand.day, cand.period, cand.teacher, cand.room);
        if (solveBacktrack(placedCount + 1)) return true;

        for (let i = 0; i < periodsToFill.length; i++) placedSlots.pop();
        for (const p of periodsToFill) {
          teacherBusy.delete(`${cand.day}|${p}|${cand.teacher.id}`);
          roomBusy.delete(`${cand.day}|${p}|${cand.room.id}`);
          classBusy.delete(`${cand.day}|${p}|${classKey}`);
        }
        teacherLoad.set(cand.teacher.id, (teacherLoad.get(cand.teacher.id) ?? 0) - task.blockSize);
        const daySubKey = `${classKey}|${cand.day}|${task.subject.id}`;
        classSubjectDayCount.set(daySubKey, (classSubjectDayCount.get(daySubKey) ?? 0) - task.blockSize);
      }

      usedTask[bestIdx] = false;
      return false;
    }

    solved = solveBacktrack(0);
  }

  if (!solved) {
    return {
      feasible: false,
      slots: [],
      conflicts: [
        {
          type: 'CAPACITY_SHORTAGE',
          message:
            'Constraint solver could not place every period across the combined Morning & Afternoon schedule without violating a teacher workload, unavailability, or laboratory room constraint. Try adding a qualified teacher, freeing an extra lab room, or relaxing teacher unavailable slots.',
        },
      ],
      summary: { totalSlotsPlaced: 0, classesScheduled: 0, utilizationPct: 0 },
    };
  }

  const totalPossible = scheduledClasses.length * totalWeeklySlotsPerClass;
  return {
    feasible: true,
    slots: placedSlots,
    conflicts: [],
    summary: {
      totalSlotsPlaced: placedSlots.length,
      classesScheduled: scheduledClasses.length,
      utilizationPct: totalPossible > 0 ? Math.round((placedSlots.length / totalPossible) * 100) : 0,
    },
  };
}

export function validateTimetableSlots(
  slots: TimetableSlot[],
  teachers: SolverTeacherInput[],
  classrooms: Classroom[],
  subjects: Subject[],
  options?: { saturdayHalfDay?: boolean; saturdayPeriods?: number }
): TimetableConflict[] {
  const conflicts: TimetableConflict[] = [];
  const teacherSlotMap = new Map<string, TimetableSlot>();
  const roomSlotMap = new Map<string, TimetableSlot>();
  const classSlotMap = new Map<string, TimetableSlot>();
  const teacherCounts = new Map<string, number>();

  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const roomById = new Map(classrooms.map((r) => [r.id, r]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  for (const slot of slots) {
    const tKey = `${slot.day}|${slot.period}|${slot.teacherId}`;
    const existingTeacher = teacherSlotMap.get(tKey);
    if (existingTeacher) {
      conflicts.push({
        type: 'TEACHER_DOUBLE_BOOKED',
        day: slot.day,
        period: slot.period,
        entityName: slot.teacherName,
        message: `${slot.teacherName} is double-booked on ${slot.day} Period ${slot.period} (${existingTeacher.className}-${existingTeacher.section} and ${slot.className}-${slot.section}).`,
      });
    } else {
      teacherSlotMap.set(tKey, slot);
    }

    const rKey = `${slot.day}|${slot.period}|${slot.roomId}`;
    const existingRoom = roomSlotMap.get(rKey);
    if (existingRoom) {
      conflicts.push({
        type: 'ROOM_DOUBLE_BOOKED',
        day: slot.day,
        period: slot.period,
        entityName: slot.roomNumber,
        message: `Room ${slot.roomNumber} is double-booked on ${slot.day} Period ${slot.period}.`,
      });
    } else {
      roomSlotMap.set(rKey, slot);
    }

    const cKey = `${slot.day}|${slot.period}|${slot.className}-${slot.section}`;
    const existingClass = classSlotMap.get(cKey);
    if (existingClass) {
      conflicts.push({
        type: 'CLASS_DOUBLE_BOOKED',
        day: slot.day,
        period: slot.period,
        entityName: `${slot.className}-${slot.section}`,
        message: `Class ${slot.className}-${slot.section} has overlapping subjects on ${slot.day} Period ${slot.period}.`,
      });
    } else {
      classSlotMap.set(cKey, slot);
    }

    const subj = subjectById.get(slot.subjectId);
    const room = roomById.get(slot.roomId);
    if (subj?.requiresLab && room && room.roomType !== 'Science Lab' && room.roomType !== 'Computer Lab') {
      conflicts.push({
        type: 'LAB_ROOM_MISMATCH',
        day: slot.day,
        period: slot.period,
        entityName: slot.subjectName,
        message: `${slot.subjectName} requires a laboratory room, but Room ${room.roomNumber} is a ${room.roomType}.`,
      });
    }

    const teacher = teacherById.get(slot.teacherId);
    if (teacher?.unavailableSlots?.includes(`${slot.day}-${slot.period}`)) {
      conflicts.push({
        type: 'UNAVAILABILITY_VIOLATION',
        day: slot.day,
        period: slot.period,
        entityName: teacher.fullName,
        message: `${teacher.fullName} is marked unavailable on ${slot.day} Period ${slot.period}.`,
      });
    }

    if (options?.saturdayHalfDay) {
      const satMax = Math.max(1, Math.min(8, Number(options.saturdayPeriods) || 4));
      const normalizedDay = slot.day.trim().toLowerCase();
      if ((normalizedDay === 'sat' || normalizedDay === 'saturday') && slot.period > satMax) {
        conflicts.push({
          type: 'UNAVAILABILITY_VIOLATION',
          day: slot.day,
          period: slot.period,
          entityName: `${slot.className}-${slot.section}`,
          message: `Saturday is a Half Day (Morning session P1–P${satMax} only). ${slot.className}-${slot.section} cannot be placed on ${slot.day} Period ${slot.period}.`,
        });
      }
    }

    teacherCounts.set(slot.teacherId, (teacherCounts.get(slot.teacherId) ?? 0) + 1);
  }

  for (const [teacherId, count] of teacherCounts.entries()) {
    const teacher = teacherById.get(teacherId);
    if (teacher && count > teacher.maxWeeklyPeriods) {
      conflicts.push({
        type: 'WORKLOAD_EXCEEDED',
        entityName: teacher.fullName,
        message: `${teacher.fullName} has ${count} assigned periods, exceeding the weekly limit of ${teacher.maxWeeklyPeriods}.`,
      });
    }
  }

  return conflicts;
}
