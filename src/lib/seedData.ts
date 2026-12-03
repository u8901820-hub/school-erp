import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import type { ModuleKey, UserRole } from '../types/erp.ts';
import { db } from './firebase.ts';

export const ALL_GRADE_LEVELS = [
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
];

export const DEFAULT_ROLE_MODULES: Record<UserRole, { modules: ModuleKey[]; canEdit: boolean; canExport: boolean }> = {
  'Super Admin': {
    modules: [
      'overview', 'super-admin', 'admissions', 'students', 'timetable', 'attendance',
      'staff-payroll', 'examinations', 'fees-finance', 'parent-portal', 'student-portal',
      'homework-lms', 'transport', 'library', 'ai-intelligence', 'notifications', 'reports',
    ],
    canEdit: true,
    canExport: true,
  },
  'School Administrator': {
    modules: [
      'overview', 'admissions', 'students', 'timetable', 'attendance', 'staff-payroll',
      'examinations', 'fees-finance', 'homework-lms', 'transport', 'library',
      'ai-intelligence', 'notifications', 'reports',
    ],
    canEdit: true,
    canExport: true,
  },
  Principal: {
    modules: [
      'overview', 'admissions', 'students', 'timetable', 'attendance', 'staff-payroll',
      'examinations', 'fees-finance', 'homework-lms', 'transport', 'library',
      'ai-intelligence', 'notifications', 'reports',
    ],
    canEdit: true,
    canExport: true,
  },
  'Vice Principal': {
    modules: [
      'overview', 'students', 'timetable', 'attendance', 'examinations',
      'homework-lms', 'ai-intelligence', 'notifications', 'reports',
    ],
    canEdit: true,
    canExport: true,
  },
  Teacher: {
    modules: ['overview', 'timetable', 'attendance', 'examinations', 'homework-lms', 'library', 'ai-intelligence', 'notifications'],
    canEdit: true,
    canExport: false,
  },
  'HR Manager': {
    modules: ['overview', 'staff-payroll', 'attendance', 'notifications', 'reports'],
    canEdit: true,
    canExport: true,
  },
  Accountant: {
    modules: ['overview', 'fees-finance', 'staff-payroll', 'admissions', 'notifications', 'reports'],
    canEdit: true,
    canExport: true,
  },
  Librarian: {
    modules: ['overview', 'library', 'students', 'notifications', 'reports'],
    canEdit: true,
    canExport: true,
  },
  'Transport Manager': {
    modules: ['overview', 'transport', 'students', 'notifications', 'reports'],
    canEdit: true,
    canExport: true,
  },
  Parent: {
    modules: ['parent-portal', 'notifications'],
    canEdit: false,
    canExport: true,
  },
  Student: {
    modules: ['student-portal', 'notifications'],
    canEdit: false,
    canExport: true,
  },
};

