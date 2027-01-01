/**
 * Converter and linker for legacy Pulse/Operations JSON datasets (v5.x, e.g. File_to_link_9cd5f8bf.json).
 * Converts tasks, projects, ideas, KPIs (with daily logs), OKRs, users,
 * bookings, safety records, SSQDCC lists, daily follow-ups, daily agenda, general notes,
 * and stand-up topic notes into the Pulse Board AppState schema.
 */

import {
  AppState,
  AppStateSnapshot,
  ProjectTrackRecord,
  MatrixPoint,
  Employee,
  TaskTimeBooking,
  ActionItem,
  MetricWidget,
  Pillar,
  MatrixItemStatus,
  StickyNote,
  RecurrenceFrequency
} from './types';
import { INITIAL_STATE } from './seedData';

export interface RawChecklistNote {
  id: string;
  date?: string;
  text: string;
  completed?: boolean;
}

export interface RawTask {
  id: string;
  task: string;
  owner?: string;
  category?: string;
  project?: string;
  status?: string;
  priority?: string | null;
  progress?: number;
  hours?: number;
  startDate?: string;
  dueDate?: string;
  okrLink?: string;
  keyResultLink?: string | null;
  ideaLink?: string;
  notes?: string | null;
  escalated?: boolean;
  escalationReason?: string;
  updatedAt?: string;
  originalDueDate?: string;
  history?: Array<{ timestamp: string; change: string }>;
  comments?: Array<{ text?: string; author?: string; timestamp?: string }>;
}

export interface RawOperationalData {
  version?: string;
  lastBackupDate?: string;
  tasks?: RawTask[];
  archivedTasks?: RawTask[];
  archivedItems?: Array<{
    id: string;
    type?: string;
    item?: RawTask;
    archivedAt?: string;
  }>;
  projects?: Array<{
    id: string;
    name: string;
    manager?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    hours?: number;
    description?: string;
    progress?: number;
  }>;
  ideas?: Array<{
    id: string;
    idea: string;
    proposer?: string;
    impact?: string;
    cost?: string;
    status?: string;
    date?: string;
  }>;
  kpis?: Array<{
    id: string;
    name: string;
    target?: string;
    targetNumber?: number;
    actualNumber?: number;
    completion?: number;
    remarks?: string;
    dailyLogs?: Array<{
      id: string;
      date: string;
      targetNumber?: number;
      actualNumber?: number;
      progress?: number;
      remarks?: string;
    }>;
  }>;
  okrs?: Array<{
    id: string;
    objective: string;
    keyResults?: Array<{ id: string; kr: string }>;
  }>;
  users?: Array<{
    name: string;
    capacity?: number;
  }>;
  bookings?: Array<{
    id: string;
    date: string;
    userId: string;
    targetId?: string;
    targetType?: string;
    hours: number;
    description?: string;
  }>;
  safetyStatus?: Record<
    string,
    {
      status?: string;
      notes?: string;
      safetyDaily?: string;
      supportRequired?: string;
      resultsAchieved?: string;
      teamSuggestions?: string;
      externalDependencies?: string;
    }
  >;
  ssqdcc_safety?: RawChecklistNote[];
  ssqdcc_sustainability?: RawChecklistNote[];
  ssqdcc_quality?: RawChecklistNote[];
  ssqdcc_delivery?: RawChecklistNote[];
  ssqdcc_cost?: RawChecklistNote[];
  ssqdcc_capital?: RawChecklistNote[];
  dailyAgenda?: Record<string, string>;
  dailyFollowUp?: RawChecklistNote[];
  general_notes?: RawChecklistNote[];
  topic_monday?: RawChecklistNote[];
  topic_tuesday?: RawChecklistNote[];
  topic_wednesday?: RawChecklistNote[];
  topic_thursday?: RawChecklistNote[];
  topic_friday?: RawChecklistNote[];
  topic_saturday?: RawChecklistNote[];
  topic_sunday?: RawChecklistNote[];
}

