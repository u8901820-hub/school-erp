export type UserRole =
  | 'Super Admin'
  | 'School Administrator'
  | 'Principal'
  | 'Vice Principal'
  | 'Teacher'
  | 'HR Manager'
  | 'Accountant'
  | 'Librarian'
  | 'Transport Manager'
  | 'Parent'
  | 'Student';

export const ALL_ROLES: UserRole[] = [
  'Super Admin',
  'School Administrator',
  'Principal',
  'Vice Principal',
  'Teacher',
  'HR Manager',
  'Accountant',
  'Librarian',
  'Transport Manager',
  'Parent',
  'Student',
];

export type ModuleKey =
  | 'overview'
  | 'super-admin'
  | 'admissions'
  | 'students'
  | 'timetable'
  | 'attendance'
  | 'staff-payroll'
  | 'examinations'
  | 'fees-finance'
  | 'parent-portal'
  | 'student-portal'
  | 'homework-lms'
  | 'transport'
  | 'library'
  | 'ai-intelligence'
  | 'notifications'
  | 'reports';

export interface School {
  id: string;
  name: string;
  code: string;
  city?: string;
  board?: string;
  affiliationNumber?: string;
  principalName?: string;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
  mediumOfInstruction?: string;
  gradeRange?: string;
  facilities?: string[];
  plan: 'Starter' | 'Enterprise' | 'District';
  status: 'Active' | 'Trial' | 'Suspended';
  workingDays: string[];
  periodsPerDay: number;
  periodMinutes: number;
  startTime?: string;
  endTime?: string;
  lunchAfterPeriod?: number;
  lunchMinutes?: number;
  saturdayHalfDay?: boolean;
  saturdayPeriods?: number;
  bankAccountName?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  upiId?: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AcademicYear {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  name: string;
  activeTerm: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface RolePermissionConfig {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  role: UserRole;
  allowedModules: ModuleKey[];
  canEdit: boolean;
  canExport: boolean;
}

export interface Admission {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  admissionNumber: string;
  applicantName: string;
  applyingClass: string;
  guardianName: string;
  guardianContact: string;
  previousSchool?: string;
  documentsSubmitted: string[];
  admissionFeePaid: boolean;
  status: 'Pending' | 'Verified' | 'Waitlisted' | 'Approved' | 'Enrolled' | 'Rejected';
  notes?: string;
}

export interface Student {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  studentCode: string;
  fullName: string;
  className: string;
  section: string;
  rollNumber: number;
  guardianName: string;
  guardianContact: string;
  guardianUid?: string;
  studentUid?: string;
  rfidTag?: string;
  biometricConsent: boolean;
  busRouteId?: string;
  status: 'Active' | 'Promoted' | 'Transferred' | 'Withdrawn';
}

export interface StaffMember {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  employeeCode: string;
  fullName: string;
  role: string;
  department: string;
  subjects: string[];
  maxWeeklyPeriods: number;
  baseSalary: number;
  leaveBalance: number;
  status: 'Active' | 'On Leave' | 'Inactive';
  staffUid?: string;
}

export interface SchoolClass {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  name: string;
  section: string;
  shift: 'Morning' | 'Afternoon' | 'Full Day';
  capacity: number;
  classTeacherId?: string;
}

export interface Subject {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  code: string;
  name: string;
  department: string;
  periodsPerWeek: number;
  requiresLab: boolean;
  isPractical: boolean;
}

export interface Classroom {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  roomNumber: string;
  building: string;
  roomType: 'Lecture' | 'Science Lab' | 'Computer Lab' | 'Auditorium';
  capacity: number;
  available: boolean;
}

export interface TimetableSlot {
  id: string;
  day: string;
  period: number;
  shift: string;
  className: string;
  section: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  roomId: string;
  roomNumber: string;
  isPractical: boolean;
}

export interface Timetable {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  name: string;
  shift: string;
  workingDays: string[];
  periodsPerDay: number;
  lunchAfterPeriod: number;
  startTime?: string;
  endTime?: string;
  periodMinutes?: number;
  lunchMinutes?: number;
  saturdayHalfDay?: boolean;
  saturdayPeriods?: number;
  slots: TimetableSlot[];
  status: 'Draft' | 'Published';
}

export interface AttendanceRecord {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  subjectType: 'Student' | 'Staff';
  subjectId: string;
  subjectName: string;
  className?: string;
  date: string;
  period?: number;
  status: 'Present' | 'Absent' | 'Late' | 'Half-Day' | 'On Leave';
  method: 'Manual' | 'QR' | 'RFID' | 'Biometric' | 'FaceConsent';
  checkInTime?: string;
  checkOutTime?: string;
  guardianUid?: string;
  studentUid?: string;
}

export interface LeaveRequest {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  applicantType: 'Student' | 'Staff';
  applicantId: string;
  applicantName: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  requesterUid: string;
}

export interface Examination {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  title: string;
  examType: 'Unit Test' | 'Mid-Term' | 'Final' | 'Online Quiz';
  className: string;
  subjectName: string;
  examDate: string;
  maxMarks: number;
  passingMarks: number;
  status: 'Scheduled' | 'In Progress' | 'Completed' | 'Published';
}

export interface ExamMark {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  examId: string;
  examTitle: string;
  studentId: string;
  studentName: string;
  className: string;
  subjectName: string;
  marksObtained: number;
  maxMarks: number;
  grade: string;
  gpa: number;
  guardianUid?: string;
  studentUid?: string;
}

export interface QuestionItem {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  subjectName: string;
  className: string;
  questionText: string;
  options: string[];
  correctIndex: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  marks: number;
}

export interface FeeStructure {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  title: string;
  category: 'Tuition' | 'Transport' | 'Examination' | 'Library' | 'Annual';
  className: string;
  frequency: 'Monthly' | 'Quarterly' | 'Annual' | 'One-Time';
  amount: number;
  latePenalty: number;
  dueDate: string;
}

export interface FeePayment {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  receiptNumber: string;
  studentId: string;
  studentName: string;
  className: string;
  feeTitle: string;
  baseAmount: number;
  discountAmount: number;
  penaltyAmount: number;
  netAmount: number;
  amountPaid: number;
  paymentMethod: 'Online Card' | 'UPI / ACH' | 'Bank Transfer' | 'Cash' | 'Pending';
  status: 'Pending' | 'Overdue' | 'Paid';
  dueDate: string;
  guardianUid?: string;
}

export interface ExpenseRecord {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  title: string;
  category: 'Facilities' | 'Utilities' | 'Equipment' | 'Transport' | 'Supplies' | 'Payroll';
  amount: number;
  expenseDate: string;
  vendor: string;
}

export interface PayrollRecord {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  payslipNumber: string;
  staffId: string;
  staffName: string;
  month: string;
  baseSalary: number;
  allowances: number;
  deductions: number;
  netPay: number;
  status: 'Processed' | 'Paid';
}

export interface HomeworkItem {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  title: string;
  className: string;
  subjectName: string;
  chapter: string;
  description: string;
  resourceUrl?: string;
  dueDate: string;
  maxScore: number;
  teacherName: string;
}

export interface HomeworkSubmission {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  homeworkId: string;
  studentId: string;
  studentName: string;
  submissionText: string;
  attachmentName?: string;
  score?: number;
  feedback?: string;
  status: 'Submitted' | 'Graded';
  studentUid: string;
}

export interface BusVehicle {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  busNumber: string;
  plateNumber: string;
  driverName: string;
  driverPhone: string;
  routeName: string;
  stops: string[];
  currentStopIndex: number;
  capacity: number;
  assignedStudents: number;
  maintenanceStatus: 'Operational' | 'Service Due' | 'In Maintenance';
  lat: number;
  lng: number;
}

export interface LibraryBook {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  isbn: string;
  barcode: string;
  title: string;
  author: string;
  category: string;
  totalCopies: number;
  availableCopies: number;
  digitalUrl?: string;
}

export interface BookTransaction {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  bookId: string;
  bookTitle: string;
  studentId: string;
  studentName: string;
  issueDate: string;
  dueDate: string;
  returnDate?: string;
  fineAmount: number;
  status: 'Issued' | 'Returned' | 'Overdue';
  studentUid?: string;
}

export interface NotificationItem {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  title: string;
  message: string;
  category: 'Attendance' | 'Fees' | 'Exam' | 'Homework' | 'Transport' | 'Library' | 'Emergency' | 'Announcement';
  channel: 'In-App' | 'Email' | 'SMS' | 'WhatsApp';
  targetRole: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  schoolId: string;
  tenantOwnerUid: string;
  actorUid: string;
  actorName: string;
  action: string;
  module: string;
  details: string;
  createdAt?: unknown;
}

export interface TimetableConflict {
  type: 'TEACHER_DOUBLE_BOOKED' | 'ROOM_DOUBLE_BOOKED' | 'CLASS_DOUBLE_BOOKED' | 'LAB_ROOM_MISMATCH' | 'WORKLOAD_EXCEEDED' | 'UNAVAILABILITY_VIOLATION' | 'CAPACITY_SHORTAGE';
  message: string;
  day?: string;
  period?: number;
  entityName?: string;
}
