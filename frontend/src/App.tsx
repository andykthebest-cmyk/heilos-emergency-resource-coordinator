import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  Activity, AlertCircle, Archive, ArrowLeftRight, ArrowUpRight,
  BarChart3, Boxes, BriefcaseBusiness, Check, CheckCircle2, ChevronDown,
  ChevronRight, ClipboardList, Clock3, Download, FileJson, FileSpreadsheet,
  Filter, HeartHandshake, LayoutDashboard, LifeBuoy, MapPin, Menu, Moon, Package,
  Plus, Printer, RefreshCw, Search, Settings2, ShieldCheck, Sun, Upload, Users,
  X, XCircle, Zap,
} from 'lucide-react';
import { DEFAULT_ALLOCATION_CRITERIA } from './types';
import type { AppState, AllocationPlan, AnalysisResult, Priority, RequestStatus, Resource, ResourceRequest, Volunteer, Task } from './types';
import { loadState, saveState, validateBackup, downloadBlob, toCsv } from './lib/db';
import { createDemoState } from './lib/demo';
import { getHealth, requestAllocationPlan, requestAnalysis } from './lib/api';
import { formatDate, formatNumber, relativeTime, titleCase } from './lib/format';
import { FormActions, Modal, onFormSubmit } from './components/Modal';

const navItems = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'WORKSPACE' },
  { id: 'resources', label: 'Resources', icon: Package, group: 'WORKSPACE' },
  { id: 'requests', label: 'Requests', icon: ClipboardList, group: 'WORKSPACE' },
  { id: 'allocation', label: 'Allocation planner', icon: ArrowLeftRight, group: 'OPERATIONS' },
  { id: 'volunteers', label: 'Volunteers', icon: Users, group: 'OPERATIONS' },
  { id: 'reports', label: 'Reports & data', icon: BarChart3, group: 'INSIGHTS' },
];
const categories = ['Water', 'Food', 'Medical', 'Shelter', 'Power', 'Hygiene', 'Transport', 'Other'];
const locations = ['Old Town', 'Riverside', 'Hill View', 'East Market', 'West End'];
const emptyState = (): AppState => ({ schemaVersion: 1, resources: [], requests: [], volunteers: [], tasks: [], allocations: [], settings: { theme: 'light', organisation: 'Community Relief Network', demoLoaded: false, allocationCriteria: { ...DEFAULT_ALLOCATION_CRITERIA, priorityWeights: { ...DEFAULT_ALLOCATION_CRITERIA.priorityWeights } } } });
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
function readCoordinates(form: FormData) {
  const latitude = String(form.get('latitude') || '').trim();
  const longitude = String(form.get('longitude') || '').trim();
  if (!latitude && !longitude) return undefined;
  if (!latitude || !longitude) throw new Error('Enter both latitude and longitude, or leave both blank.');
  const lat = Number(latitude), lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) throw new Error('Coordinates are invalid. Latitude must be -90 to 90 and longitude -180 to 180.');
  return { lat, lon };
}

