import { DEFAULT_ALLOCATION_CRITERIA, type AppState } from '../types';

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

export function createDemoState(): AppState {
  return {
    schemaVersion: 1,
    resources: [
      { id: 'res-water-01', name: 'Drinking water cartons', category: 'Water', quantity: 240, availableQuantity: 180, condition: 'good', status: 'available', location: 'Old Town', coordinates: { lat: 17.385, lon: 78.4867 }, custodian: 'Maya Rao', notes: 'Sealed 1L cartons. Batch WH-24.', updatedAt: ago(1) },
      { id: 'res-food-01', name: 'Family food kits', category: 'Food', quantity: 75, availableQuantity: 52, condition: 'good', status: 'available', location: 'Riverside', coordinates: { lat: 17.374, lon: 78.501 }, custodian: 'Arjun Das', notes: 'Vegetarian dry ration kit.', updatedAt: ago(2) },
      { id: 'res-med-01', name: 'First-aid kits', category: 'Medical', quantity: 36, availableQuantity: 21, condition: 'good', status: 'available', location: 'Old Town', custodian: 'Dr. Neha Iyer', notes: 'Sealed first-aid kits. Check expiry before dispatch.', updatedAt: ago(4) },
      { id: 'res-shelter-01', name: 'Thermal blankets', category: 'Shelter', quantity: 120, availableQuantity: 80, condition: 'fair', status: 'available', location: 'Hill View', coordinates: { lat: 17.396, lon: 78.472 }, custodian: 'Kabir Sen', notes: 'Clean, serviceable blankets.', updatedAt: ago(5) },
      { id: 'res-power-01', name: 'Portable power banks', category: 'Power', quantity: 18, availableQuantity: 0, condition: 'good', status: 'unavailable', location: 'Riverside', custodian: 'Maya Rao', notes: 'Awaiting inspection and recharge.', updatedAt: ago(7) },
      { id: 'res-water-02', name: 'Water purification tablets', category: 'Water', quantity: 90, availableQuantity: 64, condition: 'good', status: 'available', location: 'Hill View', custodian: 'Kabir Sen', notes: 'Check batch instructions.', updatedAt: ago(3) },
      { id: 'res-med-02', name: 'Basic medical supplies', category: 'Medical', quantity: 14, availableQuantity: 5, condition: 'fair', status: 'partial', location: 'Riverside', custodian: 'Dr. Neha Iyer', notes: 'Small quantities remain.', updatedAt: ago(8) },
      { id: 'res-hygiene-01', name: 'Hygiene packs', category: 'Hygiene', quantity: 100, availableQuantity: 92, condition: 'good', status: 'available', location: 'Old Town', custodian: 'Arjun Das', notes: 'Family hygiene kits.', updatedAt: ago(1) },
    ],
    requests: [
      { id: 'req-1001', title: 'Urgent drinking water', category: 'Water', quantity: 100, allocatedQuantity: 20, priority: 'critical', location: 'Old Town', coordinates: { lat: 17.385, lon: 78.4867 }, description: 'Drinking water needed for a temporary community shelter.', status: 'partially_fulfilled', createdAt: ago(5), updatedAt: ago(1), contactName: 'Community Desk A', history: [{ id: 'hist-01', event: 'Request created', at: ago(5), note: 'Initial demand registered at Community Desk A.' }, { id: 'hist-02', event: 'Partially fulfilled', at: ago(1), note: '20 units recorded as previously allocated.' }] },
      { id: 'req-1002', title: 'Family ration kits', category: 'Food', quantity: 40, allocatedQuantity: 0, priority: 'high', location: 'Riverside', coordinates: { lat: 17.374, lon: 78.501 }, description: 'Vegetarian food supplies for families at the relief point.', status: 'open', createdAt: ago(9), updatedAt: ago(9), contactName: 'Community Desk B', history: [{ id: 'hist-03', event: 'Request created', at: ago(9), note: 'Initial demand registered.' }] },
      { id: 'req-1003', title: 'First-aid supplies', category: 'Medical', quantity: 18, allocatedQuantity: 5, priority: 'high', location: 'Old Town', coordinates: { lat: 17.385, lon: 78.4867 }, description: 'First aid kits and basic medical supplies for the local clinic.', status: 'partially_fulfilled', createdAt: ago(12), updatedAt: ago(2), contactName: 'Clinic Coordinator', history: [{ id: 'hist-04', event: 'Request created', at: ago(12), note: 'Initial request registered.' }, { id: 'hist-05', event: 'Partially fulfilled', at: ago(2), note: '5 units allocated before this demo session.' }] },
      { id: 'req-1004', title: 'Warm bedding', category: 'Shelter', quantity: 35, allocatedQuantity: 0, priority: 'medium', location: 'Hill View', description: 'Clean thermal blankets for overnight shelter.', status: 'open', createdAt: ago(19), updatedAt: ago(19), contactName: 'Shelter Desk' },
      { id: 'req-1005', title: 'Water for local centre', category: 'Water', quantity: 30, allocatedQuantity: 0, priority: 'medium', location: 'Riverside', description: 'Sealed safe drinking water for the community centre.', status: 'open', createdAt: ago(28), updatedAt: ago(28), contactName: 'Community Desk C' },
      { id: 'req-1006', title: 'Hygiene essentials', category: 'Hygiene', quantity: 22, allocatedQuantity: 22, priority: 'low', location: 'Old Town', description: 'Hygiene packs for families.', status: 'fulfilled', createdAt: ago(48), updatedAt: ago(11), contactName: 'Shelter Desk' },
    ],
    volunteers: [
      { id: 'vol-01', name: 'Maya Rao', availability: 'available', skills: ['logistics', 'driving', 'inventory'], location: 'Old Town', maxTasks: 4, assignedTaskCount: 1 },
      { id: 'vol-02', name: 'Arjun Das', availability: 'available', skills: ['distribution', 'driving', 'coordination'], location: 'Riverside', maxTasks: 4, assignedTaskCount: 0 },
      { id: 'vol-03', name: 'Dr. Neha Iyer', availability: 'busy', skills: ['medical', 'first aid'], location: 'Old Town', maxTasks: 3, assignedTaskCount: 2 },
      { id: 'vol-04', name: 'Kabir Sen', availability: 'available', skills: ['shelter', 'logistics', 'inventory'], location: 'Hill View', maxTasks: 4, assignedTaskCount: 1 },
      { id: 'vol-05', name: 'Sara Thomas', availability: 'unavailable', skills: ['coordination', 'first aid'], location: 'Riverside', maxTasks: 3, assignedTaskCount: 0 },
    ],
    tasks: [
      { id: 'task-01', title: 'Verify incoming inventory', description: 'Count and inspect recently received supplies.', priority: 'high', requiredSkills: ['inventory'], location: 'Old Town', status: 'pending', createdAt: ago(2) },
      { id: 'task-02', title: 'Coordinate water distribution', description: 'Coordinate a supervised distribution at the community point.', priority: 'critical', requiredSkills: ['distribution', 'coordination'], location: 'Riverside', status: 'pending', createdAt: ago(3) },
      { id: 'task-03', title: 'Prepare shelter bedding', description: 'Inspect and organise clean blankets.', priority: 'medium', requiredSkills: ['shelter'], location: 'Hill View', status: 'assigned', volunteerId: 'vol-04', createdAt: ago(8) },
    ],
    allocations: [],
    settings: { theme: 'light', organisation: 'Community Relief Network', demoLoaded: true, allocationCriteria: { ...DEFAULT_ALLOCATION_CRITERIA, priorityWeights: { ...DEFAULT_ALLOCATION_CRITERIA.priorityWeights } } },
  };
}