function mapStatusToMatrixStatus(statusStr?: string): MatrixItemStatus {
  const s = (statusStr || '').toLowerCase();
  if (s.includes('complete')) return 'completed';
  if (s.includes('hold') || s.includes('block') || s.includes('delay')) return 'delayed';
  if (s.includes('risk')) return 'at-risk';
  if (s.includes('not started') || s.includes('new')) return 'not-started';
  if (s.includes('progress') || s.includes('active')) return 'in-progress';
  return 'on-track';
}

function mapStatusToActionStatus(statusStr?: string): ActionItem['status'] {
  const s = (statusStr || '').toLowerCase();
  if (s.includes('complete')) return 'resolved';
  if (s.includes('progress') || s.includes('active')) return 'in-progress';
  return 'open';
}

function mapCategoryToPillar(cat?: string, title?: string): Pillar {
  const c = `${cat || ''} ${title || ''}`.toLowerCase();
  if (c.includes('safe') || c.includes('ehs') || c.includes('loto') || c.includes('tia') || c.includes('hazard') || c.includes('ergo')) {
    return 'Safety';
  }
  if (c.includes('sust') || c.includes('env') || c.includes('eco') || c.includes('kaizen') || c.includes('fume')) {
    return 'Sustainability';
  }
  if (c.includes('qual') || c.includes('bom') || c.includes('audit') || c.includes('error') || c.includes('checklist')) {
    return 'Quality';
  }
  if (c.includes('cost') || c.includes('budget') || c.includes('spend') || c.includes('costing')) {
    return 'Cost';
  }
  if (c.includes('cap') || c.includes('invest') || c.includes('bopt') || c.includes('filtration')) {
    return 'Capital';
  }
  return 'Delivery';
}

function mapPriority(rawPriority?: string | null, category?: string, escalated?: boolean): ActionItem['priority'] {
  if (escalated) return 'critical';
  const p = (rawPriority || '').toLowerCase().trim();
  if (p === 'critical' || p === 'urgent') return 'critical';
  if (p === 'high') return 'high';
  if (p === 'low') return 'low';
  if (p === 'medium') return 'medium';

  const c = (category || '').toLowerCase();
  if (c === 'priority' || c === 'safety') return 'high';
  return 'medium';
}

function detectRecurrence(title: string): RecurrenceFrequency {
  const t = title.toLowerCase();
  if (t.includes('daily')) return 'daily';
  if (t.includes('bi-weekly') || t.includes('biweekly') || t.includes('fortnight')) return 'biweekly';
  if (t.includes('weekly')) return 'weekly';
  if (t.includes('monthly')) return 'monthly';
  if (t.includes('quarterly')) return 'quarterly';
  return 'none';
}

function normalizeSafetyColor(status?: string): 'green' | 'amber' | 'red' | 'none' {
  const s = (status || '').toLowerCase().trim();
  if (s === 'red') return 'red';
  if (s === 'yellow' || s === 'amber') return 'amber';
  if (s === 'green') return 'green';
  return 'none';
}

function formatSafetyEntryNote(entry: {
  notes?: string;
  safetyDaily?: string;
  supportRequired?: string;
  resultsAchieved?: string;
  teamSuggestions?: string;
  externalDependencies?: string;
}): string {
  const parts: string[] = [];
  if (entry.safetyDaily?.trim()) parts.push(`Safety: ${entry.safetyDaily.trim().replace(/\n+/g, '; ')}`);
  if (entry.notes?.trim()) parts.push(`Notes: ${entry.notes.trim().replace(/\n+/g, '; ')}`);
  if (entry.resultsAchieved?.trim()) parts.push(`Results: ${entry.resultsAchieved.trim().replace(/\n+/g, '; ')}`);
  if (entry.supportRequired?.trim()) parts.push(`Support: ${entry.supportRequired.trim().replace(/\n+/g, '; ')}`);
  if (entry.externalDependencies?.trim()) parts.push(`Dependencies: ${entry.externalDependencies.trim().replace(/\n+/g, '; ')}`);
  if (entry.teamSuggestions?.trim()) parts.push(`Suggestions: ${entry.teamSuggestions.trim().replace(/\n+/g, '; ')}`);
  return parts.join(' | ');
}

