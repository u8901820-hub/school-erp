import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { BookOpen, Plus, RotateCcw, Search } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { Modal, PageHeader, StatusLabel, btnPrimaryCls, btnSecondaryCls, inputCls } from '../components/UiPrimitives.tsx';
import type { BookTransaction } from '../types/erp.ts';

export const LibraryModule: React.FC = () => {
  const { user, libraryBooks, bookTransactions, students, createRecord, updateRecord, logAudit } = useErp();
  const [search, setSearch] = useState('');
  const [bookModal, setBookModal] = useState(false);
  const [issueModal, setIssueModal] = useState(false);

  const [bookForm, setBookForm] = useState({
    isbn: '',
    barcode: '',
    title: '',
    author: '',
    category: 'Sciences',
    totalCopies: 5,
    digitalUrl: '',
  });

  const [issueForm, setIssueForm] = useState({
    bookId: libraryBooks[0]?.id || '',
    studentId: students[0]?.id || '',
    dueDate: '2026-12-17',
  });

  const filteredBooks = useMemo(
    () =>
      libraryBooks.filter(
        (b) =>
          b.title.toLowerCase().includes(search.toLowerCase()) ||
          b.barcode.toLowerCase().includes(search.toLowerCase()) ||
          b.isbn.toLowerCase().includes(search.toLowerCase())
      ),
    [libraryBooks, search]
  );

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const copies = Math.round(Number(bookForm.totalCopies) || 1);
    await createRecord('libraryBooks', {
      isbn: bookForm.isbn.trim(),
      barcode: bookForm.barcode.trim().toUpperCase() || `LIB-${Date.now().toString().slice(-4)}`,
      title: bookForm.title.trim(),
      author: bookForm.author.trim(),
      category: bookForm.category.trim(),
      totalCopies: copies,
      availableCopies: copies,
      digitalUrl: bookForm.digitalUrl.trim(),
      createdAt: serverTimestamp(),
    });
    setBookModal(false);
    setBookForm({ isbn: '', barcode: '', title: '', author: '', category: 'Sciences', totalCopies: 5, digitalUrl: '' });
  };

  const handleIssueBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const book = libraryBooks.find((b) => b.id === (issueForm.bookId || libraryBooks[0]?.id));
    const stu = students.find((s) => s.id === (issueForm.studentId || students[0]?.id));
    if (!book || !stu || book.availableCopies <= 0) return;

    await createRecord('bookTransactions', {
      bookId: book.id,
      bookTitle: book.title,
      studentId: stu.id,
      studentName: stu.fullName,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: issueForm.dueDate,
      fineAmount: 0,
      status: 'Issued',
      studentUid: user.uid,
      createdAt: serverTimestamp(),
    });
    await updateRecord(
      'libraryBooks',
      book.id,
      { availableCopies: Math.max(0, book.availableCopies - 1) },
      false
    );
    await logAudit('BOOK_ISSUED', 'Library', `Issued "${book.title}" to ${stu.fullName}`);
    setIssueModal(false);
  };

  const handleReturnBook = async (tx: BookTransaction) => {
    const today = new Date().toISOString().slice(0, 10);
    const dueMs = new Date(tx.dueDate).getTime();
    const nowMs = Date.now();
    const overdueDays = Math.max(0, Math.floor((nowMs - dueMs) / (1000 * 60 * 60 * 24)));
    const fineAmount = overdueDays * 2;

    await updateRecord(
      'bookTransactions',
      tx.id,
      {
        returnDate: today,
        fineAmount,
        status: 'Returned',
      },
      false
    );
    const book = libraryBooks.find((b) => b.id === tx.bookId);
    if (book) {
      await updateRecord(
        'libraryBooks',
        book.id,
        { availableCopies: Math.min(book.totalCopies, book.availableCopies + 1) },
        false
      );
    }
    await logAudit('BOOK_RETURNED', 'Library', `Returned "${tx.bookTitle}" (Fine: $${fineAmount})`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Library Inventory & Circulation"
        subtitle="Manage catalog with ISBN/barcode search, issue and return tracking, overdue fine calculation, and digital e-books."
        actions={
          <>
            <button type="button" onClick={() => setIssueModal(true)} className={btnSecondaryCls}>
              Issue Book
            </button>
            <button type="button" onClick={() => setBookModal(true)} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Add Book
            </button>
          </>
        }
      />

      <div className="relative max-w-xs">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Scan barcode, ISBN, or title..."
          className={`${inputCls} pl-9`}
        />
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Barcode / ISBN</th>
              <th className="px-4 py-3 font-medium">Title & Author</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium text-right">Copies Available</th>
              <th className="px-4 py-3 font-medium text-right">Digital Library</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredBooks.map((b) => (
              <tr key={b.id}>
                <td className="px-4 py-3 font-mono">
                  <div>{b.barcode}</div>
                  <div className="text-[11px] text-slate-400">{b.isbn}</div>
                </td>
                <td className="px-4 py-3 font-medium">
                  <div>{b.title}</div>
                  <div className="text-[11px] text-slate-500">{b.author}</div>
                </td>
                <td className="px-4 py-3">{b.category}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {b.availableCopies} / {b.totalCopies}
                </td>
                <td className="px-4 py-3 text-right">
                  {b.digitalUrl ? (
                    <a
                      href={b.digitalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Read E-Book
                    </a>
                  ) : (
                    'Print Only'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Borrowing & Return History
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Book</th>
              <th className="px-4 py-3 font-medium">Student</th>
              <th className="px-4 py-3 font-medium">Issue / Due</th>
              <th className="px-4 py-3 font-medium text-right">Fine</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {bookTransactions.map((tx) => (
              <tr key={tx.id}>
                <td className="px-4 py-3 font-medium">{tx.bookTitle}</td>
                <td className="px-4 py-3">{tx.studentName}</td>
                <td className="px-4 py-3 tabular-nums">{tx.issueDate} → {tx.dueDate}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">${tx.fineAmount}</td>
                <td className="px-4 py-3"><StatusLabel status={tx.status} /></td>
                <td className="px-4 py-3 text-right">
                  {tx.status !== 'Returned' && (
                    <button
                      type="button"
                      onClick={() => handleReturnBook(tx)}
                      className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Return Book
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={bookModal} onClose={() => setBookModal(false)} title="Add Book to Catalog">
        <form onSubmit={handleAddBook} className="space-y-3">
          <input required placeholder="Book Title" value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} className={inputCls} />
          <input required placeholder="Author(s)" value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="ISBN" value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} className={inputCls} />
            <input placeholder="Barcode (LIB-AN-1003)" value={bookForm.barcode} onChange={(e) => setBookForm({ ...bookForm, barcode: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Category" value={bookForm.category} onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })} className={inputCls} />
            <input type="number" min={1} max={100} value={bookForm.totalCopies} onChange={(e) => setBookForm({ ...bookForm, totalCopies: Number(e.target.value) })} className={inputCls} />
          </div>
          <input placeholder="Digital E-Book URL (optional)" value={bookForm.digitalUrl} onChange={(e) => setBookForm({ ...bookForm, digitalUrl: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBookModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Add Book</button>
          </div>
        </form>
      </Modal>

      <Modal open={issueModal} onClose={() => setIssueModal(false)} title="Issue Book to Student">
        <form onSubmit={handleIssueBook} className="space-y-3">
          <select value={issueForm.bookId || libraryBooks[0]?.id || ''} onChange={(e) => setIssueForm({ ...issueForm, bookId: e.target.value })} className={inputCls}>
            {libraryBooks.filter((b) => b.availableCopies > 0).map((b) => (
              <option key={b.id} value={b.id}>{b.title} ({b.availableCopies} avail)</option>
            ))}
          </select>
          <select value={issueForm.studentId || students[0]?.id || ''} onChange={(e) => setIssueForm({ ...issueForm, studentId: e.target.value })} className={inputCls}>
            {students.map((s) => (
              <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode})</option>
            ))}
          </select>
          <div>
            <label className="block text-xs font-medium mb-1">Due Date</label>
            <input type="date" required value={issueForm.dueDate} onChange={(e) => setIssueForm({ ...issueForm, dueDate: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setIssueModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Issue Book</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
