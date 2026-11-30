'use client';

// Operations → Cases: the backend team's working sheet inside the CRM.
// One tab per service (like the Google Sheet tabs), filters, inline status
// changes, editing and CSV export. Cases only come from converted leads
// (automatically, or "Hand over lead" for older ones) or a sheet import.

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Search, Loader2, Download, ArrowLeft, ClipboardList, RefreshCw, Upload, UserCheck, ArrowRight, Pencil, Copy, Check, Eye } from 'lucide-react';
import * as api from '@/lib/api';
import type { OpsCase, CaseStatus } from '@/lib/types';
import {
  CASE_STATUS, OPS_SERVICES, SERVICE_TAB, statusInfo, rupees, thisMonth, monthLabel, pctTone, isAutoCompleteCase, DONE_STATUSES, columnsFor, columnLabel, tc, type CaseColumn,
} from '@/lib/opsConfig';
import CaseEditor from '@/components/operations/CaseEditor';
import HandoverModal from '@/components/operations/HandoverModal';
import ImportCasesModal from '@/components/operations/ImportCasesModal';

// Admins see every sale and can edit, import, export and hand over.
// Team members see only the sales they handle (their own converted leads),
// view-only: no edit, import, export, hand-over or amount totals.
export default function CasesPage() {
  const [me, setMe] = useState<{ role: string; name: string } | null>(null);
  useEffect(() => {
    try {
      const a = JSON.parse(localStorage.getItem('crm-auth') || '{}');
      setMe({ role: a?.userId ? a.role || 'employee' : '', name: a?.name || '' });
    } catch { setMe({ role: '', name: '' }); }
  }, []);
  if (!me) return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 text-blue-600 animate-spin" /></div>;
  if (!me.role) return <p className="text-sm text-gray-500 text-center py-20">Please log in.</p>;
  return (
    <Suspense fallback={null}>
      <Cases isAdmin={me.role === 'admin'} me={me.name} />
    </Suspense>
  );
}

const fmtDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' }) : '';
// 26/11/2026 — full date, like the sheet.
const fmtDay = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';
const fmtYmd = (ymd: string) => {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
};