export function convertOperationalDataToAppState(
  raw: RawOperationalData,
  baseState: AppState = INITIAL_STATE
): AppState {
  const todayStr = new Date().toISOString().split('T')[0];

  // 1. Employees / Users (all 12 users from v5.7.3)
  const employees: Employee[] = (raw.users || [])
    .filter((u) => u && u.name && u.name.trim())
    .map((u, idx) => ({
      id: `emp-user-${idx + 1}`,
      name: u.name.trim(),
      monthlyAvailableHours: u.capacity && u.capacity > 0 ? u.capacity : 160
    }));

  const finalEmployees = employees;

  const getEmpIdByName = (name?: string): string | undefined => {
    if (!name) return undefined;
    const found = finalEmployees.find((e) => e.name.toLowerCase().trim() === name.toLowerCase().trim());
    return found ? found.id : undefined;
  };

  // Lookup maps for resolving booking task/project titles
  const rawTasks = raw.tasks || [];
  const rawProjects = raw.projects || [];
  const taskById = new Map<string, RawTask>();
  rawTasks.forEach((t) => taskById.set(t.id, t));
  const projectById = new Map<string, { name: string }>();
  rawProjects.forEach((p) => projectById.set(p.id, p));

  // 2. Projects & Project Matrices (all 13 projects)
  const projectMatrices: ProjectTrackRecord[] = rawProjects.map((p, idx) => {
    const cleanName = p.name.trim();
    const empId = getEmpIdByName(p.manager);
    const relatedTasks = rawTasks.filter((t) => t.project === p.id);

    const points: MatrixPoint[] = relatedTasks.map((t, tIdx) => {
      const taskEmpId = getEmpIdByName(t.owner) || empId;
      const metaNotes: string[] = [];
      if (t.notes?.trim()) metaNotes.push(t.notes.trim());
      if (t.originalDueDate && t.dueDate && t.originalDueDate !== t.dueDate) {
        metaNotes.push(`Orig Due: ${t.originalDueDate}`);
      }
      if (typeof t.hours === 'number' && t.hours > 0) metaNotes.push(`Planned Hours: ${t.hours}h`);
      return {
        id: t.id || `pt-${idx}-${tIdx}`,
        category: t.category || 'Task Wise Activity',
        title: t.task.trim(),
        description: t.notes?.trim() || undefined,
        priority: mapPriority(t.priority, t.category, t.escalated),
        status: mapStatusToMatrixStatus(t.status),
        targetDate: t.dueDate || p.endDate || '2026-12-31',
        startDate: t.startDate || p.startDate || '2026-01-01',
        assignedToEmployeeId: taskEmpId,
        progressPercent: typeof t.progress === 'number' ? t.progress : t.status === 'Completed' ? 100 : 0,
        budget: (t.hours || 0) * 1000,
        costActual: Math.round(((t.hours || 0) * 1000 * (t.progress || 0)) / 100),
        notes: metaNotes.length > 0 ? metaNotes.join(' | ') : undefined,
        subPoints: []
      };
    });

    if (points.length === 0) {
      points.push({
        id: `pt-${p.id}-init`,
        category: 'Scope',
        title: `${cleanName} - Operational Scope & Baseline Setup`,
        priority: 'high',
        status: mapStatusToMatrixStatus(p.status),
        targetDate: p.endDate || '2026-12-31',
        startDate: p.startDate || '2026-01-01',
        assignedToEmployeeId: empId,
        progressPercent: p.progress || 0,
        budget: (p.hours || 50) * 1000,
        costActual: Math.round((((p.hours || 50) * (p.progress || 0)) / 100) * 1000),
        notes: p.description?.trim() || undefined,
        subPoints: []
      });
    }

    const overallStatus: 'green' | 'amber' | 'red' =
      (p.progress || 0) >= 80 || (p.status || '').toLowerCase().includes('complete')
        ? 'green'
        : (p.progress || 0) === 0
          ? 'amber'
          : 'amber';

    return {
      id: p.id,
      name: cleanName,
      code: cleanName.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || `PRJ-${idx + 1}`,
      description: p.description?.trim() || undefined,
      owner: p.manager?.trim(),
      ownerEmployeeId: empId,
      targetLaunchDate: p.endDate || undefined,
      overallStatus,
      lastUpdated: todayStr,
      customCategories: [
        'Scope',
        'Priority',
        'Short Term Project',
        'Task Wise Activity',
        'Support Required',
        'Safety',
        'Quality',
        'Information & Team Suggestions'
      ],
      points
    };
  });

  const finalProjects: ProjectTrackRecord[] = projectMatrices;
  const activeProjectId = finalProjects.length > 0 ? finalProjects[0].id : '';

  // 3. Action Items (43 tasks + 58 SSQDCC + 19 daily follow-ups + archived completed tasks)
  const seenActionIds = new Set<string>();
  const actionItems: ActionItem[] = [];

  const pushAction = (item: ActionItem) => {
    if (!item.id || seenActionIds.has(item.id)) return;
    seenActionIds.add(item.id);
    actionItems.push(item);
  };

  rawTasks.forEach((t) => {
    const cleanTitle = t.task.trim();
    const recurrence = detectRecurrence(cleanTitle);
    const noteParts: string[] = [];
    if (t.category) noteParts.push(`Category: ${t.category}`);
    if (t.status && t.status !== 'In Progress' && t.status !== 'Completed' && t.status !== 'Not Started') {
      noteParts.push(`Legacy Status: ${t.status}`);
    }
    if (typeof t.progress === 'number') noteParts.push(`Progress: ${t.progress}%`);
    if (typeof t.hours === 'number' && t.hours > 0) noteParts.push(`Planned: ${t.hours}h`);
    if (t.startDate) noteParts.push(`Start: ${t.startDate}`);
    if (t.originalDueDate && t.dueDate && t.originalDueDate !== t.dueDate) {
      noteParts.push(`Orig Due: ${t.originalDueDate}`);
    }
    if (t.project && projectById.has(t.project)) {
      noteParts.push(`Project: ${projectById.get(t.project)!.name.trim()}`);
    }
    if (t.notes?.trim()) noteParts.push(t.notes.trim());
    if (t.escalationReason?.trim()) noteParts.push(`Escalation: ${t.escalationReason.trim()}`);

    pushAction({
      id: t.id,
      pillar: mapCategoryToPillar(t.category, cleanTitle),
      title: cleanTitle,
      owner: (t.owner || 'Operational Team').trim(),
      dueDate: t.dueDate || '2026-12-31',
      status: mapStatusToActionStatus(t.status),
      priority: mapPriority(t.priority, t.category, t.escalated),
      isRepetitive: recurrence !== 'none',
      recurrence,
      completedCount: recurrence !== 'none' && t.status === 'Completed' ? 1 : 0,
      notes: noteParts.join(' · ')
    });
  });

  const addChecklistActions = (
    list: RawChecklistNote[] | undefined,
    sourceLabel: string,
    defaultPillar: Pillar,
    autoPillar = false
  ) => {
    if (!list) return;
    list.forEach((item) => {
      if (!item || !item.text?.trim()) return;
      const cleanTitle = item.text.trim();
      const recurrence = detectRecurrence(cleanTitle);
      const pillar = autoPillar ? mapCategoryToPillar(undefined, cleanTitle) : defaultPillar;
      pushAction({
        id: item.id || `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        pillar,
        title: cleanTitle,
        owner: sourceLabel === 'Daily Follow-Up' ? 'Huddle Team' : 'Floor Champion',
        dueDate: item.date || '2026-12-31',
        status: item.completed ? 'resolved' : 'open',
        priority: defaultPillar === 'Safety' ? 'high' : 'medium',
        isRepetitive: recurrence !== 'none',
        recurrence,
        notes: `${sourceLabel}${item.date ? ` · Logged ${item.date}` : ''}`
      });
    });
  };

  addChecklistActions(raw.ssqdcc_safety, 'SSQDCC Safety', 'Safety');
  addChecklistActions(raw.ssqdcc_sustainability, 'SSQDCC Sustainability', 'Sustainability');
  addChecklistActions(raw.ssqdcc_quality, 'SSQDCC Quality', 'Quality');
  addChecklistActions(raw.ssqdcc_delivery, 'SSQDCC Delivery', 'Delivery');
  addChecklistActions(raw.ssqdcc_cost, 'SSQDCC Cost', 'Cost');
  addChecklistActions(raw.ssqdcc_capital, 'SSQDCC Capital', 'Capital');
  addChecklistActions(raw.dailyFollowUp, 'Daily Follow-Up', 'Delivery', true);

  // 4. Time Bookings (all 336 bookings with resolved task/project title when description is blank)
  const timeBookings: TaskTimeBooking[] = (raw.bookings || []).map((b) => {
    const matchedEmpId = getEmpIdByName(b.userId) || (finalEmployees[0] ? finalEmployees[0].id : 'emp-1');
    let title = (b.description || '').trim();
    if (!title && b.targetId) {
      if (b.targetType === 'project' && projectById.has(b.targetId)) {
        title = projectById.get(b.targetId)!.name.trim();
      } else if (taskById.has(b.targetId)) {
        title = taskById.get(b.targetId)!.task.trim();
      }
    }
    if (!title) {
      title = 'Production Engineering & Assembly Support';
    }
    return {
      id: b.id,
      employeeId: matchedEmpId,
      taskTitle: title,
      plannedHours: b.hours || 0,
      actualHours: b.hours || 0,
      date: b.date
    };
  });

  // 5. Safety Cross & Safety Notes (prioritize latest month present, e.g., 2026-12, and preserve rich notes)
  const safetyEntries = Object.entries(raw.safetyStatus || {}).sort(([a], [b]) => a.localeCompare(b));
  const latestMonthPrefix =
    safetyEntries.length > 0 ? safetyEntries[safetyEntries.length - 1][0].slice(0, 7) : '2026-12';

  const safetyCross: { [dayIndex: number]: 'green' | 'red' | 'amber' | 'none' } = {};
  const safetyNotes: Record<number, string> = {};

  for (let day = 1; day <= 31; day++) {
    const dayPad = day.toString().padStart(2, '0');
    const exactMonthKey = `${latestMonthPrefix}-${dayPad}`;
    const exactEntry = raw.safetyStatus?.[exactMonthKey];

    if (exactEntry) {
      safetyCross[day] = normalizeSafetyColor(exactEntry.status);
      const formatted = formatSafetyEntryNote(exactEntry);
      if (formatted) {
        safetyNotes[day] = `${exactMonthKey}: ${formatted}`;
      }
    } else {
      // Find the most recent historical entry for this day-of-month (prioritizing notes & non-green alerts)
      const matchingDays = safetyEntries.filter(([dateKey]) => dateKey.endsWith(`-${dayPad}`));
      if (matchingDays.length > 0) {
        const latest = matchingDays[matchingDays.length - 1];
        safetyCross[day] = normalizeSafetyColor(latest[1].status);
        const notedMatches = matchingDays
          .map(([dateKey, entry]) => {
            const text = formatSafetyEntryNote(entry);
            return text ? `${dateKey}: ${text}` : '';
          })
          .filter(Boolean);
        if (notedMatches.length > 0) {
          safetyNotes[day] = notedMatches.slice(-2).join(' || ');
        }
      } else {
        safetyCross[day] = 'none';
      }
    }
  }

  // Start history clean — only snapshots derived from the newly updated JSON file
  const history: { [dateString: string]: AppStateSnapshot } = {};
  const nonGreenEntries = safetyEntries.filter(([, info]) => normalizeSafetyColor(info.status) !== 'green' && normalizeSafetyColor(info.status) !== 'none');

  // 6. Sticky Notes (General Notes + Stand-Up Topics + Daily Agenda + Kaizen Ideas)
  const stickyNotes: StickyNote[] = [];

  if (raw.dailyAgenda && Object.keys(raw.dailyAgenda).length > 0) {
    const agendaLines = Object.entries(raw.dailyAgenda)
      .map(([day, topic]) => `• ${day}: ${topic}`)
      .join('\n');
    stickyNotes.push({
      id: 'sn-daily-agenda',
      title: 'Weekly Stand-Up Agenda',
      content: agendaLines,
      color: 'yellow',
      author: 'Operations Lead',
      createdAt: raw.lastBackupDate || todayStr,
      pinned: true
    });
  }

  (raw.ideas || []).forEach((idea) => {
    stickyNotes.push({
      id: `sn-idea-${idea.id}`,
      title: `Kaizen Idea (${idea.impact || 'Medium'} Impact / ${idea.cost || 'Medium'} Cost)`,
      content: `${idea.idea.trim()}\nStatus: ${idea.status || 'New'}`,
      color: 'green',
      author: idea.proposer || 'Team Member',
      createdAt: idea.date || todayStr,
      pinned: true
    });
  });

  (raw.general_notes || []).forEach((n) => {
    stickyNotes.push({
      id: `sn-gen-${n.id}`,
      title: n.completed ? 'General Note (Completed)' : 'General Note',
      content: n.text.trim(),
      color: 'blue',
      author: 'Huddle Team',
      createdAt: n.date || todayStr,
      pinned: !n.completed
    });
  });

  const topicGroups: Array<{ label: string; items?: RawChecklistNote[]; color: StickyNote['color'] }> = [
    { label: 'Monday Topic', items: raw.topic_monday, color: 'purple' },
    { label: 'Tuesday Topic', items: raw.topic_tuesday, color: 'purple' },
    { label: 'Wednesday Topic', items: raw.topic_wednesday, color: 'pink' },
    { label: 'Thursday Topic', items: raw.topic_thursday, color: 'blue' },
    { label: 'Friday Topic', items: raw.topic_friday, color: 'yellow' },
    { label: 'Saturday Topic', items: raw.topic_saturday, color: 'green' },
    { label: 'Sunday Topic', items: raw.topic_sunday, color: 'green' }
  ];

  topicGroups.forEach(({ label, items, color }) => {
    if (!items || items.length === 0) return;
    const openLines = items
      .map((i) => `${i.completed ? '[Done]' : '[Open]'} ${i.text.trim()}${i.date ? ` (${i.date})` : ''}`)
      .join('\n');
    stickyNotes.push({
      id: `sn-topic-${label.toLowerCase().replace(/\s+/g, '-')}`,
      title: label,
      content: openLines,
      color,
      author: 'Stand-Up Agenda',
      createdAt: items[items.length - 1]?.date || todayStr,
      pinned: items.some((i) => !i.completed)
    });
  });

  // 7. KPI Widgets (all 7 KPIs + OKRs)
  const kpiWidgets: MetricWidget[] = (raw.kpis || []).map((kpi) => {
    const cleanName = kpi.name.trim();
    const pillar = mapCategoryToPillar(undefined, cleanName);
    const hasLogs = Array.isArray(kpi.dailyLogs) && kpi.dailyLogs.length > 0;
    const targetVal = typeof kpi.targetNumber === 'number' ? kpi.targetNumber : 0;
    const actualVal = typeof kpi.actualNumber === 'number' ? kpi.actualNumber : 0;
    const isErrorMetric = cleanName.toLowerCase().includes('error');
    const state: 'green' | 'red' = isErrorMetric
      ? actualVal <= targetVal
        ? 'green'
        : 'red'
      : actualVal >= targetVal
        ? 'green'
        : 'red';

    const remarksText = kpi.remarks?.trim() || (kpi.target ? `Target cadence: ${kpi.target}` : undefined);

    return {
      id: `kpi-${kpi.id}`,
      title: cleanName,
      pillar,
      level: 'daily',
      type: hasLogs ? 'chart' : 'numeric',
      unit: kpi.target || 'count',
      target: targetVal,
      actual: actualVal,
      state,
      owner: 'Operations Team',
      description: remarksText,
      dataPoints: hasLogs
        ? kpi.dailyLogs!.map((log) => ({
            label: log.date.slice(5), // MM-DD
            value: typeof log.actualNumber === 'number' ? log.actualNumber : 0,
            target: typeof log.targetNumber === 'number' ? log.targetNumber : targetVal
          }))
        : undefined
    };
  });

  const okrWidgets: MetricWidget[] = (raw.okrs || []).map((okr) => {
    const krText = (okr.keyResults || []).map((kr) => kr.kr).join('; ');
    const targetMatch = krText.match(/(\d+)/);
    const targetVal = targetMatch ? parseInt(targetMatch[1], 10) : 48;
    return {
      id: `okr-${okr.id}`,
      title: `OKR: ${okr.objective.trim()}`,
      pillar: mapCategoryToPillar(undefined, okr.objective),
      level: 'daily',
      type: 'numeric',
      unit: 'TIA',
      target: targetVal,
      actual: 0,
      state: 'red',
      owner: 'Safety Team',
      description: krText || okr.objective.trim()
    };
  });

  // 8. Synchronized Project Matrix Metric Widgets for Daily Board
  const projectWidgets: MetricWidget[] = finalProjects.map((prj) => {
    const pts = prj.points || [];
    const totalProgress =
      pts.length > 0
        ? Math.round(pts.reduce((sum, p) => sum + (p.progressPercent || 0), 0) / pts.length)
        : 0;

    return {
      id: `w-prj-${prj.id}`,
      title: prj.name,
      pillar: 'Cost',
      level: 'daily',
      type: 'projectMatrix',
      state: totalProgress < 50 && totalProgress > 0 ? 'red' : 'green',
      projectId: prj.id,
      owner: prj.owner || 'Project Lead',
      description: prj.description || `Live synced project tracking for ${prj.name} (${prj.code}).`
    };
  });

  // Only include widgets derived from the newly updated JSON file (KPIs, OKRs, and Project Matrices)
  const allWidgets = [...kpiWidgets, ...okrWidgets, ...projectWidgets];

  // Record amber/red historical safety dates from the new JSON in history snapshots
  nonGreenEntries.forEach(([dateKey, info]) => {
    const dayNum = parseInt(dateKey.split('-')[2], 10);
    if (!Number.isNaN(dayNum) && dayNum >= 1 && dayNum <= 31) {
      history[dateKey] = {
        widgets: allWidgets,
        deviations: [],
        actionItems,
        safetyCross: { ...safetyCross, [dayNum]: normalizeSafetyColor(info.status) },
        safetyNotes: {
          ...safetyNotes,
          [dayNum]: `${dateKey}: ${formatSafetyEntryNote(info) || `Status flagged as ${info.status}`}`
        },
        employees: finalEmployees,
        timeBookings,
        projectMatrices: finalProjects,
        activeProjectId,
        stickyNotes
      };
    }
  });

  return {
    currentTeam: 'Epiroc Assembly & Rockdrill Operations',
    currentUserRole: baseState.currentUserRole || 'Team Lead',
    deviations: [],
    employees: finalEmployees,
    projectMatrices: finalProjects,
    activeProjectId,
    actionItems,
    timeBookings,
    safetyCross,
    safetyNotes,
    stickyNotes,
    widgets: allWidgets,
    history
  };
}
