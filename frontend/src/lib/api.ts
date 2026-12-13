import type { AllocationCriteria, AllocationPlan, AnalysisResult, Resource, ResourceRequest, Task, Volunteer } from '../types';

async function post<T>(path: string, payload: unknown): Promise<T> {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Local analysis service returned ${response.status}.`);
  return body as T;
}

export const getHealth = async () => {
  const response = await fetch('/api/health');
  if (!response.ok) throw new Error('Local analysis engine is unavailable.');
  return response.json() as Promise<{ ok: boolean; service: string; version: string }>;
};

export const requestAllocationPlan = (resources: Resource[], requests: ResourceRequest[], criteria: AllocationCriteria) =>
  post<AllocationPlan>('/api/allocate', { resources, requests, criteria });

export const requestAnalysis = (resources: Resource[], requests: ResourceRequest[], volunteers: Volunteer[], tasks: Task[]) =>
  post<AnalysisResult>('/api/analyse', { resources, requests, volunteers, tasks });
