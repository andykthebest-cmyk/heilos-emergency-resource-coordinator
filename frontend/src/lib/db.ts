import type { AppState } from '../types';
import { createDemoState } from './demo';

const DB_NAME = 'heilos-local';
const DB_VERSION = 1;
const STORE = 'workspace';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('This browser does not support IndexedDB.'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local database.'));
    request.onblocked = () => reject(new Error('Database upgrade blocked by another HEILOS tab.'));
  });
}

export async function loadState(): Promise<AppState> {
  const db = await openDb();
  try {
    const saved = await new Promise<AppState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get('main');
      req.onsuccess = () => resolve(req.result?.state as AppState | undefined);
      req.onerror = () => reject(req.error);
    });
    if (saved && saved.schemaVersion === 1) return saved;
    const demo = createDemoState();
    await saveState(demo);
    return demo;
  } finally { db.close(); }
}

export async function saveState(state: AppState): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id: 'main', state, savedAt: new Date().toISOString() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Could not save local data.'));
      tx.onabort = () => reject(tx.error ?? new Error('Local save was cancelled.'));
    });
  } finally { db.close(); }
}

export function validateBackup(value: unknown): AppState {
  if (!value || typeof value !== 'object') throw new Error('Backup must contain a JSON object.');
  const candidate = value as Partial<AppState>;
  if (candidate.schemaVersion !== 1) throw new Error('Unsupported backup version. Expected schemaVersion 1.');
  for (const key of ['resources', 'requests', 'volunteers', 'tasks', 'allocations'] as const) {
    if (!Array.isArray(candidate[key]) || candidate[key]!.length > 5000) throw new Error(`Backup field '${key}' must be an array of at most 5,000 records.`);
    if (candidate[key]!.some((entry) => !entry || typeof entry !== 'object' || typeof (entry as { id?: unknown }).id !== 'string')) {
      throw new Error(`Every '${key}' record must be an object with a string ID.`);
    }
  }
  const ids = new Set<string>();
  const validateCoordinates = (coordinates: unknown, label: string) => {
    if (coordinates === undefined) return;
    if (!coordinates || typeof coordinates !== 'object') throw new Error(`Invalid coordinates in ${label}.`);
    const point = coordinates as { lat?: unknown; lon?: unknown };
    if (typeof point.lat !== 'number' || !Number.isFinite(point.lat) || point.lat < -90 || point.lat > 90 || typeof point.lon !== 'number' || !Number.isFinite(point.lon) || point.lon < -180 || point.lon > 180) throw new Error(`Invalid coordinates in ${label}.`);
  };
  for (const resource of candidate.resources!) {
    if (ids.has(resource.id)) throw new Error('Duplicate resource IDs are not allowed.');
    ids.add(resource.id);
    if (typeof resource.name !== 'string' || resource.name.trim().length === 0 || resource.name.length > 180) throw new Error(`Invalid name in resource '${resource.id}'.`);
    if (!Number.isSafeInteger(resource.quantity) || resource.quantity < 0 || !Number.isSafeInteger(resource.availableQuantity) || resource.availableQuantity < 0 || resource.availableQuantity > resource.quantity) throw new Error(`Invalid quantity in resource '${resource.id}'.`);
    if (!['available', 'partial', 'unavailable'].includes(resource.status) || !['good', 'fair', 'poor'].includes(resource.condition)) throw new Error(`Invalid status or condition in resource '${resource.id}'.`);
    validateCoordinates(resource.coordinates, `resource '${resource.id}'`);
  }
  const requestIds = new Set<string>();
  for (const request of candidate.requests!) {
    if (requestIds.has(request.id)) throw new Error('Duplicate request IDs are not allowed.');
    requestIds.add(request.id);
    if (typeof request.title !== 'string' || request.title.trim().length === 0 || request.title.length > 180) throw new Error(`Invalid title in request '${request.id}'.`);
    if (!Number.isSafeInteger(request.quantity) || request.quantity < 1 || !Number.isSafeInteger(request.allocatedQuantity) || request.allocatedQuantity < 0 || request.allocatedQuantity > request.quantity) throw new Error(`Invalid quantity in request '${request.id}'.`);
    if (!['critical', 'high', 'medium', 'low'].includes(request.priority) || !['open', 'in_progress', 'partially_fulfilled', 'fulfilled', 'cancelled'].includes(request.status)) throw new Error(`Invalid priority or status in request '${request.id}'.`);
    validateCoordinates(request.coordinates, `request '${request.id}'`);
    if (request.history !== undefined && (!Array.isArray(request.history) || request.history.length > 1000)) throw new Error(`Invalid history in request '${request.id}'.`);
  }
  for (const volunteer of candidate.volunteers!) {
    if (typeof volunteer.name !== 'string' || volunteer.name.trim().length === 0 || !Array.isArray(volunteer.skills) || volunteer.skills.length > 40 || !['available', 'busy', 'unavailable'].includes(volunteer.availability)) throw new Error(`Invalid volunteer '${volunteer.id}'.`);
  }
  if (!candidate.settings || !['light', 'dark'].includes(candidate.settings.theme) || typeof candidate.settings.organisation !== 'string' || !candidate.settings.allocationCriteria) throw new Error('Backup settings are missing or invalid.');
  const criteria = candidate.settings.allocationCriteria;
  if (![criteria.priorityWeights?.critical, criteria.priorityWeights?.high, criteria.priorityWeights?.medium, criteria.priorityWeights?.low].every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 500) || ![criteria.waitingTimeBonus, criteria.unmetNeedBonus].every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100) || typeof criteria.preferSameArea !== 'boolean' || typeof criteria.preferNearest !== 'boolean') throw new Error('Backup allocation preferences are invalid.');
  return candidate as AppState;
}

export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function toCsv(rows: Record<string, string | number | boolean | null | undefined>[], columns: string[]): string {
  const quote = (value: unknown) => {
    let text = String(value ?? '');
    // Prevent spreadsheet formula execution from imported or user-entered text.
    if (typeof value === 'string' && /^[\s]*[=+@\-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [columns.map(quote).join(','), ...rows.map((row) => columns.map((column) => quote(row[column])).join(','))].join('\r\n');
}
