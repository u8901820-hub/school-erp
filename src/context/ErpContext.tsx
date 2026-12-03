import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider, handleFirestoreError, OperationType, testConnection } from '../lib/firebase.ts';
import { DEFAULT_ROLE_MODULES, ensureTenantSeeded } from '../lib/seedData.ts';
import type {
  AcademicYear,
  Admission,
  AttendanceRecord,
  AuditLog,
  BookTransaction,
  BusVehicle,
  Classroom,
  Examination,
  ExamMark,
  ExpenseRecord,
  FeePayment,
  FeeStructure,
  HomeworkItem,
  HomeworkSubmission,
  LeaveRequest,
  LibraryBook,
  ModuleKey,
  NotificationItem,
  PayrollRecord,
  QuestionItem,
  RolePermissionConfig,
  School,
  SchoolClass,
  StaffMember,
  Student,
  Subject,
  Timetable,
  UserRole,
} from '../types/erp.ts';

interface ErpContextValue {
  user: User | null;
  authLoading: boolean;
  seeding: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  schools: School[];
  activeSchool: School | null;
  activeSchoolId: string;
  setActiveSchoolId: (id: string) => void;
  allowedModules: ModuleKey[];
  academicYears: AcademicYear[];
  rolePermissions: RolePermissionConfig[];
  admissions: Admission[];
  students: Student[];
  staff: StaffMember[];
  classes: SchoolClass[];
  subjects: Subject[];
  classrooms: Classroom[];
  timetables: Timetable[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  examinations: Examination[];
  examMarks: ExamMark[];
  questionBank: QuestionItem[];
  feeStructures: FeeStructure[];
  feePayments: FeePayment[];
  expenses: ExpenseRecord[];
  payroll: PayrollRecord[];
  homework: HomeworkItem[];
  homeworkSubmissions: HomeworkSubmission[];
  buses: BusVehicle[];
  libraryBooks: LibraryBook[];
  bookTransactions: BookTransaction[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  createRecord: (subcollection: string, data: Record<string, unknown>, id?: string) => Promise<string>;
  updateRecord: (subcollection: string, id: string, data: Record<string, unknown>, includeUpdatedAt?: boolean) => Promise<void>;
  deleteRecord: (subcollection: string, id: string) => Promise<void>;
  logAudit: (action: string, module: string, details: string) => Promise<void>;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export const ErpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [activeRole, setActiveRole] = useState<UserRole>('Super Admin');
  const [schools, setSchools] = useState<School[]>([]);
  const [activeSchoolId, setActiveSchoolId] = useState<string>('');

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionConfig[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [timetables, setTimetables] = useState<Timetable[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [examMarks, setExamMarks] = useState<ExamMark[]>([]);
  const [questionBank, setQuestionBank] = useState<QuestionItem[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [feePayments, setFeePayments] = useState<FeePayment[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [payroll, setPayroll] = useState<PayrollRecord[]>([]);
  const [homework, setHomework] = useState<HomeworkItem[]>([]);
  const [homeworkSubmissions, setHomeworkSubmissions] = useState<HomeworkSubmission[]>([]);
  const [buses, setBuses] = useState<BusVehicle[]>([]);
  const [libraryBooks, setLibraryBooks] = useState<LibraryBook[]>([]);
  const [bookTransactions, setBookTransactions] = useState<BookTransaction[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        testConnection();
        setSeeding(true);
        try {
          const initialSchool = await ensureTenantSeeded(
            nextUser.uid,
            nextUser.email || '',
            nextUser.displayName || 'School Director'
          );
          setActiveSchoolId((curr) => curr || initialSchool);
        } catch (err) {
          console.error('Initialization error:', err);
        } finally {
          setSeeding(false);
        }
      } else {
        setSchools([]);
        setActiveSchoolId('');
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to tenant schools
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'schools'), where('ownerUid', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<School, 'id'>) }));
        setSchools(list);
        if (list.length > 0) {
          setActiveSchoolId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0].id));
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'schools')
    );
    return () => unsub();
  }, [user]);

  // Subscribe to all subcollections of activeSchoolId
  useEffect(() => {
    if (!user || !activeSchoolId) return;

    const subscribeCol = <T extends { id: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      orderedByTime = false
    ) => {
      const path = `schools/${activeSchoolId}/${colName}`;
      const colRef = collection(db, 'schools', activeSchoolId, colName);
      const qRef = orderedByTime
        ? query(colRef, where('tenantOwnerUid', '==', user.uid), orderBy('createdAt', 'desc'))
        : query(colRef, where('tenantOwnerUid', '==', user.uid));
      return onSnapshot(
        qRef,
        (snap) => {
          setter(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T));
        },
        (err) => {
          // Fallback without orderBy if index not built yet, otherwise raise structured error
          if (orderedByTime && err.message.includes('index')) {
            onSnapshot(
              query(colRef, where('tenantOwnerUid', '==', user.uid)),
              (snap2) => setter(snap2.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T)),
              (err2) => handleFirestoreError(err2, OperationType.LIST, path)
            );
          } else {
            handleFirestoreError(err, OperationType.LIST, path);
          }
        }
      );
    };

    const unsubs = [
      subscribeCol<AcademicYear>('academicYears', setAcademicYears),
      subscribeCol<RolePermissionConfig>('rolePermissions', setRolePermissions),
      subscribeCol<Admission>('admissions', setAdmissions),
      subscribeCol<Student>('students', setStudents),
      subscribeCol<StaffMember>('staff', setStaff),
      subscribeCol<SchoolClass>('classes', setClasses),
      subscribeCol<Subject>('subjects', setSubjects),
      subscribeCol<Classroom>('classrooms', setClassrooms),
      subscribeCol<Timetable>('timetables', setTimetables),
      subscribeCol<AttendanceRecord>('attendance', setAttendance),
      subscribeCol<LeaveRequest>('leaveRequests', setLeaveRequests),
      subscribeCol<Examination>('examinations', setExaminations),
      subscribeCol<ExamMark>('examMarks', setExamMarks),
      subscribeCol<QuestionItem>('questionBank', setQuestionBank),
      subscribeCol<FeeStructure>('feeStructures', setFeeStructures),
      subscribeCol<FeePayment>('feePayments', setFeePayments),
      subscribeCol<ExpenseRecord>('expenses', setExpenses),
      subscribeCol<PayrollRecord>('payroll', setPayroll),
      subscribeCol<HomeworkItem>('homework', setHomework),
      subscribeCol<HomeworkSubmission>('homeworkSubmissions', setHomeworkSubmissions),
      subscribeCol<BusVehicle>('buses', setBuses),
      subscribeCol<LibraryBook>('libraryBooks', setLibraryBooks),
      subscribeCol<BookTransaction>('bookTransactions', setBookTransactions),
      subscribeCol<NotificationItem>('notifications', setNotifications),
      subscribeCol<AuditLog>('auditLogs', setAuditLogs),
    ];

    return () => unsubs.forEach((u) => u());
  }, [user, activeSchoolId]);

  const activeSchool = useMemo(
    () => schools.find((s) => s.id === activeSchoolId) || null,
    [schools, activeSchoolId]
  );

  const allowedModules = useMemo<ModuleKey[]>(() => {
    const found = rolePermissions.find((rp) => rp.role === activeRole);
    if (found && found.allowedModules.length > 0) return found.allowedModules;
    return DEFAULT_ROLE_MODULES[activeRole].modules;
  }, [rolePermissions, activeRole]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleAuthProvider);
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  const createRecord = async (subcollection: string, data: Record<string, unknown>, customId?: string) => {
    if (!user || !activeSchoolId) throw new Error('Not authenticated or no school selected.');
    const path = `schools/${activeSchoolId}/${subcollection}`;
    const payload = {
      ...data,
      schoolId: activeSchoolId,
      tenantOwnerUid: activeSchool?.ownerUid || user.uid,
    };
    try {
      if (customId) {
        await setDoc(doc(db, 'schools', activeSchoolId, subcollection, customId), payload);
        return customId;
      }
      const ref = await addDoc(collection(db, 'schools', activeSchoolId, subcollection), payload);
      return ref.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateRecord = async (
    subcollection: string,
    id: string,
    data: Record<string, unknown>,
    includeUpdatedAt = true
  ) => {
    if (!user || !activeSchoolId) throw new Error('Not authenticated or no school selected.');
    const path = `schools/${activeSchoolId}/${subcollection}/${id}`;
    const payload = includeUpdatedAt ? { ...data, updatedAt: serverTimestamp() } : data;
    try {
      await updateDoc(doc(db, 'schools', activeSchoolId, subcollection, id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteRecord = async (subcollection: string, id: string) => {
    if (!user || !activeSchoolId) throw new Error('Not authenticated or no school selected.');
    const path = `schools/${activeSchoolId}/${subcollection}/${id}`;
    try {
      await deleteDoc(doc(db, 'schools', activeSchoolId, subcollection, id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const logAudit = async (action: string, module: string, details: string) => {
    if (!user || !activeSchoolId) return;
    const path = `schools/${activeSchoolId}/auditLogs`;
    try {
      await addDoc(collection(db, 'schools', activeSchoolId, 'auditLogs'), {
        schoolId: activeSchoolId,
        tenantOwnerUid: activeSchool?.ownerUid || user.uid,
        actorUid: user.uid,
        actorName: user.displayName || user.email || 'Director',
        action: action.slice(0, 120),
        module: module.slice(0, 80),
        details: details.slice(0, 400),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  return (
    <ErpContext.Provider
      value={{
        user,
        authLoading,
        seeding,
        signInWithGoogle,
        signOutUser,
        theme,
        toggleTheme,
        activeRole,
        setActiveRole,
        schools,
        activeSchool,
        activeSchoolId,
        setActiveSchoolId,
        allowedModules,
        academicYears,
        rolePermissions,
        admissions,
        students,
        staff,
        classes,
        subjects,
        classrooms,
        timetables,
        attendance,
        leaveRequests,
        examinations,
        examMarks,
        questionBank,
        feeStructures,
        feePayments,
        expenses,
        payroll,
        homework,
        homeworkSubmissions,
        buses,
        libraryBooks,
        bookTransactions,
        notifications,
        auditLogs,
        createRecord,
        updateRecord,
        deleteRecord,
        logAudit,
      }}
    >
      {children}
    </ErpContext.Provider>
  );
};

export function useErp() {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used within ErpProvider');
  return ctx;
}
