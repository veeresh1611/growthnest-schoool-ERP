import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateIN, formatINR } from '../../utils/format';
import { Card, DataTable, LoadingSpinner, Modal, PageHeader, StatusBadge, Tabs, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function TransportPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('routes');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.get('/transport/overview'));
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
      if (modal === 'vehicle') await api.post('/transport/vehicles', form);
      if (modal === 'driver') await api.post('/transport/drivers', form);
      if (modal === 'route') await api.post('/transport/routes', form);
      toast.success('Transport record saved');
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
        title="Transport Management"
        subtitle="School fleet, driver compliance, route stops & student route allocations"
        actions={
          hasPermission('transport.write') && (
            <>
              <button onClick={() => { setForm({ vehicle_type: 'School Bus', capacity: 40 }); setModal('vehicle'); }} className={btnSecondary}><Plus className="h-4 w-4" /> Vehicle</button>
              <button onClick={() => { setForm({ monthly_fee_inr: 1500 }); setModal('route'); }} className={btnPrimary}><Plus className="h-4 w-4" /> Route</button>
            </>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'routes', label: `Routes & Stops (${data.routes.length})` },
          { id: 'vehicles', label: `Vehicles (${data.vehicles.length})` },
          { id: 'drivers', label: `Drivers (${data.drivers.length})` },
          { id: 'allocations', label: `Student Allocations (${data.allocations.length})` },
        ]}
      />

      {tab === 'routes' && (
        <div className="space-y-5">
          <Card title="Transport Routes">
            <DataTable data={data.routes} columns={[{ header: 'Code', accessor: 'route_code' }, { header: 'Route Name', accessor: 'name' }, { header: 'Vehicle', accessor: 'vehicle' }, { header: 'Driver', accessor: 'driver' }, { header: 'Monthly Fee', align: 'right', render: (r) => formatINR(r.monthly_fee_inr) }]} />
          </Card>
          <Card title="Pickup & Drop Stops">
            <DataTable data={data.stops} columns={[{ header: 'Route', accessor: 'route_name' }, { header: 'Stop', accessor: 'stop_name' }, { header: 'Pickup', accessor: 'pickup_time' }, { header: 'Drop', accessor: 'drop_time' }]} />
          </Card>
        </div>
      )}
      {tab === 'vehicles' && (
        <Card title="Registered Fleet">
          <DataTable data={data.vehicles} columns={[{ header: 'Reg No', accessor: 'registration_no' }, { header: 'Type', accessor: 'vehicle_type' }, { header: 'Capacity', accessor: 'capacity', align: 'right' }, { header: 'Insurance Expiry', render: (r) => formatDateIN(r.insurance_expiry) }, { header: 'Status', render: (r) => <StatusBadge status={r.status} /> }]} />
        </Card>
      )}
      {tab === 'drivers' && (
        <Card title="Drivers">
          <DataTable data={data.drivers} columns={[{ header: 'Name', accessor: 'full_name' }, { header: 'Phone', accessor: 'phone' }, { header: 'License No', accessor: 'license_number' }, { header: 'Assigned Bus', accessor: 'vehicle' }, { header: 'Status', render: (r) => <StatusBadge status={r.status} /> }]} />
        </Card>
      )}
      {tab === 'allocations' && (
        <Card title="Student Route Allocations">
          <DataTable data={data.allocations} columns={[{ header: 'Student', accessor: 'student_name' }, { header: 'Route', accessor: 'route_name' }, { header: 'Monthly Fee', align: 'right', render: (r) => formatINR(r.monthly_fee_inr) }, { header: 'Status', render: (r) => <StatusBadge status={r.status} /> }]} />
        </Card>
      )}

      <Modal open={!!modal} onClose={() => setModal(null)} title={`Add ${modal || ''}`}>
        <form onSubmit={handleSave} className="space-y-3">
          {modal === 'vehicle' && (
            <>
              <input required placeholder="Registration No (e.g. KA-01-GN-3030)" value={form.registration_no || ''} onChange={(e) => setForm({ ...form, registration_no: e.target.value })} className={inputCls} />
              <input type="number" placeholder="Seating Capacity" value={form.capacity || 40} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className={inputCls} />
            </>
          )}
          {modal === 'route' && (
            <>
              <input required placeholder="Route Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input required placeholder="Route Code (e.g. RT-02)" value={form.route_code || ''} onChange={(e) => setForm({ ...form, route_code: e.target.value })} className={inputCls} />
              <input type="number" placeholder="Monthly Fee (₹)" value={form.monthly_fee_inr || 1500} onChange={(e) => setForm({ ...form, monthly_fee_inr: Number(e.target.value) })} className={inputCls} />
            </>
          )}
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setModal(null)} className={btnSecondary}>Cancel</button><button type="submit" className={btnPrimary}>Save</button></div>
        </form>
      </Modal>
    </div>
  );
}