function Field({ label, name, required = false, children }: { label: string; name: string; required?: boolean; children?: ReactNode }) {
  return <label className="form-field"><span>{label}{required && <i> *</i>}</span>{children || <input name={name} required={required} />}</label>;
}
function SelectField({ label, name, options, value }: { label: string; name: string; options: string[]; value?: string }) {
  return <label className="form-field"><span>{label}</span><select name={name} defaultValue={value || options[0]}>{options.map((option) => <option key={option} value={option}>{titleCase(option)}</option>)}</select></label>;
}
function StatCard({ label, value, note, icon: Icon, tone }: { label: string; value: string | number; note: string; icon: typeof Boxes; tone: string }) {
  return <article className="stat-card"><div className="stat-head"><span>{label}</span><span className={`stat-icon ${tone}`}><Icon size={17} /></span></div><strong>{value}</strong><small>{note}</small></article>;
}
function StatusPill({ value }: { value: string }) {
  const cls = ['available', 'fulfilled', 'good', 'assigned', 'in_progress'].includes(value) ? 'positive' : ['critical', 'unavailable', 'cancelled', 'poor'].includes(value) ? 'negative' : ['high', 'partial', 'partially_fulfilled', 'busy'].includes(value) ? 'warning' : 'neutral';
  return <span className={`status-pill ${cls}`}><span />{titleCase(value)}</span>;
}
function PriorityPill({ value }: { value: string }) {
  return <span className={`priority-pill priority-${value}`}>{value}</span>;
}
function EmptyState({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Archive size={22} /></div><h3>{title}</h3><p>{detail}</p>{action}</div>;
}

export default function App() {
  const [data, setData] = useState<AppState | null>(null);
  const [page, setPage] = useState('overview');
  const [storageStatus, setStorageStatus] = useState('Loading local workspace');
  const [serviceStatus, setServiceStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [globalSearch, setGlobalSearch] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [modal, setModal] = useState<'resource' | 'request' | 'volunteer' | 'task' | null>(null);
  const [historyRequest, setHistoryRequest] = useState<ResourceRequest | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resourceFilter, setResourceFilter] = useState('all');
  const [resourceCategoryFilter, setResourceCategoryFilter] = useState('all');
  const [requestFilter, setRequestFilter] = useState('all');
  const [volunteerFilter, setVolunteerFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [allocationPlan, setAllocationPlan] = useState<AllocationPlan | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    loadState().then(setData).catch((error: Error) => { setData(emptyState()); setNotice({ kind: 'error', message: error.message }); });
    getHealth().then(() => setServiceStatus('online')).catch(() => setServiceStatus('offline'));
  }, []);

  useEffect(() => {
    if (!data) return;
    let active = true;
    setStorageStatus('Saving locally…');
    saveState(data).then(() => { if (active) setStorageStatus('Saved on this device'); }).catch((error: Error) => { if (active) { setStorageStatus('Local save failed'); setNotice({ kind: 'error', message: error.message }); } });
    return () => { active = false; };
  }, [data]);

  const update = useCallback((mutator: (current: AppState) => AppState) => setData((current) => current ? mutator(current) : current), []);
  const notify = (kind: 'success' | 'error', message: string) => { setNotice({ kind, message }); window.setTimeout(() => setNotice((current) => current?.message === message ? null : current), 4200); };
  const refreshEngine = async () => { try { await getHealth(); setServiceStatus('online'); } catch { setServiceStatus('offline'); } };

  const counts = useMemo(() => {
    if (!data) return { total: 0, available: 0, open: 0, fulfilled: 0, volunteerAvailable: 0, fulfilment: 0 };
    const total = data.resources.reduce((sum, item) => sum + item.quantity, 0);
    const available = data.resources.reduce((sum, item) => sum + (item.status === 'available' || item.status === 'partial' ? item.availableQuantity : 0), 0);
    const open = data.requests.filter((item) => ['open', 'in_progress', 'partially_fulfilled'].includes(item.status)).length;
    const fulfilled = data.requests.filter((item) => item.status === 'fulfilled').length;
    const activeDemand = data.requests.filter((item) => item.status !== 'cancelled');
    const demand = activeDemand.reduce((sum, item) => sum + item.quantity, 0);
    const allocated = activeDemand.reduce((sum, item) => sum + Math.min(item.quantity, item.allocatedQuantity), 0);
    return { total, available, open, fulfilled, volunteerAvailable: data.volunteers.filter((v) => v.availability === 'available').length, fulfilment: demand ? Math.round(allocated / demand * 100) : 100 };
  }, [data]);

  const filteredResources = useMemo(() => (data?.resources || []).filter((item) => {
    const matchesSearch = `${item.name} ${item.category} ${item.location} ${item.custodian}`.toLowerCase().includes(globalSearch.toLowerCase());
    const matchesStatus = resourceFilter === 'all' || item.status === resourceFilter;
    const matchesCategory = resourceCategoryFilter === 'all' || item.category === resourceCategoryFilter;
    const matchesLocation = locationFilter === 'all' || item.location === locationFilter;
    return matchesSearch && matchesStatus && matchesCategory && matchesLocation;
  }), [data, globalSearch, resourceFilter, resourceCategoryFilter, locationFilter]);
  const filteredRequests = useMemo(() => (data?.requests || []).filter((item) => {
    const matchesSearch = `${item.title} ${item.category} ${item.location} ${item.description}`.toLowerCase().includes(globalSearch.toLowerCase());
    return matchesSearch && (requestFilter === 'all' || item.status === requestFilter) && (locationFilter === 'all' || item.location === locationFilter);
  }), [data, globalSearch, requestFilter, locationFilter]);

  const showResourceModal = (id?: string) => { setEditingId(id || null); setModal('resource'); };
  const showRequestModal = (id?: string) => { setEditingId(id || null); setModal('request'); };
  const showVolunteerModal = (id?: string) => { setEditingId(id || null); setModal('volunteer'); };
  const showTaskModal = () => { setModal('task'); };

  const saveResource = (form: FormData) => {
    if (!data) return;
    const quantity = Number(form.get('quantity'));
    const availableQuantity = Number(form.get('availableQuantity'));
    if (!Number.isSafeInteger(quantity) || quantity < 0 || !Number.isSafeInteger(availableQuantity) || availableQuantity < 0 || availableQuantity > quantity) throw new Error('Enter whole-number quantities and ensure available stock does not exceed total stock.');
    const item: Resource = {
      id: editingId || makeId('res'), name: String(form.get('name')).trim(), category: String(form.get('category')),
      quantity, availableQuantity, condition: String(form.get('condition')) as Resource['condition'],
      status: String(form.get('status')) as Resource['status'], location: String(form.get('location')).trim(),
      custodian: String(form.get('custodian')).trim(), notes: String(form.get('notes')).trim(), updatedAt: new Date().toISOString(), coordinates: readCoordinates(form),
    };
    update((current) => ({ ...current, resources: editingId ? current.resources.map((row) => row.id === editingId ? item : row) : [item, ...current.resources] }));
    setModal(null); notify('success', editingId ? 'Resource updated.' : 'Resource added to inventory.');
  };

  const saveRequest = (form: FormData) => {
    if (!data) return;
    const quantity = Number(form.get('quantity'));
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Request quantity must be a positive whole number.');
    const existing = data.requests.find((row) => row.id === editingId);
    const requestedStatus = String(form.get('status') || existing?.status || 'open') as RequestStatus;
    const allocatedQuantity = Math.min(quantity, existing?.allocatedQuantity || 0);
    if (requestedStatus === 'fulfilled' && allocatedQuantity < quantity) throw new Error('A request cannot be marked fulfilled until its recorded quantity is allocated.');
    const item: ResourceRequest = {
      id: editingId || makeId('req'), title: String(form.get('title')).trim(), category: String(form.get('category')),
      quantity, allocatedQuantity, priority: String(form.get('priority')) as Priority,
      location: String(form.get('location')).trim(), description: String(form.get('description')).trim(), status: requestedStatus,
      createdAt: existing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), contactName: String(form.get('contactName')).trim(),
      coordinates: readCoordinates(form),
      history: [...(existing?.history || []), { id: makeId('hist'), event: existing && existing.status !== requestedStatus ? `Status changed: ${titleCase(existing.status)} → ${titleCase(requestedStatus)}` : existing ? 'Request updated' : 'Request created', at: new Date().toISOString(), note: existing ? 'Request details were edited in the local workspace.' : 'Request was registered in the local workspace.' }],
    };
    update((current) => ({ ...current, requests: editingId ? current.requests.map((row) => row.id === editingId ? item : row) : [item, ...current.requests] }));
    setModal(null); notify('success', editingId ? 'Request updated.' : 'Request registered.');
  };

  const saveVolunteer = (form: FormData) => {
    if (!data) return;
    const item: Volunteer = {
      id: editingId || makeId('vol'), name: String(form.get('name')).trim(), availability: String(form.get('availability')) as Volunteer['availability'],
      skills: String(form.get('skills')).split(',').map((s) => s.trim()).filter(Boolean), location: String(form.get('location')).trim(),
      maxTasks: Math.max(1, Math.min(20, Number(form.get('maxTasks')) || 3)), assignedTaskCount: data.volunteers.find((v) => v.id === editingId)?.assignedTaskCount || 0,
    };
    update((current) => ({ ...current, volunteers: editingId ? current.volunteers.map((row) => row.id === editingId ? item : row) : [item, ...current.volunteers] }));
    setModal(null); notify('success', editingId ? 'Volunteer profile updated.' : 'Volunteer registered.');
  };

  const saveCriteria = (form: FormData) => {
    const priorityWeights = { critical: Number(form.get('critical')), high: Number(form.get('high')), medium: Number(form.get('medium')), low: Number(form.get('low')) };
    const waitingTimeBonus = Number(form.get('waitingTimeBonus')), unmetNeedBonus = Number(form.get('unmetNeedBonus'));
    if (Object.values(priorityWeights).some((value) => !Number.isFinite(value) || value < 0 || value > 500) || !Number.isFinite(waitingTimeBonus) || waitingTimeBonus < 0 || waitingTimeBonus > 100 || !Number.isFinite(unmetNeedBonus) || unmetNeedBonus < 0 || unmetNeedBonus > 100) throw new Error('Weights must be valid numbers within the displayed limits.');
    update((current) => ({ ...current, settings: { ...current.settings, allocationCriteria: { priorityWeights, waitingTimeBonus, unmetNeedBonus, preferSameArea: form.get('preferSameArea') === 'on', preferNearest: form.get('preferNearest') === 'on' } } }));
    notify('success', 'Allocation ranking preferences saved on this device.');
  };

  const saveTask = (form: FormData) => {
    const item: Task = { id: makeId('task'), title: String(form.get('title')).trim(), description: String(form.get('description')).trim(), priority: String(form.get('priority')) as Priority, requiredSkills: String(form.get('requiredSkills')).split(',').map((skill) => skill.trim()).filter(Boolean), location: String(form.get('location')).trim(), status: 'pending', createdAt: new Date().toISOString() };
    update((current) => ({ ...current, tasks: [item, ...current.tasks] }));
    setModal(null); notify('success', 'Task added to the volunteer board.');
  };

  const deleteRecord = (kind: 'resource' | 'request' | 'volunteer', id: string) => {
    if (!data || !window.confirm(`Remove this ${kind} record? This action cannot be undone.`)) return;
    update((current) => kind === 'resource' ? ({ ...current, resources: current.resources.filter((r) => r.id !== id) })
      : kind === 'request' ? ({ ...current, requests: current.requests.filter((r) => r.id !== id), allocations: current.allocations.filter((a) => a.requestId !== id) })
      : ({ ...current, volunteers: current.volunteers.filter((v) => v.id !== id), tasks: current.tasks.map((t) => t.volunteerId === id ? { ...t, volunteerId: undefined, status: 'pending' } : t) }));
    notify('success', `${titleCase(kind)} record removed.`);
  };

  const runAllocation = async () => {
    if (!data) return;
    setBusy(true); setAllocationPlan(null);
    try { setAllocationPlan(await requestAllocationPlan(data.resources, data.requests, data.settings.allocationCriteria)); setServiceStatus('online'); }
    catch (error) { setServiceStatus('offline'); notify('error', error instanceof Error ? error.message : 'Could not run allocation planning.'); }
    finally { setBusy(false); }
  };

  const confirmAllocations = () => {
    if (!data || !allocationPlan) return;
    const resourceBalance = new Map(data.resources.map((r) => [r.id, r.availableQuantity]));
    const requestBalance = new Map(data.requests.map((r) => [r.id, Math.max(0, r.quantity - r.allocatedQuantity)]));
    const accepted = allocationPlan.allocations.filter((allocation) => {
      const rq = requestBalance.get(allocation.requestId) || 0;
      const stock = resourceBalance.get(allocation.resourceId) || 0;
      if (rq < allocation.quantity || stock < allocation.quantity) return false;
      requestBalance.set(allocation.requestId, rq - allocation.quantity);
      resourceBalance.set(allocation.resourceId, stock - allocation.quantity);
      return true;
    });
    if (!accepted.length) { notify('error', 'The proposal is stale. Re-run the planner before confirming.'); return; }
    const now = new Date().toISOString();
    const confirmedAllocations = accepted.map((allocation) => ({ ...allocation, id: makeId('alloc'), confirmedAt: now }));
    const historyByRequest = new Map<string, { id: string; event: string; at: string; note: string }[]>();
    for (const request of data.requests) {
      const added = accepted.filter((allocation) => allocation.requestId === request.id).reduce((sum, allocation) => sum + allocation.quantity, 0);
      if (added > 0) historyByRequest.set(request.id, [{ id: makeId('hist'), event: Math.min(request.quantity, request.allocatedQuantity + added) >= request.quantity ? 'Request fulfilled' : 'Partially fulfilled', at: now, note: `${added} units allocated through a reviewed HEILOS proposal.` }]);
    }
    update((current) => ({
      ...current,
      resources: current.resources.map((r) => {
        const used = accepted.filter((a) => a.resourceId === r.id).reduce((sum, a) => sum + a.quantity, 0);
        const availableQuantity = Math.max(0, r.availableQuantity - used);
        return used ? { ...r, availableQuantity, status: availableQuantity === 0 ? 'unavailable' : (availableQuantity < r.quantity ? 'partial' : 'available'), updatedAt: now } : r;
      }),
      requests: current.requests.map((r) => {
        const added = accepted.filter((a) => a.requestId === r.id).reduce((sum, a) => sum + a.quantity, 0);
        const allocatedQuantity = Math.min(r.quantity, r.allocatedQuantity + added);
        return added ? { ...r, allocatedQuantity, status: allocatedQuantity >= r.quantity ? 'fulfilled' : 'partially_fulfilled', updatedAt: now, history: [...(r.history || []), ...(historyByRequest.get(r.id) || [])] } : r;
      }),
      allocations: [...confirmedAllocations, ...current.allocations],
    }));
    setAllocationPlan(null); notify('success', `${accepted.length} allocation line${accepted.length === 1 ? '' : 's'} confirmed and saved locally.`);
  };

  const runAnalysis = async () => {
    if (!data) return;
    setBusy(true);
    try { setAnalysis(await requestAnalysis(data.resources, data.requests, data.volunteers, data.tasks)); setServiceStatus('online'); }
    catch (error) { setServiceStatus('offline'); notify('error', error instanceof Error ? error.message : 'Analysis failed.'); }
    finally { setBusy(false); }
  };

  const applyTaskAssignments = () => {
    if (!data || !analysis) return;
    const nowAssigned = new Map(analysis.workload.assignments.map((a) => [a.taskId, a.volunteerId]));
    if (!nowAssigned.size) { notify('error', 'No eligible volunteer matches were found.'); return; }
    update((current) => ({
      ...current,
      tasks: current.tasks.map((task) => nowAssigned.has(task.id) ? { ...task, volunteerId: nowAssigned.get(task.id), status: 'assigned' } : task),
      volunteers: current.volunteers.map((v) => ({ ...v, assignedTaskCount: v.assignedTaskCount + [...nowAssigned.values()].filter((id) => id === v.id).length })),
    }));
    notify('success', `${nowAssigned.size} task assignments saved.`); setAnalysis(null);
  };

  const loadDemo = () => {
    if (!window.confirm('Load the fictional HEILOS demonstration dataset? Your current local workspace will be replaced.')) return;
    setData(createDemoState()); setAllocationPlan(null); setAnalysis(null); notify('success', 'Demonstration workspace loaded.');
  };
  const resetWorkspace = () => {
    if (!window.confirm('Reset all resources, requests, volunteers, tasks and allocation history on this device?')) return;
    setData(emptyState()); setAllocationPlan(null); setAnalysis(null); notify('success', 'Local workspace reset.');
  };
  const exportBackup = () => { if (data) downloadBlob(`heilos-backup-${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); };
  const importBackup = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Backup file exceeds the 5 MB import limit.');
      const parsed = validateBackup(JSON.parse(await file.text()));
      if (!window.confirm('Restore this backup and replace the current workspace?')) return;
      setData(parsed); setAllocationPlan(null); setAnalysis(null); notify('success', 'Backup validated and restored locally.');
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Could not restore backup.'); }
  };
  const exportCsv = (type: 'resources' | 'requests' | 'volunteers' | 'tasks' | 'allocations') => {
    if (!data) return;
    const rows = data[type] as unknown as Record<string, string | number | boolean | null | undefined>[];
    const columns = type === 'resources' ? ['id', 'name', 'category', 'quantity', 'availableQuantity', 'condition', 'status', 'location', 'custodian']
      : type === 'requests' ? ['id', 'title', 'category', 'quantity', 'allocatedQuantity', 'priority', 'location', 'status', 'contactName', 'createdAt']
      : type === 'volunteers' ? ['id', 'name', 'availability', 'skills', 'location', 'maxTasks', 'assignedTaskCount']
      : type === 'tasks' ? ['id', 'title', 'description', 'priority', 'requiredSkills', 'location', 'status', 'volunteerId', 'createdAt']
      : ['id', 'requestId', 'resourceId', 'quantity', 'reason', 'confirmedAt'];
    downloadBlob(`heilos-${type}-${new Date().toISOString().slice(0, 10)}.csv`, new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' }));
  };

  if (!data) return <div className="boot-screen">HEILOS <span>Opening your local workspace…</span></div>;
  const activePage = navItems.find((item) => item.id === page)?.label || 'Overview';
  const areaSummary = Object.entries(data.resources.reduce<Record<string, { total: number; available: number; requests: number }>>((acc, resource) => {
    const group = acc[resource.location] ||= { total: 0, available: 0, requests: 0 };
    group.total += resource.quantity; group.available += resource.availableQuantity;
    return acc;
  }, {})).map(([location, totals]) => ({ location, ...totals, requests: data.requests.filter((r) => r.location === location && ['open', 'partially_fulfilled', 'in_progress'].includes(r.status)).length }));
  const recentActivity = [
    ...data.resources.map((r) => ({ id: `r-${r.id}`, title: `${r.name} inventory updated`, detail: `${r.location} · ${r.availableQuantity} available`, date: r.updatedAt, type: 'resource' })),
    ...data.requests.map((r) => ({ id: `q-${r.id}`, title: `${r.title}`, detail: `${titleCase(r.status)} · ${r.location}`, date: r.updatedAt, type: 'request' })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  return <div className={`app-shell theme-${data.settings.theme}`}>
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <div className="brand-lockup"><img src="/heilos-mark.svg" alt="" /><div><strong>HEILOS</strong><span>RESOURCE COORDINATOR</span></div><button className="mobile-close icon-button" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <div className="workspace-switch"><span className="workspace-avatar">CR</span><div><strong>{data.settings.organisation}</strong><small>Local workspace</small></div><ChevronDown size={15} /></div>
      {['WORKSPACE', 'OPERATIONS', 'INSIGHTS'].map((group) => <div className="nav-group" key={group}><p>{group}</p>{navItems.filter((item) => item.group === group).map((item) => <button key={item.id} className={`nav-link ${page === item.id ? 'active' : ''}`} onClick={() => { setPage(item.id); setMobileNav(false); }}><item.icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.id === 'requests' && counts.open > 0 && <em>{counts.open}</em>}</button>)}</div>)}
      <div className="sidebar-bottom"><div className="safety-note"><ShieldCheck size={18} /><div><strong>Planning support</strong><span>Not an emergency dispatch service.</span></div></div><button className="nav-link" onClick={() => setPage('reports')}><Settings2 size={17} /><span>Data & settings</span></button><div className="profile-row"><div className="profile-avatar">KA</div><div><strong>K. Anirudh</strong><small>Project administrator</small></div><span className="online-dot" /></div></div>
    </aside>
    {mobileNav && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMobileNav(false)} />}

    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-button" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={20} /></button><div className="breadcrumb">HEILOS <ChevronRight size={14} /> <strong>{activePage}</strong></div></div><div className="topbar-actions"><label className="global-search"><Search size={16} /><input placeholder="Search this workspace…" value={globalSearch} onChange={(e) => setGlobalSearch(e.target.value)} /><kbd>⌘ K</kbd></label><button className="icon-button theme-toggle" onClick={() => update((current) => ({ ...current, settings: { ...current.settings, theme: current.settings.theme === 'light' ? 'dark' : 'light' } }))} aria-label="Toggle theme">{data.settings.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</button><button type="button" className={`engine-indicator engine-${serviceStatus}`} onClick={refreshEngine} title="Check local Python engine connection"><span />{serviceStatus === 'online' ? 'Engine online' : serviceStatus === 'offline' ? 'Engine offline' : 'Connecting'}</button></div></header>

      <div className="page-content">
        {notice && <div className={`toast toast-${notice.kind}`} role="status"><span>{notice.kind === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}</span>{notice.message}<button onClick={() => setNotice(null)} aria-label="Dismiss notification"><XCircle size={16} /></button></div>}
        {page === 'overview' && <>
          <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-dot" /> LIVE LOCAL WORKSPACE</div><h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}.</h1><p>Here’s your community resource coordination overview for today.</p></div><div className="heading-actions"><span className="date-chip"><Clock3 size={15} />{new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())}</span><button className="button button-primary" onClick={() => showRequestModal()}><Plus size={16} /> New request</button></div></section>
          <section className="stat-grid"><StatCard label="Total inventory" value={formatNumber(counts.total)} note={`${data.resources.length} resource records`} icon={Boxes} tone="stat-sage" /><StatCard label="Available units" value={formatNumber(counts.available)} note={`${counts.total ? Math.round(counts.available / counts.total * 100) : 0}% of recorded stock`} icon={Package} tone="stat-blue" /><StatCard label="Open requests" value={counts.open} note={`${counts.fulfilled} fulfilled requests`} icon={ClipboardList} tone="stat-amber" /><StatCard label="Volunteer capacity" value={`${counts.volunteerAvailable}/${data.volunteers.length}`} note="Volunteers currently available" icon={HeartHandshake} tone="stat-violet" /></section>
          <section className="overview-grid"><article className="panel allocation-summary"><div className="panel-heading"><div><p className="eyebrow">RESOURCE READINESS</p><h2>Fulfilment snapshot</h2></div><span className="panel-icon"><Activity size={17} /></span></div><div className="fulfilment-meter"><div className="meter-ring" style={{ '--progress': `${counts.fulfilment}%` } as CSSProperties}><strong>{counts.fulfilment}%</strong><small>fulfilled</small></div><div className="meter-copy"><strong>{formatNumber(data.requests.reduce((s, r) => s + r.allocatedQuantity, 0))} / {formatNumber(data.requests.reduce((s, r) => s + r.quantity, 0))}</strong><span>Units allocated against recorded demand</span><div className="legend-row"><i className="legend-swatch sage" /> Allocated <i className="legend-swatch muted" /> Remaining demand</div></div></div><div className="summary-foot"><span><span className="pulse-dot" /> Based on saved workspace data</span><button className="text-button" onClick={() => setPage('allocation')}>Open planner <ArrowUpRight size={14} /></button></div></article>
            <article className="panel category-panel"><div className="panel-heading"><div><p className="eyebrow">INVENTORY MIX</p><h2>Resources by category</h2></div><button className="text-button" onClick={() => setPage('resources')}>View all <ArrowUpRight size={14} /></button></div>{(() => { const values = Object.entries(data.resources.reduce<Record<string, number>>((acc, r) => { acc[r.category] = (acc[r.category] || 0) + r.availableQuantity; return acc; }, {})).sort((a, b) => b[1] - a[1]); const max = Math.max(1, ...values.map((v) => v[1])); return values.length ? <div className="bar-chart">{values.slice(0, 5).map(([category, value]) => <button className="bar-row bar-row-button" key={category} onClick={() => { setResourceCategoryFilter(category); setPage('resources'); }}><span>{category}</span><div className="bar-track"><i style={{ width: `${value / max * 100}%` }} /></div><strong>{formatNumber(value)}</strong></button>)}</div> : <p className="muted-copy">Add inventory to see category distribution.</p>; })()}</article>
          </section>
          <section className="overview-grid lower-grid"><article className="panel area-panel"><div className="panel-heading"><div><p className="eyebrow">GEOGRAPHIC DISTRIBUTION</p><h2>Area overview</h2></div><MapPin size={18} className="subtle-icon" /></div>{areaSummary.length ? <div className="area-list">{areaSummary.map((area) => <div className="area-row" key={area.location}><div className="area-pin"><MapPin size={15} /></div><div className="area-main"><strong>{area.location}</strong><span>{area.requests} active requests</span></div><div className="area-numbers"><strong>{formatNumber(area.available)}</strong><span>/ {formatNumber(area.total)} units</span></div></div>)}</div> : <EmptyState title="No areas recorded" detail="Add resource and request locations to build an area overview." />}</article>
            <article className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">LATEST CHANGES</p><h2>Recent activity</h2></div><span className="live-label">LOCAL</span></div>{recentActivity.length ? <div className="activity-list">{recentActivity.map((item) => <div className="activity-row" key={item.id}><span className={`activity-icon ${item.type}`} >{item.type === 'resource' ? <Package size={15} /> : <ClipboardList size={15} />}</span><div><strong>{item.title}</strong><span>{item.detail}</span></div><small>{relativeTime(item.date)}</small></div>)}</div> : <EmptyState title="Nothing to show yet" detail="New resource and request updates will appear here." />}</article>
          </section>
          <section className="disclaimer-strip"><ShieldCheck size={17} /><span><strong>Coordination tool, not emergency dispatch.</strong> Always follow official emergency guidance and verify requests before committing resources.</span></section>
        </>}

        {page === 'resources' && <>
          <section className="page-heading"><div><div className="eyebrow">INVENTORY CONTROL</div><h1>Resource inventory</h1><p>Track supplies, available quantities, condition and where they are held.</p></div><button className="button button-primary" onClick={() => showResourceModal()}><Plus size={16} /> Add resource</button></section>
          <section className="toolbar"><div className="toolbar-left"><label className="filter-select"><Filter size={15} /><select value={resourceFilter} onChange={(e) => setResourceFilter(e.target.value)}><option value="all">All statuses</option><option value="available">Available</option><option value="partial">Partially available</option><option value="unavailable">Unavailable</option></select></label><label className="filter-select"><Boxes size={14} /><select value={resourceCategoryFilter} onChange={(e) => setResourceCategoryFilter(e.target.value)}><option value="all">All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}</select></label><label className="filter-select"><MapPin size={15} /><select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}><option value="all">All areas</option>{locations.map((loc) => <option key={loc}>{loc}</option>)}</select></label></div><span className="result-count">{filteredResources.length} resources</span></section>
          <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>RESOURCE</th><th>CATEGORY</th><th>QUANTITY</th><th>CONDITION</th><th>LOCATION</th><th>STATUS</th><th>UPDATED</th><th /></tr></thead><tbody>{filteredResources.map((r) => <tr key={r.id}><td><div className="primary-cell"><span className="table-avatar"><Package size={16} /></span><div><strong>{r.name}</strong><small>{r.custodian || 'No custodian'}</small></div></div></td><td><span className="category-tag">{r.category}</span></td><td><strong>{formatNumber(r.availableQuantity)}</strong><span className="quantity-total"> / {formatNumber(r.quantity)}</span></td><td><StatusPill value={r.condition} /></td><td><span className="location-cell"><MapPin size={13} />{r.location}</span></td><td><StatusPill value={r.status} /></td><td><span className="muted-cell">{relativeTime(r.updatedAt)}</span></td><td><div className="row-actions"><button className="table-action" onClick={() => showResourceModal(r.id)} aria-label={`Edit ${r.name}`}>Edit</button><button className="table-action danger" onClick={() => deleteRecord('resource', r.id)} aria-label={`Delete ${r.name}`}>Delete</button></div></td></tr>)}</tbody></table></div>{filteredResources.length === 0 && <EmptyState title="No matching resources" detail="Change the search or filters, or add a new resource." action={<button className="button button-primary" onClick={() => showResourceModal()}>Add resource</button>} />}</section>
          <div className="table-footer"><span>Quantities reflect current recorded availability. Verify physical stock before dispatch.</span><button className="text-button" onClick={() => exportCsv('resources')}><Download size={14} /> Export CSV</button></div>
        </>}

        {page === 'requests' && <>
          <section className="page-heading"><div><div className="eyebrow">COMMUNITY NEEDS</div><h1>Resource requests</h1><p>Register needs, review urgency and track progress through fulfilment.</p></div><button className="button button-primary" onClick={() => showRequestModal()}><Plus size={16} /> Create request</button></section>
          <section className="request-metrics"><div><span>Open</span><strong>{data.requests.filter((r) => r.status === 'open').length}</strong></div><div><span>In progress</span><strong>{data.requests.filter((r) => ['in_progress', 'partially_fulfilled'].includes(r.status)).length}</strong></div><div><span>Fulfilled</span><strong>{counts.fulfilled}</strong></div><div><span>Critical priority</span><strong>{data.requests.filter((r) => r.priority === 'critical' && r.status !== 'fulfilled').length}</strong></div></section>
          <section className="toolbar"><div className="toolbar-left"><label className="filter-select"><Filter size={15} /><select value={requestFilter} onChange={(e) => setRequestFilter(e.target.value)}><option value="all">All statuses</option>{['open', 'in_progress', 'partially_fulfilled', 'fulfilled', 'cancelled'].map((value) => <option value={value} key={value}>{titleCase(value)}</option>)}</select></label><label className="filter-select"><MapPin size={15} /><select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}><option value="all">All areas</option>{locations.map((loc) => <option key={loc}>{loc}</option>)}</select></label></div><span className="result-count">{filteredRequests.length} requests</span></section>
          <section className="request-list">{filteredRequests.map((r) => <article className="request-card" key={r.id}><div className="request-card-main"><div className="request-card-title"><span className={`request-symbol ${r.priority}`}><LifeBuoy size={17} /></span><div><h3>{r.title}</h3><span>{r.id} · Submitted {relativeTime(r.createdAt)}</span></div></div><div className="request-tags"><PriorityPill value={r.priority} /><StatusPill value={r.status} /><span className="category-tag">{r.category}</span></div><p>{r.description}</p><div className="request-card-meta"><span><MapPin size={13} />{r.location}</span><span><Users size={13} />{r.contactName || 'No contact'}</span><span><Boxes size={13} />{formatNumber(r.allocatedQuantity)} of {formatNumber(r.quantity)} units allocated</span></div><div className="request-progress"><i style={{ width: `${r.quantity ? Math.min(100, r.allocatedQuantity / r.quantity * 100) : 0}%` }} /></div></div><div className="request-card-actions"><strong>{Math.max(0, r.quantity - r.allocatedQuantity)}<small>units needed</small></strong><button className="button button-secondary button-small" onClick={() => showRequestModal(r.id)}>Edit request</button><button className="table-action" onClick={() => setHistoryRequest(r)}>History</button><button className="table-action danger" onClick={() => deleteRecord('request', r.id)}>Remove</button></div></article>)}{filteredRequests.length === 0 && <EmptyState title="No matching requests" detail="Create a request or change the current filters." action={<button className="button button-primary" onClick={() => showRequestModal()}>Create request</button>} />}</section>
        </>}

        {page === 'allocation' && <>
          <section className="page-heading"><div><div className="eyebrow">DECISION SUPPORT ENGINE</div><h1>Allocation planner</h1><p>Generate a transparent proposal using inventory, urgency and area matching.</p></div><button className="button button-primary" onClick={runAllocation} disabled={busy || serviceStatus === 'offline'}><Zap size={16} />{busy ? 'Analysing…' : 'Generate proposal'}</button></section>
          <div className="allocation-notice"><ShieldCheck size={18} /><div><strong>Human review is required.</strong><span>HEILOS proposes quantities; it does not dispatch resources or contact emergency services. Confirm every line after checking the real-world situation.</span></div></div>
          <section className="allocation-kpis"><div><span>Eligible requests</span><strong>{data.requests.filter((r) => ['open', 'in_progress', 'partially_fulfilled'].includes(r.status)).length}</strong></div><div><span>Available inventory</span><strong>{formatNumber(counts.available)}</strong></div><div><span>Confirmed allocation lines</span><strong>{data.allocations.length}</strong></div><div><span>Current fulfilment</span><strong>{counts.fulfilment}%</strong></div></section>
          {allocationPlan ? <section className="panel plan-panel"><div className="panel-heading"><div><p className="eyebrow">PROPOSAL READY</p><h2>Review suggested allocations</h2></div><span className="live-label">NOT YET COMMITTED</span></div><div className="plan-summary"><div><span>Units proposed</span><strong>{formatNumber(allocationPlan.summary.proposedUnits)}</strong></div><div><span>Allocation lines</span><strong>{allocationPlan.summary.proposedAllocations}</strong></div><div><span>Projected fulfilment</span><strong>{allocationPlan.summary.projectedFulfilmentRate}%</strong></div><div><span>Unmet quantity</span><strong>{formatNumber(allocationPlan.summary.remainingUnits)}</strong></div></div>{allocationPlan.allocations.length ? <div className="table-scroll"><table><thead><tr><th>REQUEST</th><th>RESOURCE</th><th>AREA</th><th>QTY</th><th>WHY SELECTED</th></tr></thead><tbody>{allocationPlan.allocations.map((a) => <tr key={a.id}><td><strong>{data.requests.find((r) => r.id === a.requestId)?.title || a.requestId}</strong><small>{a.requestId} · Priority score {allocationPlan.requests.find((r) => r.requestId === a.requestId)?.priorityScore ?? '—'}</small></td><td>{data.resources.find((r) => r.id === a.resourceId)?.name || a.resourceId}</td><td>{data.resources.find((r) => r.id === a.resourceId)?.location || '—'}</td><td><strong>{formatNumber(a.quantity)}</strong></td><td className="reason-cell">{a.reason}</td></tr>)}</tbody></table></div> : <EmptyState title="No eligible stock matches current requests" detail="Check resource categories, availability and request statuses." />}<div className="plan-footer"><span>{allocationPlan.disclaimer}</span><div><button className="button button-quiet" onClick={() => setAllocationPlan(null)}>Discard proposal</button>{allocationPlan.allocations.length > 0 && <button className="button button-primary" onClick={confirmAllocations}><Check size={16} /> Confirm allocations</button>}</div></div></section> : <section className="panel planner-intro"><div className="planner-graphic"><div className="planner-node node-request"><ClipboardList size={21} /><span>Requests</span></div><div className="planner-lines"><i /><i /><i /></div><div className="planner-core"><img src="/heilos-mark.svg" alt="" /><span>HEILOS<br />ENGINE</span></div><div className="planner-lines"><i /><i /><i /></div><div className="planner-node node-stock"><Boxes size={21} /><span>Inventory</span></div></div><h2>Make every unit count.</h2><p>The deterministic allocation engine ranks open requests by urgency and waiting time, then matches exact resource categories. Same-area stock is preferred, available quantities are never overdrawn, and partial fulfilment is supported.</p><div className="algorithm-steps"><div><b>01</b><strong>Prioritise</strong><span>Priority level + capped waiting-time and unmet-need bonuses.</span></div><div><b>02</b><strong>Match</strong><span>Exact category, usable condition and same-area preference.</span></div><div><b>03</b><strong>Explain</strong><span>Every proposal includes a reviewable selection reason.</span></div></div>{serviceStatus === 'offline' && <p className="engine-warning"><AlertCircle size={15} /> Start the local Python service to run allocation analysis.</p>}</section>}
          <section className="panel duplicate-panel"><div className="panel-heading"><div><p className="eyebrow">QUALITY & WORKLOAD CHECKS</p><h2>Coordination checks</h2></div><button className="button button-secondary button-small" onClick={runAnalysis} disabled={busy || serviceStatus === 'offline'}><RefreshCw size={14} /> Run checks</button></div>{analysis ? <div className="analysis-results"><div className="analysis-item"><strong>{analysis.duplicates.length}</strong><span>Potential duplicate pairs</span></div><div className="analysis-item"><strong>{analysis.workload.assignments.length}</strong><span>Skill-matched task assignments</span></div><div className="analysis-item"><strong>{analysis.workload.unassignedTaskIds.length}</strong><span>Tasks without an eligible match</span></div><div className="analysis-item"><strong>{analysis.efficiency.fulfilmentRate}%</strong><span>Current demand fulfilment</span></div><div className="availability-analysis"><strong>Usable inventory by category</strong>{Object.entries(analysis.availability).map(([category, amount]) => <span key={category}>{category}: {formatNumber(amount.available)} / {formatNumber(amount.total)} units usable</span>)}</div>{analysis.duplicates.length > 0 && <div className="duplicate-list">{analysis.duplicates.map((d) => <p key={d.requestIds.join('-')}><AlertCircle size={15} /> {d.requestIds.join(' ↔ ')} <small>{Math.round(d.similarity * 100)}% similarity — review manually</small></p>)}</div>}{analysis.workload.assignments.length > 0 && <div className="assignment-list">{analysis.workload.assignments.map((a) => <p key={a.taskId}><CheckCircle2 size={15} /> {data.tasks.find((t) => t.id === a.taskId)?.title || a.taskId} <span>→ {a.volunteerName}</span></p>)}<button className="button button-secondary button-small" onClick={applyTaskAssignments}>Apply task assignments</button></div>}</div> : <p className="muted-copy">Run local checks to find possibly duplicated requests and balance pending tasks against volunteer skills and availability.</p>}</section>
        </>}

        {page === 'volunteers' && <>
          <section className="page-heading"><div><div className="eyebrow">PEOPLE & CAPACITY</div><h1>Volunteer coordination</h1><p>Keep a local roster of volunteer skills, availability and assigned work.</p></div><button className="button button-primary" onClick={() => showVolunteerModal()}><Plus size={16} /> Add volunteer</button></section>
          <section className="volunteer-summary"><div><Users size={18} /><div><strong>{data.volunteers.length}</strong><span>Registered volunteers</span></div></div><div><CheckCircle2 size={18} /><div><strong>{counts.volunteerAvailable}</strong><span>Available now</span></div></div><div><BriefcaseBusiness size={18} /><div><strong>{data.tasks.filter((t) => t.status !== 'completed').length}</strong><span>Open tasks</span></div></div><div><ClipboardList size={18} /><div><strong>{data.tasks.filter((t) => t.status === 'completed').length}</strong><span>Completed tasks</span></div></div></section>
          <section className="toolbar volunteer-toolbar"><div className="toolbar-left"><label className="filter-select"><Filter size={15} /><select value={volunteerFilter} onChange={(e) => setVolunteerFilter(e.target.value)}><option value="all">All availability</option><option value="available">Available</option><option value="busy">Busy</option><option value="unavailable">Unavailable</option></select></label></div><span className="result-count">{data.volunteers.filter((v) => (volunteerFilter === 'all' || v.availability === volunteerFilter) && `${v.name} ${v.location} ${v.skills.join(' ')}`.toLowerCase().includes(globalSearch.toLowerCase())).length} volunteers</span></section>
          <section className="volunteer-grid">{data.volunteers.filter((v) => (volunteerFilter === 'all' || v.availability === volunteerFilter) && `${v.name} ${v.location} ${v.skills.join(' ')}`.toLowerCase().includes(globalSearch.toLowerCase())).map((v) => <article className="volunteer-card" key={v.id}><div className="volunteer-card-top"><div className="volunteer-avatar">{v.name.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase()}</div><button className="table-action" onClick={() => showVolunteerModal(v.id)}>Edit</button></div><h3>{v.name}</h3><div className="volunteer-location"><MapPin size={13} />{v.location}</div><div className="volunteer-skills">{v.skills.map((skill) => <span key={skill}>{skill}</span>)}</div><div className="volunteer-card-foot"><StatusPill value={v.availability} /><span>{v.assignedTaskCount} / {v.maxTasks} tasks</span></div><div className="workload-track"><i style={{ width: `${Math.min(100, v.assignedTaskCount / v.maxTasks * 100)}%` }} /></div><button className="remove-volunteer" onClick={() => deleteRecord('volunteer', v.id)}>Remove volunteer</button></article>)}{data.volunteers.length === 0 && <EmptyState title="No volunteers registered" detail="Add fictional or real volunteer records for local task planning." action={<button className="button button-primary" onClick={() => showVolunteerModal()}>Add volunteer</button>} />}</section>
          <section className="panel tasks-panel"><div className="panel-heading"><div><p className="eyebrow">FIELD SUPPORT</p><h2>Volunteer task board</h2></div><div className="panel-heading-actions"><span className="live-label">{data.tasks.length} TASKS</span><button className="button button-secondary button-small" onClick={showTaskModal}><Plus size={13} /> Add task</button></div></div>{data.tasks.length ? <div className="table-scroll"><table><thead><tr><th>TASK</th><th>PRIORITY</th><th>REQUIRED SKILLS</th><th>ASSIGNED TO</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{data.tasks.map((task) => <tr key={task.id}><td><strong>{task.title}</strong><small>{task.location}</small></td><td><PriorityPill value={task.priority} /></td><td>{task.requiredSkills.join(', ') || 'General'}</td><td>{data.volunteers.find((v) => v.id === task.volunteerId)?.name || 'Unassigned'}</td><td><StatusPill value={task.status} /></td><td>{task.status !== 'completed' ? <button className="table-action" onClick={() => update((current) => { const completing = task.status === 'in_progress' || task.status === 'pending'; return { ...current, tasks: current.tasks.map((t) => t.id === task.id ? { ...t, status: t.status === 'assigned' ? 'in_progress' : 'completed' } : t), volunteers: completing && task.volunteerId ? current.volunteers.map((v) => v.id === task.volunteerId ? { ...v, assignedTaskCount: Math.max(0, v.assignedTaskCount - 1) } : v) : current.volunteers }; })}>{task.status === 'assigned' ? 'Start task' : task.status === 'pending' ? 'Close task' : 'Complete'}</button> : <span className="muted-cell">Done</span>}</td></tr>)}</tbody></table></div> : <EmptyState title="No tasks created" detail="Task suggestions are available through coordination checks. Add tasks in the demo dataset to explore balancing." />}</section>
        </>}

        {page === 'reports' && <>
          <section className="page-heading"><div><div className="eyebrow">DATA & AUDIT TRAIL</div><h1>Reports & workspace data</h1><p>Export, print, back up or restore the information stored on this device.</p></div><button className="button button-primary" onClick={() => window.print()}><Printer size={16} /> Print summary</button></section>
          <section className="report-grid"><article className="panel report-card"><div className="report-icon sage"><FileJson size={20} /></div><h2>Full JSON backup</h2><p>Export the complete local workspace, including records, task assignments and allocation history.</p><button className="button button-secondary" onClick={exportBackup}><Download size={15} /> Download backup</button></article><article className="panel report-card"><div className="report-icon blue"><Upload size={20} /></div><h2>Restore workspace</h2><p>Validate a HEILOS JSON backup before replacing your current local data. Maximum file size: 5 MB.</p><label className="button button-secondary file-button"><Upload size={15} /> Choose backup<input type="file" accept="application/json,.json" onChange={(e) => { void importBackup(e.target.files?.[0]); e.currentTarget.value = ''; }} /></label></article><article className="panel report-card"><div className="report-icon amber"><FileSpreadsheet size={20} /></div><h2>CSV data extracts</h2><p>Download structured records for spreadsheets and offline review.</p><div className="csv-actions"><button onClick={() => exportCsv('resources')}>Resources CSV <Download size={13} /></button><button onClick={() => exportCsv('requests')}>Requests CSV <Download size={13} /></button><button onClick={() => exportCsv('volunteers')}>Volunteers CSV <Download size={13} /></button><button onClick={() => exportCsv('tasks')}>Volunteer activity CSV <Download size={13} /></button><button onClick={() => exportCsv('allocations')}>Allocations CSV <Download size={13} /></button></div></article><article className="panel report-card"><div className="report-icon violet"><BarChart3 size={20} /></div><h2>Activity summary</h2><p>A printable snapshot of current resource, request and volunteer capacity figures.</p><div className="report-stats"><span>Inventory units <strong>{formatNumber(counts.total)}</strong></span><span>Open requests <strong>{counts.open}</strong></span><span>Fulfilment <strong>{counts.fulfilment}%</strong></span><span>Volunteers available <strong>{counts.volunteerAvailable}</strong></span></div><button className="button button-secondary" onClick={() => window.print()}><Printer size={15} /> Print this summary</button></article></section>
          <section className="panel criteria-settings"><div className="panel-heading"><div><p className="eyebrow">ALLOCATION POLICY</p><h2>Ranking preferences</h2></div><span className="live-label">OPERATOR CONFIGURED</span></div><p className="muted-copy criteria-description">Adjust the deterministic ranking weights used by the local Python engine. Priority base values have the strongest effect; waiting and unmet-need bonuses are capped. These values are policy choices, not validated measures of human need.</p><form className="criteria-form" onSubmit={(e) => onFormSubmit(e, saveCriteria)}><div className="criteria-grid"><Field label="Critical base weight" name="critical"><input name="critical" type="number" min="0" max="500" step="1" defaultValue={data.settings.allocationCriteria.priorityWeights.critical} required /></Field><Field label="High base weight" name="high"><input name="high" type="number" min="0" max="500" step="1" defaultValue={data.settings.allocationCriteria.priorityWeights.high} required /></Field><Field label="Medium base weight" name="medium"><input name="medium" type="number" min="0" max="500" step="1" defaultValue={data.settings.allocationCriteria.priorityWeights.medium} required /></Field><Field label="Low base weight" name="low"><input name="low" type="number" min="0" max="500" step="1" defaultValue={data.settings.allocationCriteria.priorityWeights.low} required /></Field><Field label="Waiting-time bonus cap" name="waitingTimeBonus"><input name="waitingTimeBonus" type="number" min="0" max="100" step="1" defaultValue={data.settings.allocationCriteria.waitingTimeBonus} required /></Field><Field label="Unmet-need bonus cap" name="unmetNeedBonus"><input name="unmetNeedBonus" type="number" min="0" max="100" step="1" defaultValue={data.settings.allocationCriteria.unmetNeedBonus} required /></Field></div><div className="criteria-toggles"><label><input type="checkbox" name="preferSameArea" defaultChecked={data.settings.allocationCriteria.preferSameArea} /> Prefer resources in the same named area</label><label><input type="checkbox" name="preferNearest" defaultChecked={data.settings.allocationCriteria.preferNearest} /> Prefer shorter straight-line distance when both coordinates exist</label></div><div className="form-actions"><button type="submit" className="button button-primary">Save ranking preferences</button></div></form></section>
          <section className="panel data-management"><div><div className="panel-heading"><div><p className="eyebrow">LOCAL STORAGE</p><h2>Workspace management</h2></div><span className="storage-state"><span />{storageStatus}</span></div><p>HEILOS stores data in this browser's IndexedDB. It is not synced to a server or shared with other devices. Export a backup before clearing browser data.</p><div className="data-actions"><button className="button button-secondary" onClick={loadDemo}><RefreshCw size={15} /> Reload demo dataset</button><button className="button button-danger" onClick={resetWorkspace}><Archive size={15} /> Reset workspace</button></div></div><div className="storage-details"><span>Database<strong>heilos-local</strong></span><span>Schema version<strong>1</strong></span><span>Demo data<strong>{data.settings.demoLoaded ? 'Loaded' : 'Not loaded'}</strong></span><span>Python engine<strong>{serviceStatus === 'online' ? 'Connected' : 'Not reachable'}</strong></span></div></section>
          <section className="panel privacy-panel"><ShieldCheck size={20} /><div><strong>Local-first by design</strong><p>No API keys, cloud databases, third-party sign-in or external map services are used. Manually entered locations remain local. The Python service listens on localhost by default.</p></div></section>
        </>}
      </div>
      <footer className="app-footer"><span>HEILOS <b>·</b> Emergency Resource Coordinator</span><span>{storageStatus} <i /> {serviceStatus === 'online' ? 'Local engine ready' : 'Local engine not connected'}</span></footer>
    </main>

    {modal === 'resource' && <Modal title={editingId ? 'Edit resource' : 'Add a resource'} onClose={() => setModal(null)}><form className="modal-form" onSubmit={(e) => onFormSubmit(e, saveResource)}>{(() => { const existing = data.resources.find((r) => r.id === editingId); return <><Field label="Resource name" name="name" required><input name="name" required defaultValue={existing?.name} placeholder="e.g. Drinking water cartons" /></Field><div className="form-grid-two"><SelectField label="Category" name="category" options={categories} value={existing?.category} /><Field label="Total quantity" name="quantity" required><input name="quantity" type="number" min="0" step="1" required defaultValue={existing?.quantity ?? 1} /></Field><Field label="Available quantity" name="availableQuantity" required><input name="availableQuantity" type="number" min="0" step="1" required defaultValue={existing?.availableQuantity ?? 1} /></Field><SelectField label="Condition" name="condition" options={['good', 'fair', 'poor']} value={existing?.condition} /><SelectField label="Availability" name="status" options={['available', 'partial', 'unavailable']} value={existing?.status} /><Field label="Location / area" name="location" required><input name="location" required defaultValue={existing?.location} placeholder="Enter a manually supplied area" /></Field><div className="form-grid-two"><Field label="Latitude (optional)" name="latitude"><input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={existing?.coordinates?.lat} placeholder="e.g. 17.385" /></Field><Field label="Longitude (optional)" name="longitude"><input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={existing?.coordinates?.lon} placeholder="e.g. 78.4867" /></Field></div><Field label="Custodian" name="custodian"><input name="custodian" defaultValue={existing?.custodian} placeholder="Responsible person or team" /></Field></div><Field label="Notes" name="notes"><textarea name="notes" rows={3} defaultValue={existing?.notes} placeholder="Condition notes, batch information or handling guidance" /></Field><FormActions onCancel={() => setModal(null)} /></>; })()}</form></Modal>}
    {modal === 'request' && <Modal title={editingId ? 'Edit request' : 'Create a request'} onClose={() => setModal(null)} wide><form className="modal-form" onSubmit={(e) => onFormSubmit(e, saveRequest)}>{(() => { const existing = data.requests.find((r) => r.id === editingId); return <><Field label="Request title" name="title" required><input name="title" required defaultValue={existing?.title} placeholder="e.g. Drinking water for community shelter" /></Field><div className="form-grid-two"><SelectField label="Category" name="category" options={categories} value={existing?.category} /><Field label="Quantity needed" name="quantity" required><input name="quantity" type="number" min="1" step="1" required defaultValue={existing?.quantity ?? 1} /></Field><SelectField label="Priority" name="priority" options={['critical', 'high', 'medium', 'low']} value={existing?.priority} /><SelectField label="Request status" name="status" options={['open', 'in_progress', 'partially_fulfilled', 'fulfilled', 'cancelled']} value={existing?.status || 'open'} /><Field label="Location / area" name="location" required><input name="location" required defaultValue={existing?.location} placeholder="Enter a manually supplied area" /></Field><Field label="Contact / requesting team" name="contactName"><input name="contactName" defaultValue={existing?.contactName} /></Field><Field label="Latitude (optional)" name="latitude"><input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={existing?.coordinates?.lat} placeholder="e.g. 17.385" /></Field><Field label="Longitude (optional)" name="longitude"><input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={existing?.coordinates?.lon} placeholder="e.g. 78.4867" /></Field></div><Field label="Request description" name="description" required><textarea name="description" rows={4} required defaultValue={existing?.description} placeholder="Describe the requested supplies and their intended use." /></Field>{existing?.allocatedQuantity ? <p className="form-hint">Already allocated: {existing.allocatedQuantity} units. The existing allocation history will be preserved.</p> : null}<FormActions onCancel={() => setModal(null)} submitLabel={editingId ? 'Save request' : 'Create request'} /></>; })()}</form></Modal>}
    {modal === 'volunteer' && <Modal title={editingId ? 'Edit volunteer' : 'Register volunteer'} onClose={() => setModal(null)}><form className="modal-form" onSubmit={(e) => onFormSubmit(e, saveVolunteer)}>{(() => { const existing = data.volunteers.find((v) => v.id === editingId); return <><Field label="Volunteer name" name="name" required><input name="name" required defaultValue={existing?.name} placeholder="Full name" /></Field><SelectField label="Availability" name="availability" options={['available', 'busy', 'unavailable']} value={existing?.availability} /><Field label="Skills (comma separated)" name="skills"><input name="skills" defaultValue={existing?.skills.join(', ')} placeholder="e.g. logistics, driving, first aid" /></Field><Field label="Location / area" name="location"><input name="location" defaultValue={existing?.location} /></Field><Field label="Maximum concurrent tasks" name="maxTasks"><input name="maxTasks" type="number" min="1" max="20" defaultValue={existing?.maxTasks ?? 3} /></Field><p className="form-hint">Use role-relevant skills only. Do not store sensitive personal or medical details here.</p><FormActions onCancel={() => setModal(null)} submitLabel={editingId ? 'Save volunteer' : 'Register volunteer'} /></>; })()}</form></Modal>}
    {modal === 'task' && <Modal title="Create a volunteer task" onClose={() => setModal(null)}><form className="modal-form" onSubmit={(e) => onFormSubmit(e, saveTask)}><Field label="Task title" name="title" required><input name="title" required placeholder="e.g. Verify incoming inventory" /></Field><Field label="Task description" name="description"><textarea name="description" rows={3} placeholder="Describe the task and expected outcome." /></Field><SelectField label="Priority" name="priority" options={['critical', 'high', 'medium', 'low']} /><Field label="Required skills (comma separated)" name="requiredSkills"><input name="requiredSkills" placeholder="e.g. logistics, inventory" /></Field><Field label="Location / area" name="location"><input name="location" placeholder="Area name" /></Field><FormActions onCancel={() => setModal(null)} submitLabel="Add task" /></form></Modal>}
    {historyRequest && <Modal title="Request history" onClose={() => setHistoryRequest(null)}><div className="history-heading"><strong>{historyRequest.title}</strong><span>{historyRequest.id}</span></div><div className="history-timeline">{(historyRequest.history || []).length ? [...(historyRequest.history || [])].sort((a, b) => b.at.localeCompare(a.at)).map((entry) => <div className="history-entry" key={entry.id}><i /><div><strong>{entry.event}</strong><span>{entry.note}</span><small>{formatDate(entry.at)} · {new Date(entry.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</small></div></div>) : <p className="muted-copy">No recorded history is available for this request.</p>}</div><div className="form-actions"><button className="button button-secondary" onClick={() => setHistoryRequest(null)}>Close</button></div></Modal>}
  </div>;
}
