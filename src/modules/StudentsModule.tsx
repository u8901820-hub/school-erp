import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { ArrowUpRight, CreditCard, Download, FileBadge, Plus, Search } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { ALL_GRADE_LEVELS } from '../lib/seedData.ts';
import { exportToCsv, printDocument } from '../lib/exportUtils.ts';
import {
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';
import type { Student } from '../types/erp.ts';

export const StudentsModule: React.FC = () => {
  const { user, activeSchool, students, buses, examMarks, attendance, createRecord, updateRecord, logAudit } = useErp();
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [addModal, setAddModal] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const pageSize = 8;

  const [form, setForm] = useState({
    fullName: '',
    className: 'Grade 9',
    section: 'A',
    guardianName: '',
    guardianContact: '',
    rfidTag: '',
    biometricConsent: false,
    busRouteId: '',
  });

  const filtered = useMemo(() => {
    return students.filter((s) => {
      const q = search.toLowerCase();
      const matchQ =
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q);
      const matchClass = classFilter === 'All' || s.className === classFilter;
      return matchQ && matchClass;
    });
  }, [students, search, classFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const studentCode = `STU-${new Date().getFullYear()}-${String(students.length + 1).padStart(4, '0')}`;
    const rollNumber = students.filter((s) => s.className === form.className && s.section === form.section).length + 1;
    await createRecord('students', {
      studentCode,
      fullName: form.fullName.trim(),
      className: form.className,
      section: form.section,
      rollNumber,
      guardianName: form.guardianName.trim(),
      guardianContact: form.guardianContact.trim(),
      guardianUid: user.uid,
      studentUid: user.uid,
      rfidTag: form.rfidTag.trim() || `RF-${9000 + students.length + 1}`,
      biometricConsent: form.biometricConsent,
      busRouteId: form.busRouteId,
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('STUDENT_CREATED', 'Students', `Created ${form.fullName} (${studentCode})`);
    setAddModal(false);
    setForm({ fullName: '', className: 'Grade 9', section: 'A', guardianName: '', guardianContact: '', rfidTag: '', biometricConsent: false, busRouteId: '' });
  };

  const handlePromote = async (s: Student) => {
    const idx = ALL_GRADE_LEVELS.indexOf(s.className);
    const nextClass = idx >= 0 && idx < ALL_GRADE_LEVELS.length - 1 ? ALL_GRADE_LEVELS[idx + 1] : 'Grade 12';
    await updateRecord('students', s.id, { className: nextClass, status: 'Active' });
    await logAudit('STUDENT_PROMOTED', 'Students', `Promoted ${s.fullName} from ${s.className} to ${nextClass}`);
  };

  const handleIssueTc = async (s: Student) => {
    await updateRecord('students', s.id, { status: 'Transferred' });
    await logAudit('TRANSFER_CERT_ISSUED', 'Students', `Issued Transfer Certificate for ${s.fullName}`);
    printDocument(
      `Transfer Certificate — ${s.studentCode}`,
      `
      <h1>${activeSchool?.name || 'Academia Nova'}</h1>
      <p class="meta">Official Transfer Certificate · Code: ${s.studentCode}</p>
      <div class="card">
        <p>This certifies that <strong>${s.fullName}</strong> (Student ID: ${s.studentCode}), ward of <strong>${s.guardianName}</strong>, was a bona fide student in <strong>${s.className} — Section ${s.section}</strong>.</p>
        <p>Conduct & Academic Standing: Satisfactory. Cleared for transfer as of ${new Date().toISOString().slice(0, 10)}.</p>
      </div>
      `
    );
  };

  const handlePrintIdCard = (s: Student) => {
    printDocument(
      `Student ID Card — ${s.studentCode}`,
      `
      <div class="card" style="max-width: 380px;">
        <h2>${activeSchool?.name || 'Academia Nova'}</h2>
        <p class="meta">Official Student Identity Card</p>
        <h3>${s.fullName}</h3>
        <p><strong>Student ID:</strong> ${s.studentCode}</p>
        <p><strong>Class & Section:</strong> ${s.className} · ${s.section} (Roll #${s.rollNumber})</p>
        <p><strong>RFID Tag:</strong> ${s.rfidTag || 'N/A'}</p>
        <p><strong>Guardian:</strong> ${s.guardianName} (${s.guardianContact})</p>
      </div>
      `
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Directory & Academic Profiles"
        subtitle="Manage student enrollment, guardian records, ID cards, promotions, transfer certificates, and privacy consent."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  'students-directory.csv',
                  ['Code', 'Full Name', 'Class', 'Section', 'Roll', 'Guardian', 'Contact', 'Status'],
                  filtered.map((s) => [
                    s.studentCode,
                    s.fullName,
                    s.className,
                    s.section,
                    s.rollNumber,
                    s.guardianName,
                    s.guardianContact,
                    s.status,
                  ])
                )
              }
              className={btnSecondaryCls}
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button type="button" onClick={() => setAddModal(true)} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Student
            </button>
          </>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-xs w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, STU code, guardian..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
        >
          <option value="All">All Classes</option>
          {ALL_GRADE_LEVELS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Student ID</th>
                <th className="px-4 py-3 font-medium">Full Name</th>
                <th className="px-4 py-3 font-medium">Class / Roll</th>
                <th className="px-4 py-3 font-medium">Guardian</th>
                <th className="px-4 py-3 font-medium">RFID & Privacy</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paged.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono tabular-nums">{s.studentCode}</td>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(s)}
                      className="hover:underline text-left cursor-pointer"
                    >
                      {s.fullName}
                    </button>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {s.className}-{s.section} · Roll #{s.rollNumber}
                  </td>
                  <td className="px-4 py-3">
                    <div>{s.guardianName}</div>
                    <div className="text-[11px] text-slate-500">{s.guardianContact}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {s.rfidTag || '—'} · {s.biometricConsent ? 'Consent On' : 'Manual/RFID'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={s.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => handlePrintIdCard(s)}
                      className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      ID Card
                    </button>
                    {s.status === 'Active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePromote(s)}
                          className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          Promote
                        </button>
                        <button
                          type="button"
                          onClick={() => handleIssueTc(s)}
                          className="inline-flex items-center gap-0.5 text-slate-600 dark:text-slate-300 font-medium hover:underline cursor-pointer"
                        >
                          <FileBadge className="w-3.5 h-3.5" />
                          Issue TC
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">
            Showing {paged.length} of {filtered.length} students
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className={btnSecondaryCls}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className={btnSecondaryCls}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={!!selectedStudent}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.fullName || 'Student Profile'}
        subtitle={
          selectedStudent
            ? `${selectedStudent.studentCode} · ${selectedStudent.className}-${selectedStudent.section}`
            : ''
        }
      >
        {selectedStudent && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-slate-500">Guardian</div>
                <div className="font-medium mt-0.5">{selectedStudent.guardianName}</div>
                <div className="text-slate-500">{selectedStudent.guardianContact}</div>
              </div>
              <div>
                <div className="text-slate-500">Attendance & Privacy</div>
                <div className="font-medium mt-0.5">
                  {attendance.filter((a) => a.subjectId === selectedStudent.id && a.status !== 'Absent').length} /{' '}
                  {attendance.filter((a) => a.subjectId === selectedStudent.id).length || 1} Sessions Present
                </div>
                <div className="text-slate-500">
                  Biometric Consent: {selectedStudent.biometricConsent ? 'Granted' : 'Opted Out'}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="font-semibold mb-2">Academic History</div>
              {examMarks
                .filter((m) => m.studentId === selectedStudent.id)
                .map((m) => (
                  <div key={m.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 tabular-nums">
                    <span>
                      {m.examTitle} · {m.subjectName}
                    </span>
                    <span className="font-mono font-medium">
                      {m.marksObtained}/{m.maxMarks} ({m.grade})
                    </span>
                  </div>
                ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => handlePrintIdCard(selectedStudent)} className={btnSecondaryCls}>
                Print ID Card
              </button>
              <button
                type="button"
                onClick={() => updateRecord('students', selectedStudent.id, { status: 'Withdrawn' })}
                className={btnSecondaryCls}
              >
                Mark Withdrawn
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={addModal} onClose={() => setAddModal(false)} title="Enroll New Student">
        <form onSubmit={handleCreateStudent} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Class</label>
              <select
                value={form.className}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                className={inputCls}
              >
                {ALL_GRADE_LEVELS.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Section</label>
              <select
                value={form.section}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                className={inputCls}
              >
                <option value="A">A</option>
                <option value="B">B</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Guardian Name</label>
              <input
                required
                value={form.guardianName}
                onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Guardian Contact</label>
              <input
                required
                value={form.guardianContact}
                onChange={(e) => setForm({ ...form, guardianContact: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">RFID Tag (Optional)</label>
              <input
                value={form.rfidTag}
                onChange={(e) => setForm({ ...form, rfidTag: e.target.value })}
                placeholder="RF-9025"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Transport Bus</label>
              <select
                value={form.busRouteId}
                onChange={(e) => setForm({ ...form, busRouteId: e.target.value })}
                className={inputCls}
              >
                <option value="">None / Self Commute</option>
                {buses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.busNumber} · {b.routeName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={form.biometricConsent}
              onChange={(e) => setForm({ ...form, biometricConsent: e.target.checked })}
              className="accent-blue-700"
            />
            Guardian signed opt-in biometric/face attendance consent
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddModal(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" className={btnPrimaryCls}>
              Save Student
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
