import React, { useMemo, useState } from 'react';
import { serverTimestamp } from 'firebase/firestore';
import { Bell, CheckCheck, Plus, Trash2 } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';
import { ALL_ROLES, type NotificationItem } from '../types/erp.ts';
import {
  EmptyState,
  Modal,
  PageHeader,
  StatusLabel,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from '../components/UiPrimitives.tsx';

const CATEGORIES: NotificationItem['category'][] = [
  'Attendance',
  'Fees',
  'Exam',
  'Homework',
  'Transport',
  'Library',
  'Emergency',
  'Announcement',
];

const CHANNELS: NotificationItem['channel'][] = ['In-App', 'Email', 'SMS', 'WhatsApp'];

export const NotificationsModule: React.FC = () => {
  const { notifications, createRecord, updateRecord, deleteRecord, logAudit } = useErp();

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<{
    title: string;
    message: string;
    category: NotificationItem['category'];
    channel: NotificationItem['channel'];
    targetRole: string;
  }>({
    title: '',
    message: '',
    category: 'Announcement',
    channel: 'In-App',
    targetRole: 'All Roles',
  });

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const filtered = useMemo(() => {
    if (categoryFilter === 'All') return notifications;
    return notifications.filter((n) => n.category === categoryFilter);
  }, [notifications, categoryFilter]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRecord('notifications', {
      title: form.title.trim(),
      message: form.message.trim(),
      category: form.category,
      channel: form.channel,
      targetRole: form.targetRole,
      read: false,
      createdAt: serverTimestamp(),
    });
    await logAudit(
      'NOTIFICATION_DISPATCHED',
      'Notifications',
      `[${form.channel}] ${form.category} alert to ${form.targetRole}: ${form.title}`
    );
    setForm({ title: '', message: '', category: 'Announcement', channel: 'In-App', targetRole: 'All Roles' });
    setModalOpen(false);
  };

  const handleToggleRead = async (item: NotificationItem) => {
    // Pass includeUpdatedAt=false because firestore.rules permits updating only ['read'] on notifications
    await updateRecord('notifications', item.id, { read: !item.read }, false);
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => updateRecord('notifications', n.id, { read: true }, false)));
  };

  const handleDelete = async (item: NotificationItem) => {
    await deleteRecord('notifications', item.id);
    await logAudit('NOTIFICATION_DELETED', 'Notifications', `Removed alert: ${item.title}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Multi-Channel Alerts"
        subtitle="Real-time alerts across In-App, Email, SMS, and WhatsApp channels for attendance, fees, exams, homework, transport, and emergencies."
        actions={
          <>
            {unreadCount > 0 && (
              <button type="button" onClick={handleMarkAllRead} className={btnSecondaryCls}>
                <CheckCheck className="w-3.5 h-3.5" />
                Mark All Read ({unreadCount})
              </button>
            )}
            <button type="button" onClick={() => setModalOpen(true)} className={btnPrimaryCls}>
              <Plus className="w-3.5 h-3.5" />
              Dispatch Alert
            </button>
          </>
        }
      />

      <div className="flex flex-wrap gap-1.5">
        {['All', ...CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              categoryFilter === cat
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No alerts in this category"
          description="Dispatch a notification to parents, students, or staff members across In-App, Email, SMS, or WhatsApp channels."
          actionLabel="Dispatch Alert"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 ${
                !n.read ? 'bg-blue-50/40 dark:bg-blue-950/15' : ''
              }`}
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Bell className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{n.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{n.channel}</span>
                  <span aria-hidden="true">·</span>
                  <span>Audience: {n.targetRole}</span>
                  <span aria-hidden="true">·</span>
                  <StatusLabel status={n.read ? 'Read' : 'Unread'} tone={n.read ? 'neutral' : 'info'} />
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{n.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{n.message}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleRead(n)}
                  className={btnSecondaryCls}
                >
                  {n.read ? 'Mark Unread' : 'Mark Read'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(n)}
                  aria-label="Delete notification"
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Dispatch Multi-Channel Notification">
        <form onSubmit={handleDispatch} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Alert Title</label>
            <input
              required
              placeholder="e.g., Term 1 Report Cards Published"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as NotificationItem['category'] })}
                className={inputCls}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Channel</label>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value as NotificationItem['channel'] })}
                className={inputCls}
              >
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Role</label>
              <select
                value={form.targetRole}
                onChange={(e) => setForm({ ...form, targetRole: e.target.value })}
                className={inputCls}
              >
                <option value="All Roles">All Roles</option>
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Message Body</label>
            <textarea
              required
              rows={4}
              placeholder="Enter notification details..."
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" className={btnPrimaryCls}>
              Send Notification
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
