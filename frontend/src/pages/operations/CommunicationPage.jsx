import React, { useEffect, useState } from 'react';
import { Plus, Send, Settings2, AlertCircle } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function CommunicationPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('announcements');
  const [announcements, setAnnouncements] = useState([]);
  const [circulars, setCirculars] = useState([]);
  const [integrations, setIntegrations] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const [annOpen, setAnnOpen] = useState(false);
  const [annForm, setAnnForm] = useState({ title: '', content: '', audience: 'all', priority: 'normal' });
  const [circOpen, setCircOpen] = useState(false);
  const [circForm, setCircForm] = useState({ circular_no: '', title: '', body: '', audience: 'all', issue_date: todayISO() });
  const [sendForm, setSendForm] = useState({ channel: 'in_app', recipient_type: 'parents', recipient_contact: '', subject: '', message: '' });
  const [editInt, setEditInt] = useState(null);
  const [intForm, setIntForm] = useState({ provider_name: '', is_enabled: false, api_key_or_token: '' });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [a, c, i, h] = await Promise.all([
        api.get('/communication/announcements'),
        api.get('/communication/circulars'),
        api.get('/communication/integrations'),
        api.get('/communication/history'),
      ]);
      setAnnouncements(a); setCirculars(c); setIntegrations(i); setHistory(h);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handlePublishAnn = async (e) => {
    e.preventDefault();
    try {
      await api.post('/communication/announcements', annForm);
      toast.success('Announcement published & in-app notifications delivered');
      setAnnOpen(false);
      setAnnForm({ title: '', content: '', audience: 'all', priority: 'normal' });
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateCirc = async (e) => {
    e.preventDefault();
    try {
      await api.post('/communication/circulars', circForm);
      toast.success('Circular published');
      setCircOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/communication/send', sendForm);
      if (res.status === 'not_configured') toast.info(res.provider_note);
      else toast.success(res.provider_note);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveIntegration = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/communication/integrations/${editInt.channel}`, intForm);
      toast.success('Integration settings updated');
      setEditInt(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div>
      <PageHeader
        title="Communication Management"
        subtitle="School announcements, circulars, honest SMS / Email / WhatsApp / Payment Gateway integrations & notification audit log"
        actions={
          hasPermission('communication.write') && (
            <>
              <button onClick={() => setCircOpen(true)} className={btnSecondary}><Plus className="h-4 w-4" /> New Circular</button>
              <button onClick={() => setAnnOpen(true)} className={btnPrimary}><Plus className="h-4 w-4" /> Post Announcement</button>
            </>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'announcements', label: `Announcements (${announcements.length})` },
          { id: 'circulars', label: `Circulars (${circulars.length})` },
          { id: 'integrations', label: 'SMS / Email / WhatsApp / UPI Gateway' },
          { id: 'history', label: `Notification History (${history.length})` },
        ]}
      />

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          {tab === 'announcements' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-3">
                {announcements.map((a) => (
                  <Card key={a.id} title={a.title} subtitle={`Audience: ${a.audience.toUpperCase()} · ${formatDateIN(a.created_at)}`} action={<StatusBadge status={a.priority} />}>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{a.content}</p>
                  </Card>
                ))}
              </div>
              <Card className="lg:col-span-5" title="Dispatch Direct Message" subtitle="External channels require live credentials in Integrations tab">
                <form onSubmit={handleSend} className="space-y-3">
                  <select value={sendForm.channel} onChange={(e) => setSendForm({ ...sendForm, channel: e.target.value })} className={inputCls}>
                    <option value="in_app">In-App Notification (Live)</option>
                    <option value="sms">SMS Gateway</option>
                    <option value="email">Email (SMTP / SES)</option>
                    <option value="whatsapp">WhatsApp Business API</option>
                  </select>
                  <input required placeholder="Recipient Email / Phone *" value={sendForm.recipient_contact} onChange={(e) => setSendForm({ ...sendForm, recipient_contact: e.target.value })} className={inputCls} />
                  <input placeholder="Subject (optional)" value={sendForm.subject} onChange={(e) => setSendForm({ ...sendForm, subject: e.target.value })} className={inputCls} />
                  <textarea required rows={3} placeholder="Message content *" value={sendForm.message} onChange={(e) => setSendForm({ ...sendForm, message: e.target.value })} className={inputCls} />
                  <button type="submit" className={`${btnPrimary} w-full`}><Send className="h-4 w-4" /> Dispatch</button>
                </form>
              </Card>
            </div>
          )}

          {tab === 'circulars' && (
            <Card title="Official School Circulars">
              <DataTable
                data={circulars}
                columns={[
                  { header: 'Circular No', accessor: 'circular_no' },
                  { header: 'Title', accessor: 'title', sortable: true },
                  { header: 'Audience', accessor: 'audience' },
                  { header: 'Issue Date', accessor: 'issue_date', render: (r) => formatDateIN(r.issue_date) },
                  { header: 'Summary', accessor: 'body', render: (r) => <span className="text-xs text-slate-500">{r.body}</span> },
                ]}
              />
            </Card>
          )}

          {tab === 'integrations' && (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Honest Delivery Policy:</strong> School ERP by GrowthNest never fabricates SMS, Email, or WhatsApp delivery. Configure your school's live provider API credentials below to enable external dispatch.
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {integrations.map((item) => (
                  <Card
                    key={item.channel}
                    title={item.channel.replace('_', ' ').toUpperCase()}
                    subtitle={item.provider_name}
                    action={<StatusBadge status={item.is_configured ? 'active' : 'not_configured'} />}
                  >
                    <p className="text-xs text-slate-500 mb-4">{item.status_note}</p>
                    {hasPermission('communication.settings') && (
                      <button
                        onClick={() => {
                          setEditInt(item);
                          setIntForm({ provider_name: item.provider_name, is_enabled: item.is_enabled, api_key_or_token: '' });
                        }}
                        className={btnSecondary}
                      >
                        <Settings2 className="h-4 w-4" /> Configure Credentials
                      </button>
                    )}
                  </Card>
                ))}
              </div>
            </div>
          )}

          {tab === 'history' && (
            <Card title="Notification & Dispatch Log">
              <DataTable
                data={history}
                columns={[
                  { header: 'Date', accessor: 'created_at', render: (r) => formatDateIN(r.created_at) },
                  { header: 'Channel', accessor: 'channel', render: (r) => <span className="uppercase font-semibold text-xs">{r.channel}</span> },
                  { header: 'Recipient', accessor: 'recipient_contact' },
                  { header: 'Message', accessor: 'message', render: (r) => <span className="text-xs">{r.message}</span> },
                  { header: 'Status', accessor: 'status', render: (r) => <StatusBadge status={r.status} /> },
                  { header: 'Provider Note', accessor: 'provider_note', render: (r) => <span className="text-xs text-slate-500">{r.provider_note}</span> },
                ]}
              />
            </Card>
          )}
        </>
      )}

      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Publish School Announcement">
        <form onSubmit={handlePublishAnn} className="space-y-3">
          <input required placeholder="Title *" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className={inputCls} />
          <textarea required rows={3} placeholder="Announcement details *" value={annForm.content} onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })} className={inputCls} />
          <div className="grid grid-cols-2 gap-2">
            <select value={annForm.audience} onChange={(e) => setAnnForm({ ...annForm, audience: e.target.value })} className={inputCls}><option value="all">Everyone</option><option value="parents">Parents</option><option value="teachers">Teachers</option><option value="students">Students</option></select>
            <select value={annForm.priority} onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })} className={inputCls}><option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option></select>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setAnnOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Publish</button></div>
        </form>
      </Modal>

      <Modal open={circOpen} onClose={() => setCircOpen(false)} title="Issue School Circular">
        <form onSubmit={handleCreateCirc} className="space-y-3">
          <input required placeholder="Circular No (e.g. CIR/2026/22)" value={circForm.circular_no} onChange={(e) => setCircForm({ ...circForm, circular_no: e.target.value })} className={inputCls} />
          <input required placeholder="Circular Title" value={circForm.title} onChange={(e) => setCircForm({ ...circForm, title: e.target.value })} className={inputCls} />
          <textarea required rows={3} placeholder="Body" value={circForm.body} onChange={(e) => setCircForm({ ...circForm, body: e.target.value })} className={inputCls} />
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCircOpen(false)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Issue Circular</button></div>
        </form>
      </Modal>

      <Modal open={!!editInt} onClose={() => setEditInt(null)} title={`Configure ${editInt?.channel?.toUpperCase()} Provider`}>
        <form onSubmit={handleSaveIntegration} className="space-y-3">
          <input required placeholder="Provider Name (e.g. MSG91, Razorpay, SMTP)" value={intForm.provider_name} onChange={(e) => setIntForm({ ...intForm, provider_name: e.target.value })} className={inputCls} />
          <input type="password" placeholder="API Key / Auth Token (stored securely, never echoed)" value={intForm.api_key_or_token} onChange={(e) => setIntForm({ ...intForm, api_key_or_token: e.target.value })} className={inputCls} />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={intForm.is_enabled} onChange={(e) => setIntForm({ ...intForm, is_enabled: e.target.checked })} /> Enable live provider dispatch once credentials are saved
          </label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditInt(null)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save Config</button></div>
        </form>
      </Modal>
    </div>
  );
}
