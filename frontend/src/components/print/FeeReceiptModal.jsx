import React from 'react';
import { Printer, Download, X, Building2 } from 'lucide-react';
import { api } from '../../api/client';
import { formatINR } from '../../utils/format';
import { btnPrimary, btnSecondary } from '../ui/Primitives';

/**
 * Commercial-grade White-Label School Fee Receipt viewer + direct Print + Official PDF download.
 * Dynamically renders the active school's uploaded logo, letterhead, student info, itemized INR fees, and signature.
 */
export default function FeeReceiptModal({ receipt, onClose, pdfUrlOverride }) {
  if (!receipt) return null;
  const sch = receipt.school || {};

  const handleDownloadPdf = async () => {
    const url = pdfUrlOverride || `/fees/receipts/${receipt.payment_id}/pdf`;
    await api.downloadFile(url, `Receipt_${receipt.receipt_number.replace(/\//g, '_')}.pdf`, true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-lg bg-white text-slate-900 shadow-2xl border border-slate-200 my-6">
        {/* Action Bar (hidden when printing) */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 rounded-t-lg">
          <div>
            <p className="text-sm font-semibold text-slate-900">Official Fee Receipt — {receipt.receipt_number}</p>
            <p className="text-xs text-slate-500">White-label branded with {sch.name || 'School'} details</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => window.print()} className={btnPrimary}>
              <Printer className="h-4 w-4" /> Print Receipt
            </button>
            <button type="button" onClick={handleDownloadPdf} className={btnSecondary}>
              <Download className="h-4 w-4" /> Official PDF
            </button>
            <button onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-slate-200">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Receipt Body */}
        <div className="print-area p-7 bg-white text-slate-900">
          {/* School Letterhead */}
          <div className="flex items-start justify-between gap-4 border-b-2 border-navy-800 pb-4">
            <div className="flex items-start gap-4">
              {sch.logo_url ? (
                <img
                  src={sch.logo_url}
                  alt={sch.name}
                  className="h-16 w-16 object-contain rounded border border-slate-200 bg-white p-1"
                />
              ) : (
                <div className="h-16 w-16 rounded border border-slate-200 bg-brand-50 flex items-center justify-center text-brand-700 shrink-0">
                  <Building2 className="h-8 w-8" />
                </div>
              )}
              <div>
                <h2 className="text-xl font-bold text-navy-900 leading-tight">{sch.name}</h2>
                {sch.tagline && <p className="text-xs italic text-slate-500">{sch.tagline}</p>}
                {sch.address && <p className="text-xs text-slate-600 mt-1">{sch.address}</p>}
                <p className="text-xs text-slate-600">
                  {[
                    sch.board_type && `Board: ${sch.board_type}`,
                    sch.affiliation_no && `Affiliation: ${sch.affiliation_no}`,
                    sch.udise_code && `UDISE: ${sch.udise_code}`,
                  ]
                    .filter(Boolean)
                    .join(' | ')}
                </p>
                <p className="text-xs text-slate-600">
                  {[sch.phone && `Tel: ${sch.phone}`, sch.email && `Email: ${sch.email}`].filter(Boolean).join(' | ')}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <span className="inline-block rounded bg-brand-700 px-3 py-1 text-xs font-bold tracking-wider text-white">
                FEE RECEIPT
              </span>
              <p className="mt-2 text-xs font-semibold text-slate-800 tabular-nums">{receipt.receipt_number}</p>
              <p className="text-xs text-slate-500">Date: {receipt.payment_date_display}</p>
            </div>
          </div>

          {/* Student & Payment Metadata */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 bg-slate-50 border border-slate-200 rounded p-4 my-4 text-xs">
            <div>
              <span className="text-slate-500 block">Student Name</span>
              <span className="font-semibold text-slate-900">{receipt.student_name}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Admission No.</span>
              <span className="font-semibold text-slate-900 tabular-nums">{receipt.admission_number}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Class & Section</span>
              <span className="font-semibold text-slate-900">{receipt.class_section} (Roll: {receipt.roll_number || '-'})</span>
            </div>
            <div>
              <span className="text-slate-500 block">Parent / Father Name</span>
              <span className="font-semibold text-slate-900">{receipt.parent_name}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Academic Year</span>
              <span className="font-semibold text-slate-900">{receipt.academic_year}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Payment Mode & Ref</span>
              <span className="font-semibold text-slate-900 uppercase">
                {receipt.payment_mode} {receipt.transaction_ref ? `(${receipt.transaction_ref})` : ''}
              </span>
            </div>
          </div>

          {/* Fee Breakdown Table */}
          <table className="w-full text-xs border border-slate-200 mb-4">
            <thead>
              <tr className="bg-navy-900 text-white">
                <th className="py-2 px-3 text-left w-10">#</th>
                <th className="py-2 px-3 text-left">Fee Particulars</th>
                <th className="py-2 px-3 text-right w-36">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(receipt.breakdown || []).map((item, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-3 text-slate-500">{idx + 1}</td>
                  <td className="py-2 px-3 text-slate-800">{item.label}</td>
                  <td className="py-2 px-3 text-right tabular-nums font-medium">{formatINR(item.amount, 2)}</td>
                </tr>
              ))}
              {Number(receipt.late_fee_component || 0) > 0 && (
                <tr>
                  <td className="py-2 px-3"></td>
                  <td className="py-2 px-3 text-slate-800">Late Payment Fee</td>
                  <td className="py-2 px-3 text-right tabular-nums">{formatINR(receipt.late_fee_component, 2)}</td>
                </tr>
              )}
              <tr className="bg-brand-50 font-bold text-brand-900">
                <td className="py-2.5 px-3" colSpan={2}>Amount Paid Now</td>
                <td className="py-2.5 px-3 text-right tabular-nums text-sm">{formatINR(receipt.amount, 2)}</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 text-slate-500" colSpan={2}>Total Annual Fee</td>
                <td className="py-1.5 px-3 text-right tabular-nums">{formatINR(receipt.total_fee, 2)}</td>
              </tr>
              {Number(receipt.concession_amount || 0) > 0 && (
                <tr>
                  <td className="py-1.5 px-3 text-slate-500" colSpan={2}>Approved Concession / Scholarship</td>
                  <td className="py-1.5 px-3 text-right tabular-nums text-emerald-700">- {formatINR(receipt.concession_amount, 2)}</td>
                </tr>
              )}
              <tr>
                <td className="py-1.5 px-3 text-slate-500" colSpan={2}>Cumulative Fees Paid (including this receipt)</td>
                <td className="py-1.5 px-3 text-right tabular-nums">{formatINR(receipt.cumulative_paid, 2)}</td>
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <td className="py-2 px-3 text-slate-800" colSpan={2}>Remaining Balance Outstanding</td>
                <td className="py-2 px-3 text-right tabular-nums text-red-700">{formatINR(receipt.balance_amount, 2)}</td>
              </tr>
            </tbody>
          </table>

          <p className="text-xs text-slate-700 mb-6">
            <span className="font-semibold">Amount in Words:</span> {receipt.amount_in_words}
            {receipt.remarks && (
              <>
                <br />
                <span className="font-semibold">Remarks:</span> {receipt.remarks}
              </>
            )}
          </p>

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-8 pt-6 mt-4">
            <div>
              <div className="h-10" />
              <div className="border-t border-slate-400 pt-1 text-xs text-slate-600 w-48">Parent / Depositor Signature</div>
            </div>
            <div className="text-right flex flex-col items-end">
              {sch.signature_url ? (
                <img src={sch.signature_url} alt="Signature" className="h-10 object-contain mb-1" />
              ) : (
                <div className="h-10" />
              )}
              <div className="border-t border-slate-400 pt-1 text-xs font-medium text-slate-700 w-56 text-right">
                Authorized Signatory / Accounts Office
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-6 pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
            <span>{sch.receipt_footer}</span>
            {sch.show_powered_by && (
              <span className="text-brand-700 font-medium shrink-0 ml-4">Powered by School ERP by GrowthNest</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
