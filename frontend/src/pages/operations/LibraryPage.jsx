import React, { useEffect, useState } from 'react';
import { Plus, BookMarked, RotateCcw } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, formatINR, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function LibraryPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('books');
  const [books, setBooks] = useState([]);
  const [issues, setIssues] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [bookOpen, setBookOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [bookForm, setBookForm] = useState({ title: '', author: '', isbn: '', publisher: '', rack_location: '', total_copies: 5 });
  const [issueForm, setIssueForm] = useState({ book_id: '', student_id: '', due_date: todayISO() });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [b, i, st] = await Promise.all([api.get('/library/books'), api.get('/library/issues'), api.get('/students?page_size=200')]);
      setBooks(b); setIssues(i); setStudents(st.items || []);
      if (b.length && !issueForm.book_id) setIssueForm((f) => ({ ...f, book_id: b[0].id, student_id: st.items?.[0]?.id || '' }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAddBook = async (e) => {
    e.preventDefault();
    try {
      await api.post('/library/books', { ...bookForm, total_copies: Number(bookForm.total_copies) });
      toast.success('Book added to catalogue');
      setBookOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleIssue = async (e) => {
    e.preventDefault();
    try {
      await api.post('/library/issues', issueForm);
      toast.success('Book issued successfully');
      setIssueOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleReturn = async (issueId) => {
    try {
      const res = await api.post(`/library/issues/${issueId}/return`);
      toast.success(`Book returned. Fine: ${formatINR(res.fine_amount)}`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div>
      <PageHeader
        title="Library Management"
        subtitle="Book catalogue, stock tracking, issue/return workflow & automatic overdue fine calculation"
        actions={
          hasPermission('library.write') && (
            <>
              <button onClick={() => setIssueOpen(true)} className={btnSecondary}><BookMarked className="h-4 w-4" /> Issue Book</button>
              <button onClick={() => setBookOpen(true)} className={btnPrimary}><Plus className="h-4 w-4" /> Add Book</button>
            </>
          )
        }
      />

      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'books', label: `Book Catalogue (${books.length})` }, { id: 'issues', label: `Issued & Due Books (${issues.length})` }]} />

      {loading ? (
        <LoadingSpinner />
      ) : tab === 'books' ? (
        <Card>
          <DataTable
            data={books}
            searchPlaceholder="Search by title, author, ISBN..."
            columns={[
              { header: 'ISBN', accessor: 'isbn' },
              { header: 'Title', accessor: 'title', sortable: true, render: (r) => <span className="font-medium">{r.title}</span> },
              { header: 'Author', accessor: 'author' },
              { header: 'Category', accessor: 'category' },
              { header: 'Rack', accessor: 'rack_location' },
              { header: 'Available / Total', align: 'right', render: (r) => <span className="font-semibold tabular-nums">{r.available_copies} / {r.total_copies}</span> },
            ]}
          />
        </Card>
      ) : (
        <Card>
          <DataTable
            data={issues}
            columns={[
              { header: 'Book Title', accessor: 'book_title' },
              { header: 'Borrower', accessor: 'borrower' },
              { header: 'Issued On', accessor: 'issue_date', render: (r) => formatDateIN(r.issue_date) },
              { header: 'Due Date', accessor: 'due_date', render: (r) => formatDateIN(r.due_date) },
              { header: 'Fine', accessor: 'fine_amount', align: 'right', render: (r) => formatINR(r.fine_amount) },
              { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
              {
                header: 'Action',
                render: (r) =>
                  r.status !== 'returned' && hasPermission('library.write') ? (
                    <button onClick={() => handleReturn(r.id)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                      <RotateCcw className="h-3.5 w-3.5" /> Return
                    </button>
                  ) : (
                    formatDateIN(r.return_date)
                  ),
              },
            ]}
          />
        </Card>
      )}

      <Modal open={bookOpen} onClose={() => setBookOpen(false)} title="Add Book to Library Catalogue">
        <form onSubmit={handleAddBook} className="space-y-3">
          <input required placeholder="Book Title *" value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} className={inputCls} />
          <input required placeholder="Author *" value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="ISBN" value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} className={inputCls} />
            <input placeholder="Rack Location" value={bookForm.rack_location} onChange={(e) => setBookForm({ ...bookForm, rack_location: e.target.value })} className={inputCls} />
          </div>
          <input type="number" min="1" required placeholder="Total Copies" value={bookForm.total_copies} onChange={(e) => setBookForm({ ...bookForm, total_copies: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setBookOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save Book</button></div>
        </form>
      </Modal>

      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title="Issue Book to Student">
        <form onSubmit={handleIssue} className="space-y-3">
          <select required value={issueForm.book_id} onChange={(e) => setIssueForm({ ...issueForm, book_id: e.target.value })} className={inputCls}>
            {books.filter((b) => b.available_copies > 0).map((b) => <option key={b.id} value={b.id}>{b.title} ({b.available_copies} avail)</option>)}
          </select>
          <select required value={issueForm.student_id} onChange={(e) => setIssueForm({ ...issueForm, student_id: e.target.value })} className={inputCls}>
            {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.admission_number})</option>)}
          </select>
          <input type="date" required value={issueForm.due_date} onChange={(e) => setIssueForm({ ...issueForm, due_date: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setIssueOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Issue Book</button></div>
        </form>
      </Modal>
    </div>
  );
}
