export type Priority = 'critical' | 'high' | 'medium' | 'low';
export type ResourceCondition = 'good' | 'fair' | 'poor';
export type ResourceStatus = 'available' | 'partial' | 'unavailable';
export type RequestStatus = 'open' | 'in_progress' | 'partially_fulfilled' | 'fulfilled' | 'cancelled';
export interface Coordinates { lat: number; lon: number }
export interface Resource {
  id: string; name: string; category: string; quantity: number; availableQuantity: number;
  condition: ResourceCondition; status: ResourceStatus; location: string; coordinates?: Coordinates;
  custodian: string; notes: string; updatedAt: string; expiresAt?: string;
}
export interface RequestHistoryEntry { id: string; event: string; at: string; note: string }
export interface ResourceRequest {
  id: string; title: string; category: string; quantity: number; allocatedQuantity: number;
  priority: Priority; location: string; description: string; status: RequestStatus;
  createdAt: string; updatedAt: string; contactName: string; coordinates?: Coordinates; history?: RequestHistoryEntry[];
}
export interface Volunteer {
  id: string; name: string; availability: 'available' | 'busy' | 'unavailable';
  skills: string[]; location: string; maxTasks: number; assignedTaskCount: number;
}
export interface Task {
  id: string; title: string; description: string; priority: Priority;
  requiredSkills: string[]; location: string; status: 'pending' | 'assigned' | 'in_progress' | 'completed';
  volunteerId?: string; createdAt: string;
}
export interface Allocation {
  id: string; requestId: string; resourceId: string; quantity: number; reason: string; confirmedAt: string;
}
export interface AllocationCriteria { priorityWeights: Record<Priority, number>; waitingTimeBonus: number; unmetNeedBonus: number; preferSameArea: boolean; preferNearest: boolean }
export const DEFAULT_ALLOCATION_CRITERIA: AllocationCriteria = { priorityWeights: { critical: 100, high: 75, medium: 50, low: 25 }, waitingTimeBonus: 15, unmetNeedBonus: 10, preferSameArea: true, preferNearest: true };
export interface AppState {
  schemaVersion: number; resources: Resource[]; requests: ResourceRequest[];
  volunteers: Volunteer[]; tasks: Task[]; allocations: Allocation[];
  settings: { theme: 'light' | 'dark'; organisation: string; demoLoaded: boolean; allocationCriteria: AllocationCriteria };
}
export interface AllocationPlan {
  allocations: Array<{ id: string; requestId: string; resourceId: string; quantity: number; reason: string }>;
  requests: Array<{ requestId: string; priorityScore: number; requestedQuantity: number; previouslyAllocated: number; proposedQuantity: number; remainingQuantity: number; status: string }>;
  summary: { eligibleRequests: number; proposedAllocations: number; proposedUnits: number; remainingUnits: number; projectedFulfilmentRate: number };
  disclaimer: string;
}
export interface AnalysisResult {
  duplicates: Array<{ requestIds: string[]; similarity: number; reason: string }>;
  availability: Record<string, { total: number; available: number; unusable: number }>;
  efficiency: { demandedUnits: number; allocatedUnits: number; fulfilmentRate: number };
  workload: { assignments: Array<{ taskId: string; volunteerId: string; volunteerName: string; score: number; reason: string }>; unassignedTaskIds: string[]; workload: Record<string, number> };
}
