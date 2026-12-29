import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Printer, Filter } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Card, EmptyState, LoadingSpinner, PageHeader, btnPrimary, btnSecondary, inputCls } from '../../components/ui/Primitives';

export default function ReportsPage() {
  const { selectedYearId } = useAuth();
  const toast = useToast();

  const [catalog, setCatalog] = useState([]);
  const [selectedReport, setSelectedReport] = useState('fee_collection');
  const [classes, setClasses] = useState([]);
  const [filters, setFilters] = useState({ class_id: '', date_from: '', date_to: '', search: '' });
  const [dataset, setDataset] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get('/reports/catalog'), api.get('/academics/classes')]).then(([cat, cls]) => {
      setCatalog(cat);
      setClasses(cls);
    });
  }, []);

  const buildQuery = (format = 'json') => {
    const qs = new URLSearchParams({ format });
    if (selectedYearId) qs.set('academic_year_id', selectedYearId);
    if (filters.class_id) qs.set('class_id', filters.class_id);
    if (filters.date_from) qs.set('date_from', filters.date_from);
    if (filters.date_to) qs.set('date_to', filters.date_to);
    if (filters.search) qs.set('search', filters.search);
    return `/reports/${selectedReport}?${qs.toString()}`;
  };

  const fetchReport = async () => {
    setLoading(true);
    try {
      const res = await api.get(buildQuery('json'));
      setDataset(res);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [selectedReport, selectedYearId, filters.class_id]);

  return (
    <div>
      <PageHeader
        title="Centralized Reports & Analytics Hub"
        subtitle="Filterable operational, academic, attendance & financial reports with official school-branded PDF, Excel & Print"
        actions={
          <>
            <button onClick={() => window.print()} className={btnSecondary}><Printer className="h-4 w-4" /> Print</button>
            <button onClick={() => api.downloadFile(buildQuery('excel'), `${selectedReport}.xlsx`)} className={btnSecondary}><FileSpreadsheet className="h-4 w-4" /> Export Excel</button>
            <button onClick={() => api.downloadFile(buildQuery('pdf'), `${selectedReport}.pdf`, true)} className={btnPrimary}><FileText className="h-4 w-4" /> Official PDF</button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Report Selector List */}
        <Card className="lg:col-span-3 no-print" title="Available Reports">
          <div className="space-y-1">
            {catalog.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedReport(r.id)}
                className={`w-full text-left rounded-md px-3 py-2 text-xs font-medium transition-colors flex items-center justify-between ${
                  selectedReport === r.id
                    ? 'bg-brand-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{r.title}</span>
                <span className={`text-[10px] ${selectedReport === r.id ? 'text-brand-100' : 'text-slate-400'}`}>{r.category}</span>
              </button>
            ))}
          </div>
        </Card>

        {/* Report Filters + Table */}
        <div className="lg:col-span-9 space-y-4">
          <Card className="no-print">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-[11px] font-medium block mb-1">Class Filter</label>
                <select value={filters.class_id} onChange={(e) => setFilters({ ...filters, class_id: e.target.value })} className={inputCls}>
                  <option value="">All Classes</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium block mb-1">Date From</label>
                <input type="date" value={filters.date_from} onChange={(e) => setFilters({ ...filters, date_from: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="text-[11px] font-medium block mb-1">Date To</label>
                <input type="date" value={filters.date_to} onChange={(e) => setFilters({ ...filters, date_to: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="text-[11px] font-medium block mb-1">Search</label>
                <input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Name / Receipt..." className={inputCls} />
              </div>
              <button onClick={fetchReport} className={btnPrimary}><Filter className="h-4 w-4" /> Apply Filters</button>
            </div>
          </Card>

          <Card className="print-area" title={dataset?.title || 'Report'} subtitle={`Total matching rows: ${dataset?.total_rows || 0}`}>
            {loading ? (
              <LoadingSpinner />
            ) : !dataset?.rows?.length ? (
              <EmptyState title="No data matches selected filters" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-navy-900 text-white">
                      {dataset.headers.map((h, i) => <th key={i} className="px-3 py-2.5 font-semibold whitespace-nowrap">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dataset.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {row.map((cell, cIdx) => <td key={cIdx} className="px-3 py-2 whitespace-nowrap tabular-nums">{cell}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