export async function seedSchoolResources(schoolId: string, uid: string, displayName: string): Promise<void> {
  const existingClasses = await getDocs(
    query(collection(db, 'schools', schoolId, 'classes'), where('tenantOwnerUid', '==', uid))
  );
  const existingRooms = await getDocs(
    query(collection(db, 'schools', schoolId, 'classrooms'), where('tenantOwnerUid', '==', uid))
  );
  const hasFullGradeSet =
    existingClasses.docs.some((d) => d.id === 'cls_1a') &&
    existingClasses.docs.some((d) => d.id === 'cls_12a') &&
    existingClasses.docs.some((d) => d.id === 'cls_9b') &&
    existingRooms.docs.some((d) => d.id === 'rm_115');

  if (hasFullGradeSet) {
    return;
  }

  const writes: Array<Promise<void>> = [];
  const writeIfMissing = async (subcollection: string, docId: string, data: Record<string, unknown>) => {
    const ref = doc(db, 'schools', schoolId, subcollection, docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, data);
    }
  };

  writes.push(
    writeIfMissing('academicYears', 'ay_2026_2027', {
      schoolId,
      tenantOwnerUid: uid,
      name: '2026–2027 Academic Session',
      activeTerm: 'Term 1 — Autumn',
      startDate: '2026-08-24',
      endDate: '2027-06-12',
      isCurrent: true,
      createdAt: serverTimestamp(),
    })
  );

  for (const [roleName, cfg] of Object.entries(DEFAULT_ROLE_MODULES)) {
    const roleId = roleName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    writes.push(
      writeIfMissing('rolePermissions', roleId, {
        schoolId,
        tenantOwnerUid: uid,
        role: roleName,
        allowedModules: cfg.modules,
        canEdit: cfg.canEdit,
        canExport: cfg.canExport,
        updatedAt: serverTimestamp(),
      })
    );
  }

  // All 12 grades + Grade 9-B & Grade 10-B operating on the unified combined Morning + Afternoon school schedule
  const classesData = [
    ...ALL_GRADE_LEVELS.map((grade, idx) => ({
      id: `cls_${idx + 1}a`,
      name: grade,
      section: 'A',
      shift: 'Full Day',
      capacity: 32,
      classTeacherId: `stf_${(idx % 12) + 2}`,
    })),
    { id: 'cls_9b', name: 'Grade 9', section: 'B', shift: 'Full Day', capacity: 30, classTeacherId: 'stf_2' },
    { id: 'cls_10b', name: 'Grade 10', section: 'B', shift: 'Full Day', capacity: 30, classTeacherId: 'stf_3' },
  ];
  for (const { id, ...c } of classesData) {
    writes.push(
      writeIfMissing('classes', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...c,
        createdAt: serverTimestamp(),
      })
    );
  }

  const subjectsData = [
    { id: 'sub_math', code: 'MTH101', name: 'Mathematics', department: 'Mathematics', periodsPerWeek: 6, requiresLab: false, isPractical: false },
    { id: 'sub_phys', code: 'PHY102', name: 'Physics', department: 'Sciences', periodsPerWeek: 5, requiresLab: true, isPractical: true },
    { id: 'sub_chem', code: 'CHM103', name: 'Chemistry', department: 'Sciences', periodsPerWeek: 5, requiresLab: true, isPractical: true },
    { id: 'sub_cs', code: 'CSC104', name: 'Computer Science', department: 'Computing', periodsPerWeek: 4, requiresLab: true, isPractical: true },
    { id: 'sub_eng', code: 'ENG105', name: 'English Literature', department: 'Humanities', periodsPerWeek: 5, requiresLab: false, isPractical: false },
    { id: 'sub_hist', code: 'HIS106', name: 'World History', department: 'Humanities', periodsPerWeek: 5, requiresLab: false, isPractical: false },
  ];
  for (const { id, ...s } of subjectsData) {
    writes.push(
      writeIfMissing('subjects', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...s,
        createdAt: serverTimestamp(),
      })
    );
  }

  const roomsData = [
    ...Array.from({ length: 15 }, (_, idx) => ({
      id: `rm_${101 + idx}`,
      roomNumber: String(101 + idx),
      building: idx < 8 ? 'North Hall' : 'South Hall',
      roomType: 'Lecture',
      capacity: 36,
      available: true,
    })),
    ...Array.from({ length: 6 }, (_, idx) => ({
      id: `rm_sl${idx + 1}`,
      roomNumber: `SCI-${201 + idx}`,
      building: 'STEM Wing',
      roomType: 'Science Lab',
      capacity: 32,
      available: true,
    })),
    ...Array.from({ length: 3 }, (_, idx) => ({
      id: `rm_cs${idx + 1}`,
      roomNumber: `CS-${301 + idx}`,
      building: 'STEM Wing',
      roomType: 'Computer Lab',
      capacity: 34,
      available: true,
    })),
  ];
  for (const { id, ...r } of roomsData) {
    writes.push(
      writeIfMissing('classrooms', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...r,
        createdAt: serverTimestamp(),
      })
    );
  }

  const staffData = [
    { id: 'stf_1', employeeCode: 'EMP-101', fullName: 'Dr. Eleanor Vance', role: 'Principal', department: 'Leadership', subjects: ['English Literature'], maxWeeklyPeriods: 10, baseSalary: 8400, leaveBalance: 18, status: 'Active' },
    { id: 'stf_2', employeeCode: 'EMP-102', fullName: 'Prof. Arjun Mehta', role: 'Teacher', department: 'Mathematics', subjects: ['Mathematics'], maxWeeklyPeriods: 30, baseSalary: 5600, leaveBalance: 14, status: 'Active' },
    { id: 'stf_3', employeeCode: 'EMP-103', fullName: 'Dr. Clara Lindqvist', role: 'Teacher', department: 'Sciences', subjects: ['Physics'], maxWeeklyPeriods: 26, baseSalary: 5900, leaveBalance: 12, status: 'Active' },
    { id: 'stf_4', employeeCode: 'EMP-104', fullName: 'Marcus Holloway', role: 'Teacher', department: 'Computing', subjects: ['Computer Science'], maxWeeklyPeriods: 24, baseSalary: 5750, leaveBalance: 15, status: 'Active' },
    { id: 'stf_5', employeeCode: 'EMP-105', fullName: 'Hannah Sterling', role: 'Teacher', department: 'Humanities', subjects: ['English Literature'], maxWeeklyPeriods: 26, baseSalary: 5300, leaveBalance: 11, status: 'Active' },
    { id: 'stf_6', employeeCode: 'EMP-106', fullName: 'Nadia Al-Mansoor', role: 'Teacher', department: 'Sciences', subjects: ['Chemistry'], maxWeeklyPeriods: 26, baseSalary: 5500, leaveBalance: 16, status: 'Active' },
    { id: 'stf_7', employeeCode: 'EMP-107', fullName: 'David Park', role: 'Accountant', department: 'Finance', subjects: [], maxWeeklyPeriods: 0, baseSalary: 5100, leaveBalance: 14, status: 'Active' },
    { id: 'stf_8', employeeCode: 'EMP-108', fullName: 'Priya Nair', role: 'Librarian', department: 'Library', subjects: [], maxWeeklyPeriods: 0, baseSalary: 4400, leaveBalance: 15, status: 'Active' },
    { id: 'stf_9', employeeCode: 'EMP-109', fullName: 'Dr. Samuel Osei', role: 'Teacher', department: 'Mathematics', subjects: ['Mathematics'], maxWeeklyPeriods: 30, baseSalary: 5650, leaveBalance: 14, status: 'Active' },
    { id: 'stf_10', employeeCode: 'EMP-110', fullName: 'Elena Petrova', role: 'Teacher', department: 'Mathematics', subjects: ['Mathematics'], maxWeeklyPeriods: 30, baseSalary: 5550, leaveBalance: 13, status: 'Active' },
    { id: 'stf_11', employeeCode: 'EMP-111', fullName: 'Dr. Kenji Sato', role: 'Teacher', department: 'Sciences', subjects: ['Physics'], maxWeeklyPeriods: 26, baseSalary: 5850, leaveBalance: 15, status: 'Active' },
    { id: 'stf_12', employeeCode: 'EMP-112', fullName: 'Rachel Foster', role: 'Teacher', department: 'Sciences', subjects: ['Physics'], maxWeeklyPeriods: 26, baseSalary: 5450, leaveBalance: 12, status: 'Active' },
    { id: 'stf_13', employeeCode: 'EMP-113', fullName: 'Omar Farooq', role: 'Teacher', department: 'Sciences', subjects: ['Chemistry'], maxWeeklyPeriods: 26, baseSalary: 5600, leaveBalance: 14, status: 'Active' },
    { id: 'stf_14', employeeCode: 'EMP-114', fullName: 'Dr. Mei Zhou', role: 'Teacher', department: 'Sciences', subjects: ['Chemistry'], maxWeeklyPeriods: 26, baseSalary: 5800, leaveBalance: 16, status: 'Active' },
    { id: 'stf_15', employeeCode: 'EMP-115', fullName: 'Lucas Andrade', role: 'Teacher', department: 'Computing', subjects: ['Computer Science'], maxWeeklyPeriods: 24, baseSalary: 5650, leaveBalance: 13, status: 'Active' },
    { id: 'stf_16', employeeCode: 'EMP-116', fullName: 'Sofia Rossi', role: 'Teacher', department: 'Computing', subjects: ['Computer Science'], maxWeeklyPeriods: 24, baseSalary: 5550, leaveBalance: 15, status: 'Active' },
    { id: 'stf_17', employeeCode: 'EMP-117', fullName: 'Julian Vance', role: 'Teacher', department: 'Humanities', subjects: ['English Literature'], maxWeeklyPeriods: 26, baseSalary: 5250, leaveBalance: 14, status: 'Active' },
    { id: 'stf_18', employeeCode: 'EMP-118', fullName: 'Amara Nwosu', role: 'Teacher', department: 'Humanities', subjects: ['English Literature'], maxWeeklyPeriods: 26, baseSalary: 5350, leaveBalance: 12, status: 'Active' },
    { id: 'stf_19', employeeCode: 'EMP-119', fullName: 'Thomas Wright', role: 'Teacher', department: 'Humanities', subjects: ['World History'], maxWeeklyPeriods: 26, baseSalary: 5200, leaveBalance: 15, status: 'Active' },
    { id: 'stf_20', employeeCode: 'EMP-120', fullName: 'Leila Haddad', role: 'Teacher', department: 'Humanities', subjects: ['World History'], maxWeeklyPeriods: 26, baseSalary: 5300, leaveBalance: 14, status: 'Active' },
    { id: 'stf_21', employeeCode: 'EMP-121', fullName: 'Daniel Cho', role: 'Teacher', department: 'Humanities', subjects: ['World History'], maxWeeklyPeriods: 26, baseSalary: 5280, leaveBalance: 13, status: 'Active' },
  ];
  for (const { id, ...st } of staffData) {
    writes.push(
      writeIfMissing('staff', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...st,
        staffUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  const busesData = [
    {
      id: 'bus_1',
      busNumber: 'BUS-01',
      plateNumber: 'WA-892-NOV',
      driverName: 'Samuel Brooks',
      driverPhone: '+1 (206) 555-0181',
      routeName: 'Northgate — Lakeview Corridor',
      stops: ['Northgate Transit', 'Maple Leaf Park', 'Green Lake East', 'Academia Nova Campus'],
      currentStopIndex: 2,
      capacity: 42,
      assignedStudents: 28,
      maintenanceStatus: 'Operational',
      lat: 47.6804,
      lng: -122.3289,
    },
    {
      id: 'bus_2',
      busNumber: 'BUS-02',
      plateNumber: 'WA-417-NOV',
      driverName: 'Elena Rostova',
      driverPhone: '+1 (206) 555-0194',
      routeName: 'Ballard — Magnolia Loop',
      stops: ['Ballard Locks', 'Fremont Bridge', 'Queen Anne Ave', 'Academia Nova Campus'],
      currentStopIndex: 1,
      capacity: 38,
      assignedStudents: 24,
      maintenanceStatus: 'Operational',
      lat: 47.6517,
      lng: -122.3493,
    },
  ];
  for (const { id, ...b } of busesData) {
    writes.push(
      writeIfMissing('buses', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...b,
        updatedAt: serverTimestamp(),
      })
    );
  }

  const studentsData = [
    { id: 'stu_1', studentCode: 'STU-2026-0001', fullName: 'Aarav Sharma', className: 'Grade 9', section: 'A', rollNumber: 1, guardianName: 'Vikram Sharma', guardianContact: 'vikram.sharma@example.com', rfidTag: 'RF-9001', biometricConsent: true, busRouteId: 'bus_1', status: 'Active' },
    { id: 'stu_2', studentCode: 'STU-2026-0002', fullName: 'Sophia Chen', className: 'Grade 9', section: 'A', rollNumber: 2, guardianName: 'Mei-Ling Chen', guardianContact: 'mei.chen@example.com', rfidTag: 'RF-9002', biometricConsent: true, busRouteId: 'bus_1', status: 'Active' },
    { id: 'stu_3', studentCode: 'STU-2026-0003', fullName: 'Liam O\'Connor', className: 'Grade 9', section: 'B', rollNumber: 1, guardianName: 'Sean O\'Connor', guardianContact: 'sean.oconnor@example.com', rfidTag: 'RF-9003', biometricConsent: false, busRouteId: 'bus_2', status: 'Active' },
    { id: 'stu_4', studentCode: 'STU-2026-0004', fullName: 'Maya Patel', className: 'Grade 6', section: 'A', rollNumber: 1, guardianName: 'Rohan Patel', guardianContact: 'rohan.patel@example.com', rfidTag: 'RF-9004', biometricConsent: true, busRouteId: 'bus_2', status: 'Active' },
    { id: 'stu_5', studentCode: 'STU-2026-0005', fullName: 'Noah Takahashi', className: 'Grade 10', section: 'A', rollNumber: 1, guardianName: 'Kenji Takahashi', guardianContact: 'kenji.t@example.com', rfidTag: 'RF-9005', biometricConsent: true, busRouteId: 'bus_1', status: 'Active' },
    { id: 'stu_6', studentCode: 'STU-2026-0006', fullName: 'Zara Al-Fayed', className: 'Grade 12', section: 'A', rollNumber: 1, guardianName: 'Tariq Al-Fayed', guardianContact: 'tariq.af@example.com', rfidTag: 'RF-9006', biometricConsent: false, busRouteId: 'bus_2', status: 'Active' },
    { id: 'stu_7', studentCode: 'STU-2026-0007', fullName: 'Ethan Kim', className: 'Grade 3', section: 'A', rollNumber: 1, guardianName: 'Soo-Jin Kim', guardianContact: 'soojin.kim@example.com', rfidTag: 'RF-9007', biometricConsent: true, busRouteId: 'bus_1', status: 'Active' },
    { id: 'stu_8', studentCode: 'STU-2026-0008', fullName: 'Mia Alvarez', className: 'Grade 11', section: 'A', rollNumber: 1, guardianName: 'Carlos Alvarez', guardianContact: 'carlos.a@example.com', rfidTag: 'RF-9008', biometricConsent: true, busRouteId: 'bus_2', status: 'Active' },
  ];
  for (const { id, ...st } of studentsData) {
    writes.push(
      writeIfMissing('students', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...st,
        guardianUid: uid,
        studentUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  const admissionsData = [
    { id: 'adm_1', admissionNumber: 'ADM-2026-1001', applicantName: 'Lucas Fernandez', applyingClass: 'Grade 9', guardianName: 'Maria Fernandez', guardianContact: 'maria.f@example.com', previousSchool: 'Cascade Middle School', documentsSubmitted: ['Birth Certificate', 'Transcript', 'Immunization'], admissionFeePaid: true, status: 'Approved', notes: 'Strong STEM assessment score.' },
    { id: 'adm_2', admissionNumber: 'ADM-2026-1002', applicantName: 'Chloe Bennett', applyingClass: 'Grade 10', guardianName: 'Arthur Bennett', guardianContact: 'arthur.b@example.com', previousSchool: 'Lakeside Prep', documentsSubmitted: ['Birth Certificate', 'Transcript'], admissionFeePaid: true, status: 'Verified', notes: 'Awaiting transfer clearance.' },
    { id: 'adm_3', admissionNumber: 'ADM-2026-1003', applicantName: 'Ishaan Verma', applyingClass: 'Grade 5', guardianName: 'Sunita Verma', guardianContact: 'sunita.v@example.com', previousSchool: 'Northshore Junior High', documentsSubmitted: ['Birth Certificate'], admissionFeePaid: false, status: 'Pending', notes: 'Document verification scheduled.' },
    { id: 'adm_4', admissionNumber: 'ADM-2026-1004', applicantName: 'Olivia Brooks', applyingClass: 'Grade 1', guardianName: 'Greg Brooks', guardianContact: 'greg.b@example.com', previousSchool: 'Oakridge Early Academy', documentsSubmitted: ['Birth Certificate', 'Transcript'], admissionFeePaid: true, status: 'Waitlisted', notes: 'Grade 1-A seats currently full.' },
  ];
  for (const { id, ...ad } of admissionsData) {
    writes.push(
      writeIfMissing('admissions', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...ad,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const attendanceSeed = [
    { id: 'att_1', subjectType: 'Student', subjectId: 'stu_1', subjectName: 'Aarav Sharma', className: 'Grade 9', date: today, period: 1, status: 'Present', method: 'RFID', checkInTime: '07:54' },
    { id: 'att_2', subjectType: 'Student', subjectId: 'stu_2', subjectName: 'Sophia Chen', className: 'Grade 9', date: today, period: 1, status: 'Present', method: 'QR', checkInTime: '07:56' },
    { id: 'att_3', subjectType: 'Student', subjectId: 'stu_3', subjectName: 'Liam O\'Connor', className: 'Grade 9', date: today, period: 1, status: 'Late', method: 'RFID', checkInTime: '08:14' },
    { id: 'att_4', subjectType: 'Student', subjectId: 'stu_4', subjectName: 'Maya Patel', className: 'Grade 6', date: today, period: 1, status: 'Absent', method: 'Manual' },
    { id: 'att_5', subjectType: 'Student', subjectId: 'stu_5', subjectName: 'Noah Takahashi', className: 'Grade 10', date: today, period: 1, status: 'Present', method: 'Biometric', checkInTime: '07:50' },
    { id: 'att_6', subjectType: 'Student', subjectId: 'stu_6', subjectName: 'Zara Al-Fayed', className: 'Grade 12', date: today, period: 1, status: 'Present', method: 'QR', checkInTime: '07:58' },
    { id: 'att_s1', subjectType: 'Staff', subjectId: 'stf_2', subjectName: 'Prof. Arjun Mehta', date: today, status: 'Present', method: 'Biometric', checkInTime: '07:40', checkOutTime: '' },
    { id: 'att_s2', subjectType: 'Staff', subjectId: 'stf_3', subjectName: 'Dr. Clara Lindqvist', date: today, status: 'Present', method: 'Biometric', checkInTime: '07:45', checkOutTime: '' },
  ];
  for (const { id, ...a } of attendanceSeed) {
    writes.push(
      writeIfMissing('attendance', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...a,
        guardianUid: uid,
        studentUid: uid,
        createdAt: serverTimestamp(),
      })
    );
  }

  writes.push(
    writeIfMissing('examinations', 'exm_mid_math', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Autumn Mid-Term Assessment',
      examType: 'Mid-Term',
      className: 'Grade 9',
      subjectName: 'Mathematics',
      examDate: '2026-10-18',
      maxMarks: 100,
      passingMarks: 40,
      status: 'Published',
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('examinations', 'exm_mid_phys', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Mechanics & Optics Evaluation',
      examType: 'Mid-Term',
      className: 'Grade 10',
      subjectName: 'Physics',
      examDate: '2026-10-20',
      maxMarks: 100,
      passingMarks: 40,
      status: 'Published',
      createdAt: serverTimestamp(),
    })
  );

  const marksSeed = [
    { id: 'mrk_1', examId: 'exm_mid_math', examTitle: 'Autumn Mid-Term Assessment', studentId: 'stu_1', studentName: 'Aarav Sharma', className: 'Grade 9', subjectName: 'Mathematics', marksObtained: 94, maxMarks: 100, grade: 'A+', gpa: 4.0 },
    { id: 'mrk_2', examId: 'exm_mid_math', examTitle: 'Autumn Mid-Term Assessment', studentId: 'stu_2', studentName: 'Sophia Chen', className: 'Grade 9', subjectName: 'Mathematics', marksObtained: 88, maxMarks: 100, grade: 'A', gpa: 3.8 },
    { id: 'mrk_3', examId: 'exm_mid_math', examTitle: 'Autumn Mid-Term Assessment', studentId: 'stu_3', studentName: 'Liam O\'Connor', className: 'Grade 9', subjectName: 'Mathematics', marksObtained: 62, maxMarks: 100, grade: 'B-', gpa: 2.7 },
    { id: 'mrk_4', examId: 'exm_mid_math', examTitle: 'Autumn Mid-Term Assessment', studentId: 'stu_4', studentName: 'Maya Patel', className: 'Grade 6', subjectName: 'Mathematics', marksObtained: 48, maxMarks: 100, grade: 'C', gpa: 2.0 },
    { id: 'mrk_5', examId: 'exm_mid_phys', examTitle: 'Mechanics & Optics Evaluation', studentId: 'stu_5', studentName: 'Noah Takahashi', className: 'Grade 10', subjectName: 'Physics', marksObtained: 91, maxMarks: 100, grade: 'A+', gpa: 4.0 },
    { id: 'mrk_6', examId: 'exm_mid_phys', examTitle: 'Mechanics & Optics Evaluation', studentId: 'stu_6', studentName: 'Zara Al-Fayed', className: 'Grade 12', subjectName: 'Physics', marksObtained: 83, maxMarks: 100, grade: 'A-', gpa: 3.6 },
  ];
  for (const { id, ...m } of marksSeed) {
    writes.push(
      writeIfMissing('examMarks', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...m,
        guardianUid: uid,
        studentUid: uid,
        createdAt: serverTimestamp(),
      })
    );
  }

  writes.push(
    writeIfMissing('questionBank', 'qb_1', {
      schoolId,
      tenantOwnerUid: uid,
      subjectName: 'Mathematics',
      className: 'Grade 9',
      questionText: 'What is the discriminant of the quadratic equation 2x² - 4x + 2 = 0?',
      options: ['0', '4', '8', '-4'],
      correctIndex: 0,
      difficulty: 'Medium',
      marks: 5,
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('questionBank', 'qb_2', {
      schoolId,
      tenantOwnerUid: uid,
      subjectName: 'Physics',
      className: 'Grade 10',
      questionText: 'Which SI unit measures magnetic flux density?',
      options: ['Weber', 'Tesla', 'Henry', 'Coulomb'],
      correctIndex: 1,
      difficulty: 'Easy',
      marks: 5,
      createdAt: serverTimestamp(),
    })
  );

  writes.push(
    writeIfMissing('feeStructures', 'fs_1', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Term 1 Tuition Fee',
      category: 'Tuition',
      className: 'Grade 9',
      frequency: 'Quarterly',
      amount: 1850,
      latePenalty: 50,
      dueDate: '2026-10-30',
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('feeStructures', 'fs_2', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Term 1 Tuition Fee — Senior',
      category: 'Tuition',
      className: 'Grade 10',
      frequency: 'Quarterly',
      amount: 2100,
      latePenalty: 60,
      dueDate: '2026-10-30',
      createdAt: serverTimestamp(),
    })
  );

  const paymentsSeed = [
    { id: 'pay_1', receiptNumber: 'RCP-2026-401', studentId: 'stu_1', studentName: 'Aarav Sharma', className: 'Grade 9', feeTitle: 'Term 1 Tuition Fee', baseAmount: 1850, discountAmount: 150, penaltyAmount: 0, netAmount: 1700, amountPaid: 1700, paymentMethod: 'Online Card', status: 'Paid', dueDate: '2026-10-30' },
    { id: 'pay_2', receiptNumber: 'RCP-2026-402', studentId: 'stu_2', studentName: 'Sophia Chen', className: 'Grade 9', feeTitle: 'Term 1 Tuition Fee', baseAmount: 1850, discountAmount: 0, penaltyAmount: 0, netAmount: 1850, amountPaid: 1850, paymentMethod: 'UPI / ACH', status: 'Paid', dueDate: '2026-10-30' },
    { id: 'pay_3', receiptNumber: 'RCP-2026-403', studentId: 'stu_3', studentName: 'Liam O\'Connor', className: 'Grade 9', feeTitle: 'Term 1 Tuition Fee', baseAmount: 1850, discountAmount: 0, penaltyAmount: 50, netAmount: 1900, amountPaid: 0, paymentMethod: 'Pending', status: 'Overdue', dueDate: '2026-09-30' },
    { id: 'pay_4', receiptNumber: 'RCP-2026-404', studentId: 'stu_5', studentName: 'Noah Takahashi', className: 'Grade 10', feeTitle: 'Term 1 Tuition Fee — Senior', baseAmount: 2100, discountAmount: 200, penaltyAmount: 0, netAmount: 1900, amountPaid: 0, paymentMethod: 'Pending', status: 'Pending', dueDate: '2026-12-15' },
  ];
  for (const { id, ...p } of paymentsSeed) {
    writes.push(
      writeIfMissing('feePayments', id, {
        schoolId,
        tenantOwnerUid: uid,
        ...p,
        guardianUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  writes.push(
    writeIfMissing('expenses', 'exp_1', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Physics Laboratory Oscilloscopes',
      category: 'Equipment',
      amount: 3400,
      expenseDate: '2026-10-12',
      vendor: 'LabTech Scientific',
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('expenses', 'exp_2', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Campus Fleet Diesel & Inspection',
      category: 'Transport',
      amount: 1450,
      expenseDate: '2026-10-19',
      vendor: 'Pacific Fleet Services',
      createdAt: serverTimestamp(),
    })
  );

  writes.push(
    writeIfMissing('payroll', 'pr_1', {
      schoolId,
      tenantOwnerUid: uid,
      payslipNumber: 'PSL-2026-11-101',
      staffId: 'stf_2',
      staffName: 'Prof. Arjun Mehta',
      month: '2026-11',
      baseSalary: 5600,
      allowances: 450,
      deductions: 320,
      netPay: 5730,
      status: 'Paid',
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('payroll', 'pr_2', {
      schoolId,
      tenantOwnerUid: uid,
      payslipNumber: 'PSL-2026-11-102',
      staffId: 'stf_3',
      staffName: 'Dr. Clara Lindqvist',
      month: '2026-11',
      baseSalary: 5900,
      allowances: 500,
      deductions: 340,
      netPay: 6060,
      status: 'Paid',
      createdAt: serverTimestamp(),
    })
  );

  writes.push(
    writeIfMissing('homework', 'hw_1', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Quadratic Optimization Problem Set',
      className: 'Grade 9',
      subjectName: 'Mathematics',
      chapter: 'Chapter 4 · Quadratics',
      description: 'Complete exercises 4.2 #1–12 and include vertex verification sketches.',
      resourceUrl: 'https://academianova.edu/resources/quadratics-guide.pdf',
      dueDate: '2026-12-12',
      maxScore: 25,
      teacherName: 'Prof. Arjun Mehta',
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('homework', 'hw_2', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Refraction Lab Write-Up',
      className: 'Grade 10',
      subjectName: 'Physics',
      chapter: 'Chapter 7 · Wave Optics',
      description: 'Submit refractive index measurements and Snell Law error analysis.',
      resourceUrl: 'https://academianova.edu/resources/optics-lab.pdf',
      dueDate: '2026-12-14',
      maxScore: 30,
      teacherName: 'Dr. Clara Lindqvist',
      createdAt: serverTimestamp(),
    })
  );

  writes.push(
    writeIfMissing('libraryBooks', 'bk_1', {
      schoolId,
      tenantOwnerUid: uid,
      isbn: '978-0-262-03384-8',
      barcode: 'LIB-AN-1001',
      title: 'Introduction to Algorithms',
      author: 'Cormen, Leiserson, Rivest',
      category: 'Computer Science',
      totalCopies: 6,
      availableCopies: 5,
      digitalUrl: 'https://academianova.edu/ebooks/algorithms',
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('libraryBooks', 'bk_2', {
      schoolId,
      tenantOwnerUid: uid,
      isbn: '978-0-321-57351-3',
      barcode: 'LIB-AN-1002',
      title: 'Feynman Lectures on Physics Vol. 1',
      author: 'Richard P. Feynman',
      category: 'Physics',
      totalCopies: 4,
      availableCopies: 3,
      digitalUrl: 'https://academianova.edu/ebooks/feynman-vol1',
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('bookTransactions', 'tx_1', {
      schoolId,
      tenantOwnerUid: uid,
      bookId: 'bk_1',
      bookTitle: 'Introduction to Algorithms',
      studentId: 'stu_5',
      studentName: 'Noah Takahashi',
      issueDate: '2026-11-20',
      dueDate: '2026-12-04',
      fineAmount: 0,
      status: 'Issued',
      studentUid: uid,
      createdAt: serverTimestamp(),
    })
  );

  writes.push(
    writeIfMissing('notifications', 'ntf_1', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Winter Examination Schedule Published',
      message: 'Mid-Term and Practical schedules for Grades 1–12 are now live in the Examination module.',
      category: 'Exam',
      channel: 'In-App',
      targetRole: 'All Roles',
      read: false,
      createdAt: serverTimestamp(),
    }),
    writeIfMissing('notifications', 'ntf_2', {
      schoolId,
      tenantOwnerUid: uid,
      title: 'Absentee Alert · Grade 6-A',
      message: 'Maya Patel has not checked in by 08:30 AM. Parent SMS notification queued.',
      category: 'Attendance',
      channel: 'SMS',
      targetRole: 'Parent',
      read: false,
      createdAt: serverTimestamp(),
    })
  );

  writes.push(
    writeIfMissing('auditLogs', 'log_init', {
      schoolId,
      tenantOwnerUid: uid,
      actorUid: uid,
      actorName: displayName || 'Campus Director',
      action: 'TENANT_INITIALIZED',
      module: 'Super Admin',
      details: 'Multi-school workspace provisioned with Grades 1–12 classes, RBAC matrix, and baseline records.',
      createdAt: serverTimestamp(),
    })
  );

  await Promise.all(writes);
}

export async function ensureTenantSeeded(uid: string, email: string, displayName: string): Promise<string> {
  const existingSchools = await getDocs(query(collection(db, 'schools'), where('ownerUid', '==', uid)));

  const primarySchoolId = `sch_${uid.slice(0, 8)}_north`;
  const secondSchoolId = `sch_${uid.slice(0, 8)}_west`;
  const schoolIdsToSeed: string[] = [];

  if (existingSchools.empty) {
    await setDoc(doc(db, 'schools', primarySchoolId), {
      id: primarySchoolId,
      name: 'Academia Nova — North Campus',
      code: 'AN-NORTH',
      city: 'Seattle, WA',
      board: 'CBSE (Central Board of Secondary Education)',
      affiliationNumber: 'CBSE-2130492',
      principalName: 'Dr. Eleanor Vance',
      contactEmail: email || 'north@academianova.edu',
      contactPhone: '+1 (206) 555-0148',
      address: '420 Meridian Way, Seattle, WA 98109',
      mediumOfInstruction: 'English',
      gradeRange: 'Grade 1 – Grade 12',
      facilities: ['Science Laboratories', 'Computer Lab', 'Library & Digital Archive', 'Transport Fleet', 'RFID & Biometric Attendance'],
      plan: 'Enterprise',
      status: 'Active',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      periodsPerDay: 8,
      periodMinutes: 45,
      startTime: '08:30',
      endTime: '15:15',
      lunchAfterPeriod: 4,
      lunchMinutes: 45,
      saturdayHalfDay: true,
      saturdayPeriods: 4,
      bankAccountName: 'Academia Nova Educational Trust',
      bankName: 'First Republic Institutional Bank',
      bankBranch: 'Seattle Downtown Branch',
      bankAccountNumber: '482019384710',
      bankIfscCode: 'FRIB0001042',
      upiId: 'academianova.north@bank',
      ownerUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'schools', secondSchoolId), {
      id: secondSchoolId,
      name: 'Academia Nova — West STEM Academy',
      code: 'AN-WEST',
      city: 'Bellevue, WA',
      board: 'ICSE (Indian Certificate of Secondary Education)',
      affiliationNumber: 'ICSE-8829104',
      principalName: 'Prof. Arjun Mehta',
      contactEmail: email || 'west@academianova.edu',
      contactPhone: '+1 (425) 555-0192',
      address: '1180 Bellevue Way NE, Bellevue, WA 98004',
      mediumOfInstruction: 'English',
      gradeRange: 'Grade 1 – Grade 12',
      facilities: ['Science Laboratories', 'Computer Lab', 'Library & Digital Archive', 'Auditorium & Sports Complex'],
      plan: 'District',
      status: 'Active',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      periodsPerDay: 8,
      periodMinutes: 45,
      startTime: '08:30',
      endTime: '15:15',
      lunchAfterPeriod: 4,
      lunchMinutes: 45,
      saturdayHalfDay: true,
      saturdayPeriods: 4,
      bankAccountName: 'Academia Nova West Campus Trust',
      bankName: 'Pacific National Commerce Bank',
      bankBranch: 'Bellevue Main',
      bankAccountNumber: '903182746502',
      bankIfscCode: 'PNCB0002290',
      upiId: 'academianova.west@bank',
      ownerUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    schoolIdsToSeed.push(primarySchoolId, secondSchoolId);
  } else {
    for (const d of existingSchools.docs) {
      schoolIdsToSeed.push(d.id);
      const data = d.data();
      const patch: Record<string, unknown> = {};
      if (!data.startTime) {
        patch.periodsPerDay = 8;
        patch.periodMinutes = Number(data.periodMinutes) || 45;
        patch.startTime = '08:30';
        patch.endTime = '15:15';
        patch.lunchAfterPeriod = 4;
        patch.lunchMinutes = 45;
      }
      if (typeof data.saturdayHalfDay !== 'boolean') {
        const currentDays = Array.isArray(data.workingDays) ? [...data.workingDays] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
        if (!currentDays.includes('Sat')) currentDays.push('Sat');
        patch.workingDays = currentDays;
        patch.saturdayHalfDay = true;
        patch.saturdayPeriods = Number(data.saturdayPeriods) || Number(data.lunchAfterPeriod) || 4;
      }
      if (Object.keys(patch).length > 0) {
        patch.updatedAt = serverTimestamp();
        await updateDoc(doc(db, 'schools', d.id), patch);
      }
    }
  }

  const resolvedPrimary = schoolIdsToSeed[0] || primarySchoolId;

  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) {
    await setDoc(userRef, {
      uid,
      displayName: displayName || 'Campus Director',
      role: email === 'u8901820@gmail.com' ? 'Super Admin' : 'Parent',
      schoolId: resolvedPrimary,
      tenantOwnerUid: uid,
      department: 'Central Administration',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const privRef = doc(db, 'users', uid, 'private', 'info');
  const privSnap = await getDoc(privRef);
  if (!privSnap.exists()) {
    await setDoc(privRef, {
      uid,
      email: email || 'director@academianova.edu',
      phone: '+1 (206) 555-0148',
      address: '420 Meridian Way, Seattle, WA 98109',
      updatedAt: serverTimestamp(),
    });
  }

  await Promise.all(schoolIdsToSeed.map((sId) => seedSchoolResources(sId, uid, displayName)));
  return resolvedPrimary;
}
