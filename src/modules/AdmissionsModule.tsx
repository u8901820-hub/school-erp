import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Plus, Search, UserCheck } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { ALL_GRADE_LEVELS } from '../lib/seedData.ts';
import {
  MetricTile,
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';
import type { Admission } from '../types/erp.ts';

export const AdmissionsModule: React.FC = () => {
  const { user, admissions, students, createRecord, updateRecord, logAudit } = useErp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    applicantName: '',
    applyingClass: 'Grade 9',
    guardianName: '',
    guardianContact: '',
    previousSchool: '',
    documentsSubmitted: ['Birth Certificate', 'Transcript'],
    admissionFeePaid: false,
    notes: '',
  });

  const filtered = useMemo(() => {
    return admissions.filter((a) => {
      const matchSearch =
        a.applicantName.toLowerCase().includes(search.toLowerCase()) ||
        a.admissionNumber.toLowerCase().includes(search.toLowerCase()) ||
        a.guardianName.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'All' || a.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [admissions, search, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const seq = 1000 + admissions.length + 1;
      const admissionNumber = `ADM-${new Date().getFullYear()}-${seq}`;
      await createRecord('admissions', {
        admissionNumber,
        applicantName: form.applicantName.trim(),
        applyingClass: form.applyingClass,
        guardianName: form.guardianName.trim(),
        guardianContact: form.guardianContact.trim(),
        previousSchool: form.previousSchool.trim(),
        documentsSubmitted: form.documentsSubmitted,
        admissionFeePaid: form.admissionFeePaid,
        status: 'Pending',
        notes: form.notes.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('ADMISSION_APPLIED', 'Admissions', `Application ${admissionNumber} filed for ${form.applicantName}`);
      setModalOpen(false);
      setForm({
        applicantName: '',
        applyingClass: 'Grade 9',
        guardianName: '',
        guardianContact: '',
        previousSchool: '',
        documentsSubmitted: ['Birth Certificate', 'Transcript'],
        admissionFeePaid: false,
        notes: '',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (adm: Admission, status: Admission['status']) => {
    await updateRecord('admissions', adm.id, { status });
    await logAudit('ADMISSION_STATUS', 'Admissions', `${adm.admissionNumber} marked ${status}`);
  };

  const handleEnroll = async (adm: Admission) => {
    if (!user) return;
    const stuNum = String(students.length + 1).padStart(4, '0');
    const studentCode = `STU-${new Date().getFullYear()}-${stuNum}`;
    const rollNumber = students.filter((s) => s.className === adm.applyingClass).length + 1;

    await createRecord('students', {
      studentCode,
      fullName: adm.applicantName,
      className: adm.applyingClass,
      section: 'A',
      rollNumber,
      guardianName: adm.guardianName,
      guardianContact: adm.guardianContact,
      guardianUid: user.uid,
      studentUid: user.uid,
      rfidTag: `RF-${9000 + students.length + 1}`,
      biometricConsent: false,
      busRouteId: '',
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateRecord('admissions', adm.id, { status: 'Enrolled' });
    await logAudit('STUDENT_ENROLLED', 'Admissions', `Enrolled ${adm.applicantName} as ${studentCode}`);
  };

  const toggleDoc = (docName: string) => {
    setForm((prev) => ({
      ...prev,
      documentsSubmitted: prev.documentsSubmitted.includes(docName)
        ? prev.documentsSubmitted.filter((d) => d !== docName)
        : [...prev.documentsSubmitted, docName],
    }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admission Management"
        subtitle="Online registration, document verification, waiting list tracking, auto admission numbering, and one-click enrollment."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className={btnPrimaryCls}>
            <Plus className="w-3.5 h-3.5" />
            New Application
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Total Applications" value={admissions.length} meta="Current academic cycle" />
        <MetricTile
          label="Pending & Verified"
          value={admissions.filter((a) => a.status === 'Pending' || a.status === 'Verified').length}
          meta="Awaiting committee review"
        />
        <MetricTile
          label="Waitlisted"
          value={admissions.filter((a) => a.status === 'Waitlisted').length}
          meta="Seat-capacity queue"
        />
        <MetricTile
          label="Approved / Enrolled"
          value={admissions.filter((a) => a.status === 'Approved' || a.status === 'Enrolled').length}
          meta="Ready or active in directory"
        />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-xs w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search applicant or ADM #"
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {['All', 'Pending', 'Verified', 'Waitlisted', 'Approved', 'Enrolled', 'Rejected'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === s
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Admission #</th>
                <th className="px-4 py-3 font-medium">Applicant</th>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium">Guardian</th>
                <th className="px-4 py-3 font-medium">Documents & Fee</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((adm) => (
                <tr key={adm.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono tabular-nums">{adm.admissionNumber}</td>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                    <div>{adm.applicantName}</div>
                    {adm.previousSchool && (
                      <div className="text-[11px] text-slate-500">{adm.previousSchool}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">{adm.applyingClass}</td>
                  <td className="px-4 py-3">
                    <div>{adm.guardianName}</div>
                    <div className="text-[11px] text-slate-500">{adm.guardianContact}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                    {adm.documentsSubmitted.length} docs · {adm.admissionFeePaid ? 'Fee Paid' : 'Fee Unpaid'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={adm.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    {adm.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(adm, 'Verified')}
                        className="text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                      >
                        Verify
                      </button>
                    )}
                    {(adm.status === 'Pending' || adm.status === 'Verified' || adm.status === 'Waitlisted') && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(adm, 'Approved')}
                          className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(adm, 'Waitlisted')}
                          className="text-amber-700 dark:text-amber-400 font-medium hover:underline cursor-pointer"
                        >
                          Waitlist
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(adm, 'Rejected')}
                          className="text-red-700 dark:text-red-400 font-medium hover:underline cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {adm.status === 'Approved' && (
                      <button
                        type="button"
                        onClick={() => handleEnroll(adm)}
                        className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Enroll Student
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Online Admission Registration">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Applicant Full Name</label>
              <input
                required
                value={form.applicantName}
                onChange={(e) => setForm({ ...form, applicantName: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Applying Class</label>
              <select
                value={form.applyingClass}
                onChange={(e) => setForm({ ...form, applyingClass: e.target.value })}
                className={inputCls}
              >
                {ALL_GRADE_LEVELS.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Parent / Guardian Name</label>
              <input
                required
                value={form.guardianName}
                onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Guardian Email or Phone</label>
              <input
                required
                value={form.guardianContact}
                onChange={(e) => setForm({ ...form, guardianContact: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Previous School</label>
            <input
              value={form.previousSchool}
              onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Submitted Documents</label>
            <div className="flex flex-wrap gap-3 text-xs">
              {['Birth Certificate', 'Transcript', 'Immunization', 'Transfer Certificate'].map((docName) => (
                <label key={docName} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.documentsSubmitted.includes(docName)}
                    onChange={() => toggleDoc(docName)}
                    className="accent-blue-700"
                  />
                  {docName}
                </label>
              ))}
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={form.admissionFeePaid}
              onChange={(e) => setForm({ ...form, admissionFeePaid: e.target.checked })}
              className="accent-blue-700"
            />
            Admission processing fee received
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
