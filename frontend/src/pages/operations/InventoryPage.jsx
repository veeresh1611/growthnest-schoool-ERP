import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, formatINR, todayISO } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function InventoryPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('assets');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.get('/inventory/overview'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (modal === 'asset') await api.post('/inventory/assets', form);
      if (modal === 'stationery') await api.post('/inventory/stationery', form);
      if (modal === 'purchase') await api.post('/inventory/purchases', form);
      toast.success('Inventory record saved');
      setModal(null);
      setForm({});
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading || !data) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Inventory & Asset Management"
        subtitle="School assets, laboratory/IT equipment, stationery stock, purchases & maintenance history"
        actions={
          hasPermission('inventory.write') && (
            <>
              <button onClick={() => { setForm({ unit: 'Packs', quantity_in_stock: 20, reorder_level: 10, unit_cost_inr: 250 }); setModal('stationery'); }} className={btnSecondary}><Plus className="h-4 w-4" /> Stationery</button>
              <button onClick={() => { setForm({ item_type: 'Equipment', quantity: 1, purchase_date: todayISO(), purchase_cost_inr: 15000 }); setModal('asset'); }} className={btnPrimary}><Plus className="h-4 w-4" /> Add Asset</button>
            </>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'assets', label: `School Assets (${data.assets.length})` },
          { id: 'stationery', label: `Stationery & Stock (${data.stationery.length})` },
          { id: 'purchases', label: `Purchase Records (${data.purchases.length})` },
          { id: 'maintenance', label: `Maintenance (${data.maintenance.length})` },
        ]}
      />

      {tab === 'assets' && (
        <Card>
          <DataTable data={data.assets} columns={[{ header: 'Code', accessor: 'asset_code' }, { header: 'Asset Name', accessor: 'name', sortable: true }, { header: 'Type', accessor: 'item_type' }, { header: 'Location', accessor: 'location' }, { header: 'Qty', accessor: 'quantity', align: 'right' }, { header: 'Value', align: 'right', render: (r) => formatINR(r.purchase_cost_inr) }, { header: 'Condition', render: (r) => <StatusBadge status={r.condition_status} /> }]} />
        </Card>
      )}
      {tab === 'stationery' && (
        <Card>
          <DataTable data={data.stationery} columns={[{ header: 'SKU', accessor: 'sku' }, { header: 'Item', accessor: 'name' }, { header: 'In Stock', align: 'right', render: (r) => `${r.quantity_in_stock} ${r.unit}` }, { header: 'Reorder Level', accessor: 'reorder_level', align: 'right' }, { header: 'Unit Cost', align: 'right', render: (r) => formatINR(r.unit_cost_inr) }, { header: 'Status', render: (r) => <StatusBadge status={r.low_stock ? 'overdue' : 'good'} /> }]} />
        </Card>
      )}
      {tab === 'purchases' && (
        <Card>
          <DataTable data={data.purchases} columns={[{ header: 'Invoice', accessor: 'invoice_no' }, { header: 'Vendor', accessor: 'vendor_name' }, { header: 'Description', accessor: 'item_description' }, { header: 'Qty', accessor: 'quantity', align: 'right' }, { header: 'Total Cost', align: 'right', render: (r) => formatINR(r.total_cost_inr) }, { header: 'Date', render: (r) => formatDateIN(r.purchase_date) }]} />
        </Card>
      )}
      {tab === 'maintenance' && (
        <Card>
          <DataTable data={data.maintenance} columns={[{ header: 'Asset', accessor: 'asset_name' }, { header: 'Date', render: (r) => formatDateIN(r.maintenance_date) }, { header: 'Issue', accessor: 'issue_description' }, { header: 'Technician', accessor: 'vendor' }, { header: 'Cost', align: 'right', render: (r) => formatINR(r.cost_inr) }, { header: 'Status', render: (r) => <StatusBadge status={r.status} /> }]} />
        </Card>
      )}

      <Modal open={!!modal} onClose={() => setModal(null)} title={`Add ${modal || ''}`}>
        <form onSubmit={handleSave} className="space-y-3">
          {modal === 'asset' && (
            <>
              <input required placeholder="Asset Code (e.g. IT-09)" value={form.asset_code || ''} onChange={(e) => setForm({ ...form, asset_code: e.target.value })} className={inputCls} />
              <input required placeholder="Asset Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input placeholder="Location (e.g. Physics Lab)" value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} className={inputCls} />
              <input type="number" placeholder="Purchase Cost (₹)" value={form.purchase_cost_inr || 0} onChange={(e) => setForm({ ...form, purchase_cost_inr: Number(e.target.value) })} className={inputCls} />
            </>
          )}
          {modal === 'stationery' && (
            <>
              <input required placeholder="SKU" value={form.sku || ''} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={inputCls} />
              <input required placeholder="Item Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input type="number" placeholder="Quantity in Stock" value={form.quantity_in_stock || 0} onChange={(e) => setForm({ ...form, quantity_in_stock: Number(e.target.value) })} className={inputCls} />
            </>
          )}
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save</button></div>
        </form>
      </Modal>
    </div>
  );
}