function Cases({ isAdmin, me }: { isAdmin: boolean; me: string }) {
  const sp = useSearchParams();
  // ?q= (from a lead page) searches every month for that customer.
  const initialQ = sp.get('q') ?? '';
  const [month, setMonth] = useState(sp.get('month') ?? (initialQ ? '' : thisMonth()));
  const [tab, setTab] = useState(sp.get('service') ?? '');
  const [status, setStatus] = useState(sp.get('status') ?? '');
  // Team members: always only their own sales.
  const [handledBy, setHandledBy] = useState(isAdmin ? sp.get('handledBy') ?? '' : me);
  const [q, setQ] = useState(initialQ);
  const [search, setSearch] = useState(initialQ);
  const [rows, setRows] = useState<OpsCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [team, setTeam] = useState<string[]>([]);
  const [editing, setEditing] = useState<OpsCase | null>(null);
  const [showHandover, setShowHandover] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [pending, setPending] = useState(0); // converted leads without a case

  const loadPending = useCallback(() => {
    api.listPendingLeads().then((r) => setPending(r.total)).catch(() => setPending(0));
  }, []);
  useEffect(() => { if (isAdmin) loadPending(); }, [loadPending, isAdmin]);

  // Debounce the search box.
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(t); }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // "open" = everything not completed/cancelled, from any month.
      const open = status === 'open';
      setRows(await api.listCases({ month: open ? '' : month, status: open ? '' : status, open, search }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load cases');
    } finally {
      setLoading(false);
    }
  }, [month, status, search]);

  useEffect(() => { load(); }, [load]);

  // "Whole team" filter: only the team members in Team Settings (active
  // employees), each once, written "Ganesh" — not every spelling found in
  // the cases ("GANESH", "Ganesh" …).
  useEffect(() => {
    api.listUsers()
      .then((us) => setTeam(us.filter((u) => u.status !== 'inactive' && u.role === 'employee').map((u) => tc(u.name))))
      .catch(() => setTeam([]));
  }, []);
  const norm = (s?: string) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const teamOptions = useMemo(() => {
    const seen = new Set<string>();
    return team.filter((n) => !seen.has(norm(n)) && !!seen.add(norm(n))).sort((a, b) => a.localeCompare(b));
  }, [team]);

  // Handled-by filter matches however the name was typed in the case.
  const teamRows = useMemo(
    () => (handledBy ? rows.filter((r) => norm(r.handledBy) === norm(handledBy)) : rows),
    [rows, handledBy],
  );
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    teamRows.forEach((r) => { c[r.service] = (c[r.service] || 0) + 1; });
    return c;
  }, [teamRows]);
  const tabs = OPS_SERVICES.filter((s) => counts[s] || s === tab || ['Passport', 'PAN Card', 'Police Verification Certificate (PVC)', 'Senior Citizen Card', 'Affidavits / Annexure', 'Complaint Copy'].includes(s));
  const visible = tab ? teamRows.filter((r) => r.service === tab) : teamRows;
  // Columns for this tab, in the order of the team's sheet for that service.
  const cols = columnsFor(tab);
  // Latest added first (by when the case was created, so a lead handed over
  // today is on top even if it converted earlier); Sl No still runs 1, 2, 3 …
  // down the page.
  const sorted = useMemo(
    () => [...visible].sort((a, b) =>
      String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date)) || b.caseNo - a.caseNo),
    [visible],
  );

  // Pagination — back to page 1 whenever the filters or tab change.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  useEffect(() => { setPage(1); }, [tab, month, status, handledBy, search, pageSize]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);
  const offset = (safePage - 1) * pageSize;

  const sum = useMemo(() => {
    // Approved / completed / rejected / cancelled all count as done.
    const done = visible.filter((r) => DONE_STATUSES.includes(r.status));
    const completed = done.length;
    const live = visible.length;
    const mmd = (list: OpsCase[]) => list.reduce((s, r) => s + (r.amount || 0), 0);
    const govt = (list: OpsCase[]) => list.reduce((s, r) => s + (r.extraAmount || 0), 0);
    return {
      total: visible.length, completed,
      pct: live ? Math.round((completed / live) * 100) : 0,
      mmd: mmd(visible), govt: govt(visible),
      doneMmd: mmd(done), doneGovt: govt(done),
    };
  }, [visible]);

  const changeStatus = async (c: OpsCase, s: CaseStatus) => {
    setRows((rs) => rs.map((r) => (r.id === c.id ? { ...r, status: s } : r)));
    try {
      const saved = await api.updateCase(c.id, { status: s });
      setRows((rs) => rs.map((r) => (r.id === c.id ? saved : r)));
    } catch {
      setRows((rs) => rs.map((r) => (r.id === c.id ? c : r)));
      window.alert('Could not update the status — please try again.');
    }
  };

  const exportCsv = () => {
    const head = ['Sl No', 'Date', 'Service', 'Type', 'Scheme', 'Category', 'Source', 'City', 'Handled by', 'Name', 'Mobile', 'Email', 'Status', 'Portal login ID', 'Appointment', 'Ack / application no', 'MMD fee', 'Govt fee', 'Total', 'Payment mode', 'Remarks'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = sorted.map((r, i) => [
      i + 1, fmtDay(r.date), r.service, r.appType, r.scheme, r.category, r.source, r.city, r.handledBy, r.name, r.phone, r.email,
      statusInfo(r.status).label, r.portalLoginId, fmtYmd(r.appointmentDate), r.applicationNo, r.amount, r.extraAmount,
      (r.amount || 0) + (r.extraAmount || 0), r.paymentMode, r.remarks,
    ].map(esc).join(','));
    const blob = new Blob(['﻿' + [head.map(esc).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `operations-${(tab ? SERVICE_TAB[tab] ?? tab : 'all').replace(/\W+/g, '-')}-${status === 'open' ? 'open' : month || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const onSaved = (c: OpsCase) => {
    setRows((rs) => (rs.some((r) => r.id === c.id) ? rs.map((r) => (r.id === c.id ? c : r)) : [c, ...rs]));
    setEditing(null);
  };

  const ctl = 'px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:border-blue-400';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isAdmin && (
            <Link href="/operations" className="p-2 rounded-xl border border-gray-200 hover:bg-white" title="Sales overview">
              <ArrowLeft className="w-4 h-4 text-gray-600" />
            </Link>
          )}
          <div className="w-11 h-11 bg-gradient-to-br from-teal-500 to-teal-600 rounded-2xl flex items-center justify-center shadow-sm shadow-teal-200">
            <ClipboardList className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">{isAdmin ? 'Sales' : 'My Sales'}</h1>
            <p className="text-sm text-gray-400">
              {isAdmin ? 'Converted leads land here automatically — track each one to completion' : `Your converted leads${me ? ` (handled by ${me})` : ''} — track each one to completion`}
            </p>
          </div>
        </div>
        {isAdmin && <div className="flex items-center gap-2">
          <button onClick={exportCsv} disabled={!visible.length} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50">
            <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export CSV</span>
          </button>
          <button onClick={() => setShowImport(true)} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50" title="Import your existing Google Sheet tabs">
            <Upload className="w-4 h-4" /> <span className="hidden sm:inline">Import sheet</span>
          </button>
          <button onClick={() => setShowHandover(true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm shadow-blue-200">
            <UserCheck className="w-4 h-4" /> Hand over lead
            {pending > 0 && <span className="bg-white/25 text-[11px] px-1.5 rounded-full">{pending}</span>}
          </button>
        </div>}
      </div>

      {/* How cases arrive */}
      {isAdmin && pending > 0 ? (
        <button onClick={() => setShowHandover(true)} className="w-full flex items-center gap-3 text-left bg-amber-50 border border-amber-100 rounded-2xl px-4 py-3 hover:bg-amber-100/60">
          <UserCheck className="w-5 h-5 text-amber-600 flex-shrink-0" />
          <span className="flex-1 text-sm text-amber-800">
            <b>{pending} converted lead{pending > 1 ? 's are' : ' is'} waiting</b> to be handed over to operations (converted before this module, or not picked up yet).
          </span>
          <ArrowRight className="w-4 h-4 text-amber-600" />
        </button>
      ) : null}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-wrap items-center gap-2">
        <input type="month" className={ctl} value={month} onChange={(e) => setMonth(e.target.value)} disabled={status === 'open'} title="Month the case started" />
        {month && status !== 'open' && <button onClick={() => setMonth('')} className="text-xs font-semibold text-gray-500 hover:text-gray-800">All months</button>}
        <select className={ctl} value={tab} onChange={(e) => setTab(e.target.value)} title="Service">
          <option value="">All services</option>
          {OPS_SERVICES.map((s) => <option key={s} value={s}>{s}{counts[s] ? ` (${counts[s]})` : ''}</option>)}
        </select>
        <select className={ctl} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="open">Open (any month)</option>
          {CASE_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        {isAdmin && (
          <select className={ctl} value={handledBy} onChange={(e) => setHandledBy(e.target.value)}>
            <option value="">Whole team</option>
            {teamOptions.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className={`${ctl} w-full pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone, email, application no…" />
        </div>
        <button onClick={load} className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50" title="Refresh"><RefreshCw className={`w-4 h-4 text-gray-500 ${loading ? 'animate-spin' : ''}`} /></button>
      </div>

      {/* Service tabs — like the sheet's tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[['', 'All'] as const, ...tabs.map((s) => [s, SERVICE_TAB[s] ?? s] as const)].map(([key, label]) => {
          const n = key ? counts[key] || 0 : teamRows.length;
          const active = tab === key;
          return (
            <button
              key={key || 'all'}
              onClick={() => setTab(key)}
              className={`flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold px-3.5 py-2 rounded-xl border transition-colors ${
                active ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-blue-300'
              }`}
            >
              {label}
              <span className={`text-[11px] px-1.5 rounded-full ${active ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>{n}</span>
            </button>
          );
        })}
      </div>

      {/* Summary of what's shown */}
      <div className={`grid grid-cols-2 ${isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3`}>
        <Stat label={status === 'open' ? 'Open cases' : month ? `Cases · ${monthLabel(month, false)}` : 'Cases'} value={String(sum.total)} />
        <Stat label="Completed" value={String(sum.completed)} />
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Completion</p>
          <p className={`text-2xl font-extrabold ${pctTone(sum.pct).text}`}>{sum.total ? `${sum.pct}%` : '—'}</p>
          <div className="h-1.5 bg-gray-100 rounded-full mt-1.5 overflow-hidden"><div className={`h-full ${pctTone(sum.pct).bar}`} style={{ width: `${sum.pct}%` }} /></div>
        </div>
        {isAdmin && <Stat
          label="Total amount"
          value={rupees(sum.govt + sum.mmd)}
          lines={[`Govt fee ${rupees(sum.govt)}`, `MMD fee ${rupees(sum.mmd)}`]}
        />}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {error ? (
          <p className="p-6 text-sm text-red-600">{error}</p>
        ) : loading && !rows.length ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 text-blue-600 animate-spin" /></div>
        ) : !visible.length ? (
          <div className="text-center py-14">
            <p className="text-sm font-semibold text-gray-700">No cases here yet</p>
            <p className="text-xs text-gray-400 mt-1">Leads marked Converted appear here automatically. Older work: use “Import sheet”.</p>
          </div>
        ) : (
          // Sheet-style: one column per field, oldest first with Sl. No 1…N,
          // text selectable, copy buttons on the fields people paste elsewhere.
          // Edit with the pencil at the end of the row.
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] select-text">
              <thead>
                <tr className="bg-gray-50 text-left text-[10px] font-bold uppercase tracking-wide text-gray-400 whitespace-nowrap">
                  <th className="px-3 py-3">Sl No</th>
                  {cols.map((c) => (
                    <th key={c} className={`px-3 py-3 ${c === 'name' ? 'min-w-[170px]' : c === 'status' ? 'min-w-[140px]' : ''} ${c === 'amount' ? 'text-right' : ''}`}>
                      {columnLabel(c, tab)}
                    </th>
                  ))}
                  {isAdmin && <th className="px-2.5 py-3" />}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r, i) => {
                  const st = statusInfo(r.status);
                  const td = 'px-3 py-3 align-middle whitespace-nowrap';
                  const cell = (c: CaseColumn) => {
                    switch (c) {
                      case 'date': return <td key={c} className={`${td} text-gray-600`}>{fmtDay(r.date)}</td>;
                      case 'source': return <td key={c} className={`${td} text-gray-600`}>{tc(r.source) || '—'}</td>;
                      case 'city': return <td key={c} className={`${td} text-gray-600`}>{tc(r.city) || '—'}</td>;
                      case 'handledBy': return <td key={c} className={`${td} font-semibold text-gray-700`}>{tc(r.handledBy) || <span className="text-amber-600 font-normal">Unassigned</span>}</td>;
                      case 'type': return (
                        <td key={c} className={`${td} text-gray-700`}>
                          {tc(r.appType) || '—'}
                          {!tab && <span className="block text-[11px] text-gray-400">{SERVICE_TAB[r.service] ?? r.service}{r.scheme ? ` · ${tc(r.scheme)}` : ''}</span>}
                          {tab && !cols.includes('scheme') && r.scheme && <span className="block text-[11px] text-gray-400">{tc(r.scheme)}</span>}
                        </td>
                      );
                      case 'scheme': return <td key={c} className={`${td} text-gray-700`}>{tc(r.scheme) || '—'}</td>;
                      case 'category': return <td key={c} className={`${td} text-gray-700`}>{tc(r.category) || '—'}</td>;
                      case 'name': return (
                        <td key={c} className={`${td} font-semibold text-gray-900`}>
                          {tc(r.name)}
                          {/* Ack / application no. under the name when the tab has no column for it */}
                          {!cols.includes('ack') && r.applicationNo && <span className="block text-[11px] font-normal text-gray-400">Ack/App: <CopyCell value={r.applicationNo} /></span>}
                        </td>
                      );
                      case 'mobile': return <td key={c} className={td}><CopyCell value={r.phone} /></td>;
                      case 'email': return <td key={c} className={td}><CopyCell value={r.email} /></td>;
                      case 'ack': return <td key={c} className={td}><CopyCell value={r.applicationNo} /></td>;
                      case 'status': return (
                        <td key={c} className={td}>
                          {isAutoCompleteCase(r) ? (
                            // PAN Card from a converted lead: completed automatically, not changeable.
                            <span className={`inline-block text-xs font-semibold rounded-lg px-2.5 py-1.5 ${statusInfo('completed').cls}`} title="PAN Card: completed when the lead converted">
                              {statusInfo('completed').short}
                            </span>
                          ) : (
                            <select
                              value={r.status}
                              onChange={(e) => changeStatus(r, e.target.value as CaseStatus)}
                              className={`text-xs font-semibold rounded-lg px-2 py-1.5 border-0 ${st.cls}`}
                            >
                              {CASE_STATUS.map((s) => <option key={s.key} value={s.key}>{s.short}</option>)}
                            </select>
                          )}
                        </td>
                      );
                      case 'loginId': return <td key={c} className={td}><CopyCell value={r.portalLoginId} /></td>;
                      case 'password': return <td key={c} className={td}><PasswordCell c={r} /></td>;
                      case 'appointment': return <td key={c} className={`${td} text-gray-600`}>{fmtYmd(r.appointmentDate) || '—'}</td>;
                      case 'amount': return (
                        <td key={c} className={`${td} text-right`}>
                          <span className="font-semibold text-gray-900">{rupees((r.amount || 0) + (r.extraAmount || 0))}</span>
                          <span className="block text-[11px] text-gray-400">
                            {r.extraAmount ? `Govt ${rupees(r.extraAmount)} · MMD ${rupees(r.amount || 0)}` : `MMD ${rupees(r.amount || 0)}`}
                          </span>
                        </td>
                      );
                      case 'mode': return <td key={c} className={`${td} text-gray-600`}>{tc(r.paymentMode) || '—'}</td>;
                    }
                  };
                  return (
                    <tr key={r.id} className="border-t border-gray-50 hover:bg-blue-50/30">
                      <td className={`${td} text-gray-400 tabular-nums text-center`}>{offset + i + 1}</td>
                      {cols.map(cell)}
                      {isAdmin && <td className={td}>
                        <button onClick={() => setEditing(r)} className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50" title="Edit case">
                          <Pencil className="w-4 h-4" />
                        </button>
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {sorted.length > 0 && (
          <Pager
            page={safePage}
            totalPages={totalPages}
            total={sorted.length}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={setPageSize}
          />
        )}
      </div>

      {showHandover && (
        <HandoverModal
          onClose={() => setShowHandover(false)}
          onCreated={(c) => {
            setShowHandover(false);
            setRows((rs) => [c, ...rs.filter((r) => r.id !== c.id)]);
            loadPending();
            setEditing(c); // straight into assigning it / filling the details
          }}
          onBulkDone={(created) => {
            setShowHandover(false);
            loadPending();
            setMonth(''); // old leads span many months — show them all
            load();
            window.alert(`${created} case${created === 1 ? '' : 's'} created from converted leads.`);
          }}
        />
      )}

      {showImport && (
        <ImportCasesModal
          defaultService={tab || 'Passport'}
          onClose={() => setShowImport(false)}
          onDone={() => { setShowImport(false); load(); }}
        />
      )}

      {editing && (
        <CaseEditor
          initial={editing}
          team={teamOptions}
          canDelete={isAdmin}
          onClose={() => setEditing(null)}
          onSaved={onSaved}
          onDeleted={(id) => { setRows((rs) => rs.filter((r) => r.id !== id)); setEditing(null); }}
        />
      )}
    </div>
  );
}

// Footer: "Showing 1–10 of 57", rows-per-page, and First / ‹ 1 2 3 … › / Last.
function Pager({ page, totalPages, total, pageSize, onPage, onPageSize }: {
  page: number; totalPages: number; total: number; pageSize: number;
  onPage: (p: number) => void; onPageSize: (n: number) => void;
}) {
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const nums: (number | 'gap')[] = [];
  if (totalPages <= 7) for (let i = 1; i <= totalPages; i++) nums.push(i);
  else {
    nums.push(1);
    if (page > 3) nums.push('gap');
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) nums.push(i);
    if (page < totalPages - 2) nums.push('gap');
    nums.push(totalPages);
  }
  const btn = 'min-w-[34px] h-[34px] px-2 rounded-lg text-sm font-semibold flex items-center justify-center transition-colors';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-gray-100 bg-gray-50/50">
      <div className="flex items-center gap-3 text-sm text-gray-500">
        <span>Showing <b className="text-gray-800">{from}–{to}</b> of <b className="text-gray-800">{total}</b></span>
        <label className="flex items-center gap-1.5">
          <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className="px-2 py-1.5 text-sm border border-gray-200 rounded-lg bg-white">
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
        </label>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button onClick={() => onPage(1)} disabled={page === 1} className={`${btn} text-gray-500 hover:bg-white disabled:opacity-30`} title="First page">«</button>
          <button onClick={() => onPage(page - 1)} disabled={page === 1} className={`${btn} text-gray-500 hover:bg-white disabled:opacity-30`} title="Previous">‹</button>
          {nums.map((n, i) => n === 'gap'
            ? <span key={`g${i}`} className="px-1 text-gray-400">…</span>
            : (
              <button key={n} onClick={() => onPage(n)} className={`${btn} ${n === page ? 'bg-blue-600 text-white shadow-sm shadow-blue-200' : 'text-gray-600 hover:bg-white border border-transparent hover:border-gray-200'}`}>
                {n}
              </button>
            ))}
          <button onClick={() => onPage(page + 1)} disabled={page === totalPages} className={`${btn} text-gray-500 hover:bg-white disabled:opacity-30`} title="Next">›</button>
          <button onClick={() => onPage(totalPages)} disabled={page === totalPages} className={`${btn} text-gray-500 hover:bg-white disabled:opacity-30`} title="Last page">»</button>
        </div>
      )}
    </div>
  );
}

// A value with a copy button (mobile, email, login ID, application no.).
function CopyCell({ value }: { value?: string }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="text-gray-300">—</span>;
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch { /* ignore */ }
  };
  return (
    <span className="inline-flex items-center gap-1 group">
      <span className="text-gray-800 tabular-nums">{value}</span>
      <button onClick={copy} className="p-0.5 rounded text-gray-300 hover:text-blue-600 opacity-60 group-hover:opacity-100" title="Copy">
        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </span>
  );
}

// Portal password: hidden until "show", then copyable.
function PasswordCell({ c }: { c: OpsCase }) {
  const [pw, setPw] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!c.hasPortalPassword) return <span className="text-gray-300">—</span>;
  if (pw !== null) return <CopyCell value={pw} />;
  return (
    <button
      onClick={async () => { setBusy(true); try { setPw(await api.getCasePassword(c.id)); } catch { setPw(''); } setBusy(false); }}
      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
      title="Show password"
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />} ••••••
    </button>
  );
}

function Stat({ label, value, lines }: { label: string; value: string; lines?: string[] }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">{label}</p>
      <p className="text-2xl font-extrabold text-gray-900 tabular-nums">{value}</p>
      {lines?.map((l) => <p key={l} className="text-[11px] text-gray-500 tabular-nums">{l}</p>)}
    </div>
  );
}
