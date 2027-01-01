import {
  AppState,
  MatrixPoint,
  MatrixSubPoint,
  ProjectTrackRecord,
  SyncConflict,
  SyncCollectionKey
} from '../types';
import { convertOperationalDataToAppState } from '../linkOperationalDataset';

export interface MergeSummary {
  added: number;
  updated: number;
  deleted: number;
  unchanged: number;
  conflicts: SyncConflict[];
}

export interface MergeResult {
  mergedState: AppState;
  summary: MergeSummary;
}

/**
 * Checks whether the browser exposes the File System Access API (Chrome / Edge).
 * Note: Inside cross-origin iframes this call can still throw SecurityError, which callers catch gracefully.
 */
export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as Record<string, unknown>).showOpenFilePicker === 'function';
}

function stableNormalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableNormalize);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort();
    for (const k of keys) {
      if (k === 'updatedAt') continue;
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) {
        out[k] = stableNormalize(v);
      }
    }
    return out;
  }
  return value;
}

function equalIgnoringUpdatedAt(a: unknown, b: unknown): boolean {
  return JSON.stringify(stableNormalize(a)) === JSON.stringify(stableNormalize(b));
}

function parseTime(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function makeTombstoneKey(collection: string, id: string): string {
  return `${collection}:${id}`;
}

function summarizeItem(collection: SyncCollectionKey, item: unknown): string {
  if (item === null || item === undefined) return 'Empty / Removed';
  if (typeof item === 'string') return item.slice(0, 120) || 'Empty note';
  const obj = item as Record<string, unknown>;
  switch (collection) {
    case 'widgets':
      return [
        obj.title,
        obj.actual !== undefined ? `Actual: ${obj.actual}` : '',
        obj.target !== undefined ? `Target: ${obj.target}` : '',
        obj.completionDate ? `Due: ${obj.completionDate}` : '',
        obj.state ? `Status: ${obj.state}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
    case 'actionItems':
      return [
        obj.title,
        obj.status ? `Status: ${obj.status}` : '',
        obj.priority ? `Priority: ${obj.priority}` : '',
        obj.owner ? `Owner: ${obj.owner}` : '',
        obj.dueDate ? `Due: ${obj.dueDate}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
    case 'deviations':
      return [
        obj.widgetTitle || obj.description,
        obj.isResolved ? 'Resolved' : 'Open',
        obj.rootCause ? `RC: ${String(obj.rootCause).slice(0, 40)}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
    case 'employees':
      return `${obj.name || 'Employee'} · ${obj.monthlyAvailableHours ?? 0}h/mo`;
    case 'timeBookings':
      return `${obj.taskTitle || 'Task'} · ${obj.date || ''} · ${obj.actualHours ?? 0}h / ${obj.plannedHours ?? 0}h`;
    case 'stickyNotes':
      return `${obj.title || 'Note'}: ${String(obj.content || '').slice(0, 60)}`;
    case 'projectMatrices':
      return `${obj.name || 'Project'} · ${obj.overallStatus || ''} · ${Array.isArray(obj.points) ? obj.points.length : 0} points`;
    case 'safetyCross':
      return `Status: ${String(item)}`;
    case 'safetyNotes':
      return String(item).slice(0, 100);
    default:
      return String(obj.title || obj.name || JSON.stringify(item).slice(0, 80));
  }
}

function getItemLabel(collection: SyncCollectionKey, itemId: string, a: unknown, b: unknown): string {
  const ref = ((a && typeof a === 'object' ? a : b) || {}) as Record<string, unknown>;
  if (collection === 'safetyCross') return `Safety Cross Day ${itemId}`;
  if (collection === 'safetyNotes') return `Safety Note Day ${itemId}`;
  if (typeof ref.title === 'string' && ref.title.trim()) return ref.title;
  if (typeof ref.widgetTitle === 'string' && ref.widgetTitle.trim()) return ref.widgetTitle;
  if (typeof ref.name === 'string' && ref.name.trim()) return ref.name;
  if (typeof ref.taskTitle === 'string' && ref.taskTitle.trim()) return ref.taskTitle;
  return `${collection} #${itemId}`;
}

function stampCollectionDiff<T extends { id: string; updatedAt?: string }>(
  prevList: T[] | undefined,
  nextList: T[] | undefined,
  collection: string,
  nowIso: string,
  deletedIds: Record<string, string>,
  hasChangedRef: { changed: boolean }
): T[] {
  const prevMap = new Map<string, T>();
  (prevList || []).forEach((item) => prevMap.set(item.id, item));

  const nextIds = new Set<string>();
  const stamped = (nextList || []).map((item) => {
    nextIds.add(item.id);
    const prevItem = prevMap.get(item.id);
    const delKey = makeTombstoneKey(collection, item.id);
    if (deletedIds[delKey]) {
      delete deletedIds[delKey];
    }
    if (!prevItem) {
      hasChangedRef.changed = true;
      return { ...item, updatedAt: item.updatedAt || nowIso };
    }
    if (!equalIgnoringUpdatedAt(prevItem, item)) {
      hasChangedRef.changed = true;
      return { ...item, updatedAt: nowIso };
    }
    return prevItem.updatedAt && !item.updatedAt ? { ...item, updatedAt: prevItem.updatedAt } : item;
  });

  prevMap.forEach((_item, id) => {
    if (!nextIds.has(id)) {
      hasChangedRef.changed = true;
      deletedIds[makeTombstoneKey(collection, id)] = nowIso;
    }
  });

  return stamped;
}

/**
 * Diffs prev vs next state and automatically attaches updatedAt timestamps, deletion tombstones,
 * and increments syncMeta.rev whenever any board data actually changes.
 */
export function stampChangedState(
  prev: AppState,
  next: AppState,
  author: string
): { state: AppState; didChange: boolean } {
  const nowIso = new Date().toISOString();
  const deletedIds: Record<string, string> = { ...(prev.deletedIds || {}), ...(next.deletedIds || {}) };
  const hasChangedRef = { changed: false };

  const widgets = stampCollectionDiff(prev.widgets, next.widgets, 'widgets', nowIso, deletedIds, hasChangedRef);
  const actionItems = stampCollectionDiff(prev.actionItems, next.actionItems, 'actionItems', nowIso, deletedIds, hasChangedRef);
  const deviations = stampCollectionDiff(prev.deviations, next.deviations, 'deviations', nowIso, deletedIds, hasChangedRef);
  const employees = stampCollectionDiff(prev.employees, next.employees, 'employees', nowIso, deletedIds, hasChangedRef);
  const timeBookings = stampCollectionDiff(prev.timeBookings, next.timeBookings, 'timeBookings', nowIso, deletedIds, hasChangedRef);
  const stickyNotes = stampCollectionDiff(prev.stickyNotes, next.stickyNotes, 'stickyNotes', nowIso, deletedIds, hasChangedRef);

  // Stamp project matrices including nested points and subPoints
  const prevProjectsMap = new Map<string, ProjectTrackRecord>();
  (prev.projectMatrices || []).forEach((p) => prevProjectsMap.set(p.id, p));
  const nextProjectIds = new Set<string>();

  const projectMatrices = (next.projectMatrices || []).map((prj) => {
    nextProjectIds.add(prj.id);
    const prevPrj = prevProjectsMap.get(prj.id);
    const delKey = makeTombstoneKey('projectMatrices', prj.id);
    if (deletedIds[delKey]) delete deletedIds[delKey];

    if (!prevPrj) {
      hasChangedRef.changed = true;
      return {
        ...prj,
        updatedAt: nowIso,
        points: (prj.points || []).map((pt) => ({
          ...pt,
          updatedAt: pt.updatedAt || nowIso,
          subPoints: (pt.subPoints || []).map((sp) => ({ ...sp, updatedAt: sp.updatedAt || nowIso }))
        }))
      };
    }

    const prevPtsMap = new Map<string, MatrixPoint>();
    (prevPrj.points || []).forEach((pt) => prevPtsMap.set(pt.id, pt));
    const nextPtIds = new Set<string>();
    let projectChanged = false;

    const points = (prj.points || []).map((pt) => {
      nextPtIds.add(pt.id);
      const prevPt = prevPtsMap.get(pt.id);
      const ptDelKey = makeTombstoneKey(`point:${prj.id}`, pt.id);
      if (deletedIds[ptDelKey]) delete deletedIds[ptDelKey];

      if (!prevPt) {
        projectChanged = true;
        return {
          ...pt,
          updatedAt: nowIso,
          subPoints: (pt.subPoints || []).map((sp) => ({ ...sp, updatedAt: sp.updatedAt || nowIso }))
        };
      }

      const prevSubMap = new Map<string, MatrixSubPoint>();
      (prevPt.subPoints || []).forEach((sp) => prevSubMap.set(sp.id, sp));
      const nextSubIds = new Set<string>();
      let ptSubChanged = false;

      const subPoints = (pt.subPoints || []).map((sp) => {
        nextSubIds.add(sp.id);
        const prevSp = prevSubMap.get(sp.id);
        const spDelKey = makeTombstoneKey(`subPoint:${prj.id}:${pt.id}`, sp.id);
        if (deletedIds[spDelKey]) delete deletedIds[spDelKey];
        if (!prevSp || !equalIgnoringUpdatedAt(prevSp, sp)) {
          ptSubChanged = true;
          return { ...sp, updatedAt: nowIso };
        }
        return prevSp.updatedAt && !sp.updatedAt ? { ...sp, updatedAt: prevSp.updatedAt } : sp;
      });

      prevSubMap.forEach((_sp, spId) => {
        if (!nextSubIds.has(spId)) {
          ptSubChanged = true;
          deletedIds[makeTombstoneKey(`subPoint:${prj.id}:${pt.id}`, spId)] = nowIso;
        }
      });

      const prevPtNoSubs = { ...prevPt, subPoints: [] };
      const nextPtNoSubs = { ...pt, subPoints: [] };
      if (ptSubChanged || !equalIgnoringUpdatedAt(prevPtNoSubs, nextPtNoSubs)) {
        projectChanged = true;
        return { ...pt, subPoints, updatedAt: nowIso };
      }
      return { ...pt, subPoints, updatedAt: pt.updatedAt || prevPt.updatedAt };
    });

    prevPtsMap.forEach((_pt, ptId) => {
      if (!nextPtIds.has(ptId)) {
        projectChanged = true;
        deletedIds[makeTombstoneKey(`point:${prj.id}`, ptId)] = nowIso;
      }
    });

    const prevPrjNoPts = { ...prevPrj, points: [] };
    const nextPrjNoPts = { ...prj, points: [] };
    if (projectChanged || !equalIgnoringUpdatedAt(prevPrjNoPts, nextPrjNoPts)) {
      hasChangedRef.changed = true;
      return { ...prj, points, updatedAt: nowIso };
    }
    return { ...prj, points, updatedAt: prj.updatedAt || prevPrj.updatedAt };
  });

  prevProjectsMap.forEach((_p, pId) => {
    if (!nextProjectIds.has(pId)) {
      hasChangedRef.changed = true;
      deletedIds[makeTombstoneKey('projectMatrices', pId)] = nowIso;
    }
  });

  // Safety cross day-level timestamps
  const safetyCrossUpdatedAt: Record<number, string> = { ...(prev.safetyCrossUpdatedAt || {}) };
  for (let d = 1; d <= 31; d++) {
    if ((prev.safetyCross || {})[d] !== (next.safetyCross || {})[d]) {
      safetyCrossUpdatedAt[d] = nowIso;
      hasChangedRef.changed = true;
    }
  }

  // Safety notes day-level timestamps
  const safetyNotesUpdatedAt: Record<number, string> = { ...(prev.safetyNotesUpdatedAt || {}) };
  const allNoteDays = new Set<number>([
    ...Object.keys(prev.safetyNotes || {}).map(Number),
    ...Object.keys(next.safetyNotes || {}).map(Number)
  ]);
  allNoteDays.forEach((d) => {
    if ((prev.safetyNotes || {})[d] !== (next.safetyNotes || {})[d]) {
      safetyNotesUpdatedAt[d] = nowIso;
      hasChangedRef.changed = true;
    }
  });

  // Check top-level metadata fields
  if (
    prev.currentTeam !== next.currentTeam ||
    !equalIgnoringUpdatedAt(prev.history, next.history)
  ) {
    hasChangedRef.changed = true;
  }

  const prevRev = prev.syncMeta?.rev || 1;
  const syncMeta = hasChangedRef.changed
    ? {
        rev: prevRev + 1,
        updatedAt: nowIso,
        updatedBy: author || prev.currentUserRole || 'Team Member',
        lastSyncedAt: prev.syncMeta?.lastSyncedAt
      }
    : prev.syncMeta || {
        rev: prevRev,
        updatedAt: nowIso,
        updatedBy: author || prev.currentUserRole || 'Team Member'
      };

  return {
    didChange: hasChangedRef.changed,
    state: {
      ...next,
      widgets,
      actionItems,
      deviations,
      employees,
      timeBookings,
      stickyNotes,
      projectMatrices,
      safetyCrossUpdatedAt,
      safetyNotesUpdatedAt,
      deletedIds,
      syncMeta
    }
  };
}

function mergeArrayById<T extends { id: string; updatedAt?: string }>(
  localList: T[] | undefined,
  incomingList: T[] | undefined,
  collection: SyncCollectionKey,
  tombstonePrefix: string,
  localDeleted: Record<string, string>,
  incomingDeleted: Record<string, string>,
  lastSyncedMs: number,
  summary: MergeSummary,
  projectId?: string
): T[] {
  const localMap = new Map<string, T>();
  const incomingMap = new Map<string, T>();
  const order: string[] = [];

  (localList || []).forEach((item) => {
    if (!localMap.has(item.id)) order.push(item.id);
    localMap.set(item.id, item);
  });
  (incomingList || []).forEach((item) => {
    if (!incomingMap.has(item.id) && !localMap.has(item.id)) order.push(item.id);
    incomingMap.set(item.id, item);
  });

  const merged: T[] = [];

  for (const id of order) {
    const loc = localMap.get(id);
    const inc = incomingMap.get(id);
    const delKey = makeTombstoneKey(tombstonePrefix, id);
    const locDelMs = parseTime(localDeleted[delKey]);
    const incDelMs = parseTime(incomingDeleted[delKey]);

    if (loc && !inc) {
      const locMs = parseTime(loc.updatedAt);
      if (incDelMs > 0 && incDelMs >= locMs) {
        summary.deleted++;
        continue;
      }
      merged.push(loc);
      continue;
    }

    if (!loc && inc) {
      const incMs = parseTime(inc.updatedAt);
      if (locDelMs > 0 && locDelMs >= incMs) {
        summary.unchanged++;
        continue;
      }
      summary.added++;
      merged.push(inc);
      continue;
    }

    if (loc && inc) {
      if (equalIgnoringUpdatedAt(loc, inc)) {
        summary.unchanged++;
        const newer = parseTime(inc.updatedAt) > parseTime(loc.updatedAt) ? inc : loc;
        merged.push(newer);
        continue;
      }

      const locMs = parseTime(loc.updatedAt);
      const incMs = parseTime(inc.updatedAt);
      const bothEditedSinceSync =
        lastSyncedMs > 0 && locMs > lastSyncedMs && incMs > lastSyncedMs;

      if (bothEditedSinceSync || (locMs === 0 && incMs === 0)) {
        summary.conflicts.push({
          id: `cnf-${collection}-${projectId || 'root'}-${id}`,
          collection,
          itemId: id,
          projectId,
          title: getItemLabel(collection, id, loc, inc),
          localSummary: summarizeItem(collection, loc),
          incomingSummary: summarizeItem(collection, inc),
          localValue: loc,
          incomingValue: inc,
          localUpdatedAt: loc.updatedAt,
          incomingUpdatedAt: inc.updatedAt
        });
        // Default safely to the newer timestamp (or local on tie) until the user chooses otherwise
        merged.push(incMs > locMs ? inc : loc);
      } else if (incMs > locMs) {
        summary.updated++;
        merged.push(inc);
      } else {
        merged.push(loc);
      }
    }
  }

  return merged;
}

/**
 * Smart multi-user merge of two AppState JSON objects.
 * Preserves non-conflicting additions/edits from BOTH people, honors deletions via tombstones,
 * recursively merges nested project points & sub-points, and surfaces true same-item conflicts.
 */
export function mergeAppStates(
  local: AppState,
  incoming: AppState,
  author: string
): MergeResult {
  const summary: MergeSummary = {
    added: 0,
    updated: 0,
    deleted: 0,
    unchanged: 0,
    conflicts: []
  };

  const localDeleted = local.deletedIds || {};
  const incomingDeleted = incoming.deletedIds || {};
  const lastSyncedMs = parseTime(local.syncMeta?.lastSyncedAt);

  const widgets = mergeArrayById(
    local.widgets,
    incoming.widgets,
    'widgets',
    'widgets',
    localDeleted,
    incomingDeleted,
    lastSyncedMs,
    summary
  );

  const actionItems = mergeArrayById(
    local.actionItems,
    incoming.actionItems,
    'actionItems',
    'actionItems',
    localDeleted,
    incomingDeleted,
    lastSyncedMs,
    summary
  );

  const deviations = mergeArrayById(
    local.deviations,
    incoming.deviations,
    'deviations',
    'deviations',
    localDeleted,
    incomingDeleted,
    lastSyncedMs,
    summary
  );

  const employees = mergeArrayById(
    local.employees,
    incoming.employees,
    'employees',
    'employees',
    localDeleted,
    incomingDeleted,
    lastSyncedMs,
    summary
  );

  const timeBookings = mergeArrayById(
    local.timeBookings,
    incoming.timeBookings,
    'timeBookings',
    'timeBookings',
    localDeleted,
    incomingDeleted,
    lastSyncedMs,
    summary
  );

  const stickyNotes = mergeArrayById(
    local.stickyNotes,
    incoming.stickyNotes,
    'stickyNotes',
    'stickyNotes',
    localDeleted,
    incomingDeleted,
    lastSyncedMs,
    summary
  );

  // Merge projectMatrices recursively (project -> points -> subPoints)
  const localPrjMap = new Map<string, ProjectTrackRecord>();
  const incPrjMap = new Map<string, ProjectTrackRecord>();
  const prjOrder: string[] = [];

  (local.projectMatrices || []).forEach((p) => {
    prjOrder.push(p.id);
    localPrjMap.set(p.id, p);
  });
  (incoming.projectMatrices || []).forEach((p) => {
    if (!localPrjMap.has(p.id)) prjOrder.push(p.id);
    incPrjMap.set(p.id, p);
  });

  const projectMatrices: ProjectTrackRecord[] = [];
  for (const pId of prjOrder) {
    const locP = localPrjMap.get(pId);
    const incP = incPrjMap.get(pId);
    const delKey = makeTombstoneKey('projectMatrices', pId);
    const locDelMs = parseTime(localDeleted[delKey]);
    const incDelMs = parseTime(incomingDeleted[delKey]);

    if (locP && !incP) {
      if (incDelMs > 0 && incDelMs >= parseTime(locP.updatedAt)) {
        summary.deleted++;
        continue;
      }
      projectMatrices.push(locP);
      continue;
    }

    if (!locP && incP) {
      if (locDelMs > 0 && locDelMs >= parseTime(incP.updatedAt)) {
        summary.unchanged++;
        continue;
      }
      summary.added++;
      projectMatrices.push(incP);
      continue;
    }

    if (locP && incP) {
      // Merge points inside the same project so two people editing different points keep both!
      const mergedPtsRaw = mergeArrayById(
        locP.points,
        incP.points,
        'projectMatrices',
        `point:${pId}`,
        localDeleted,
        incomingDeleted,
        lastSyncedMs,
        summary,
        pId
      );

      // For points present in both, merge their subPoints cleanly too
      const locPtMap = new Map<string, MatrixPoint>();
      (locP.points || []).forEach((pt) => locPtMap.set(pt.id, pt));
      const incPtMap = new Map<string, MatrixPoint>();
      (incP.points || []).forEach((pt) => incPtMap.set(pt.id, pt));

      const mergedPoints = mergedPtsRaw.map((pt) => {
        const lPt = locPtMap.get(pt.id);
        const iPt = incPtMap.get(pt.id);
        if (!lPt || !iPt) return pt;
        const subSummary: MergeSummary = { added: 0, updated: 0, deleted: 0, unchanged: 0, conflicts: [] };
        const mergedSubs = mergeArrayById(
          lPt.subPoints,
          iPt.subPoints,
          'projectMatrices',
          `subPoint:${pId}:${pt.id}`,
          localDeleted,
          incomingDeleted,
          lastSyncedMs,
          subSummary,
          pId
        );
        // Remove spurious point-level conflict if only subPoints differed
        if (subSummary.added > 0 || subSummary.updated > 0 || subSummary.deleted > 0) {
          const lNoSub = { ...lPt, subPoints: [] };
          const iNoSub = { ...iPt, subPoints: [] };
          if (equalIgnoringUpdatedAt(lNoSub, iNoSub)) {
            summary.conflicts = summary.conflicts.filter((c) => !(c.projectId === pId && c.itemId === pt.id));
            summary.added += subSummary.added;
            summary.updated += subSummary.updated;
            summary.deleted += subSummary.deleted;
          }
        }
        return { ...pt, subPoints: mergedSubs };
      });

      const baseProject = parseTime(incP.updatedAt) > parseTime(locP.updatedAt) ? incP : locP;
      const customCategories = Array.from(
        new Set([...(locP.customCategories || []), ...(incP.customCategories || [])])
      );
      projectMatrices.push({
        ...baseProject,
        customCategories,
        points: mergedPoints
      });
    }
  }

  // Merge safety cross day by day
  const safetyCross: AppState['safetyCross'] = { ...(local.safetyCross || {}) };
  const safetyCrossUpdatedAt: Record<number, string> = { ...(local.safetyCrossUpdatedAt || {}) };
  for (let d = 1; d <= 31; d++) {
    const locVal = (local.safetyCross || {})[d];
    const incVal = (incoming.safetyCross || {})[d];
    if (incVal === undefined || incVal === locVal) continue;
    const locMs = parseTime((local.safetyCrossUpdatedAt || {})[d]);
    const incMs = parseTime((incoming.safetyCrossUpdatedAt || {})[d]);
    if (locVal === undefined || locVal === 'none' || incMs > locMs) {
      safetyCross[d] = incVal;
      safetyCrossUpdatedAt[d] = (incoming.safetyCrossUpdatedAt || {})[d] || new Date().toISOString();
      summary.updated++;
    } else if (lastSyncedMs > 0 && locMs > lastSyncedMs && incMs > lastSyncedMs) {
      summary.conflicts.push({
        id: `cnf-safetyCross-${d}`,
        collection: 'safetyCross',
        itemId: String(d),
        title: `Safety Cross — Day ${d}`,
        localSummary: `Local: ${locVal}`,
        incomingSummary: `Incoming: ${incVal}`,
        localValue: locVal,
        incomingValue: incVal,
        localUpdatedAt: (local.safetyCrossUpdatedAt || {})[d],
        incomingUpdatedAt: (incoming.safetyCrossUpdatedAt || {})[d]
      });
    }
  }

  // Merge safety notes day by day
  const safetyNotes: Record<number, string> = { ...(local.safetyNotes || {}) };
  const safetyNotesUpdatedAt: Record<number, string> = { ...(local.safetyNotesUpdatedAt || {}) };
  const noteDays = new Set<number>([
    ...Object.keys(local.safetyNotes || {}).map(Number),
    ...Object.keys(incoming.safetyNotes || {}).map(Number)
  ]);
  noteDays.forEach((d) => {
    const locNote = (local.safetyNotes || {})[d];
    const incNote = (incoming.safetyNotes || {})[d];
    if (incNote === undefined || incNote === locNote) return;
    const locMs = parseTime((local.safetyNotesUpdatedAt || {})[d]);
    const incMs = parseTime((incoming.safetyNotesUpdatedAt || {})[d]);
    if (!locNote || incMs > locMs) {
      safetyNotes[d] = incNote;
      safetyNotesUpdatedAt[d] = (incoming.safetyNotesUpdatedAt || {})[d] || new Date().toISOString();
      summary.updated++;
    } else if (lastSyncedMs > 0 && locMs > lastSyncedMs && incMs > lastSyncedMs) {
      summary.conflicts.push({
        id: `cnf-safetyNotes-${d}`,
        collection: 'safetyNotes',
        itemId: String(d),
        title: `Safety Note — Day ${d}`,
        localSummary: locNote.slice(0, 120),
        incomingSummary: incNote.slice(0, 120),
        localValue: locNote,
        incomingValue: incNote,
        localUpdatedAt: (local.safetyNotesUpdatedAt || {})[d],
        incomingUpdatedAt: (incoming.safetyNotesUpdatedAt || {})[d]
      });
    }
  });

  // Merge history snapshots by date key
  const history = { ...(incoming.history || {}), ...(local.history || {}) };

  // Merge tombstones keeping the newest deletion timestamp per ID
  const deletedIds: Record<string, string> = { ...localDeleted };
  Object.entries(incomingDeleted).forEach(([k, ts]) => {
    if (!deletedIds[k] || parseTime(ts) > parseTime(deletedIds[k])) {
      deletedIds[k] = ts;
    }
  });

  const nowIso = new Date().toISOString();
  const nextRev = Math.max(local.syncMeta?.rev || 0, incoming.syncMeta?.rev || 0) + 1;

  const activeProjectId =
    projectMatrices.some((p) => p.id === local.activeProjectId)
      ? local.activeProjectId
      : projectMatrices[0]?.id;

  return {
    summary,
    mergedState: {
      ...local,
      widgets,
      actionItems,
      deviations,
      employees,
      timeBookings,
      stickyNotes,
      projectMatrices,
      activeProjectId,
      safetyCross,
      safetyCrossUpdatedAt,
      safetyNotes,
      safetyNotesUpdatedAt,
      history,
      deletedIds,
      syncMeta: {
        rev: nextRev,
        updatedAt: nowIso,
        updatedBy: author || local.currentUserRole || 'Team Member',
        lastSyncedAt: nowIso
      }
    }
  };
}

/**
 * Applies a conflict resolution choice ('local' or 'incoming') cleanly to the current AppState.
 */
export function resolveConflictChoice(
  state: AppState,
  conflict: SyncConflict,
  choice: 'local' | 'incoming',
  author: string
): AppState {
  const chosen = choice === 'incoming' ? conflict.incomingValue : conflict.localValue;
  const nowIso = new Date().toISOString();

  const replaceInArray = <T extends { id: string; updatedAt?: string }>(list: T[] | undefined): T[] => {
    const arr = list || [];
    const typed = { ...(chosen as T), updatedAt: nowIso };
    const idx = arr.findIndex((i) => i.id === conflict.itemId);
    if (idx === -1) return [typed, ...arr];
    const next = [...arr];
    next[idx] = typed;
    return next;
  };

  let nextState: AppState = { ...state };
  switch (conflict.collection) {
    case 'widgets':
      nextState.widgets = replaceInArray(state.widgets);
      break;
    case 'actionItems':
      nextState.actionItems = replaceInArray(state.actionItems);
      break;
    case 'deviations':
      nextState.deviations = replaceInArray(state.deviations);
      break;
    case 'employees':
      nextState.employees = replaceInArray(state.employees);
      break;
    case 'timeBookings':
      nextState.timeBookings = replaceInArray(state.timeBookings);
      break;
    case 'stickyNotes':
      nextState.stickyNotes = replaceInArray(state.stickyNotes);
      break;
    case 'projectMatrices':
      if (conflict.projectId) {
        nextState.projectMatrices = (state.projectMatrices || []).map((prj) => {
          if (prj.id !== conflict.projectId) return prj;
          return {
            ...prj,
            updatedAt: nowIso,
            points: replaceInArray(prj.points)
          };
        });
      }
      break;
    case 'safetyCross': {
      const day = Number(conflict.itemId);
      nextState.safetyCross = { ...state.safetyCross, [day]: chosen as 'green' | 'red' | 'amber' | 'none' };
      nextState.safetyCrossUpdatedAt = { ...(state.safetyCrossUpdatedAt || {}), [day]: nowIso };
      break;
    }
    case 'safetyNotes': {
      const day = Number(conflict.itemId);
      nextState.safetyNotes = { ...(state.safetyNotes || {}), [day]: String(chosen || '') };
      nextState.safetyNotesUpdatedAt = { ...(state.safetyNotesUpdatedAt || {}), [day]: nowIso };
      break;
    }
  }

  nextState.syncMeta = {
    rev: (state.syncMeta?.rev || 0) + 1,
    updatedAt: nowIso,
    updatedBy: author || state.currentUserRole || 'Team Member',
    lastSyncedAt: nowIso
  };
  return nextState;
}

/**
 * Parses either a current Pulse Board AppState JSON or a legacy v5.x JSON backup.
 */
export function parseIncomingBoardJson(jsonString: string, baseState: AppState): AppState | null {
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object') return null;
    if ('widgets' in parsed && ('deviations' in parsed || 'actionItems' in parsed)) {
      return parsed as AppState;
    }
    if ('tasks' in parsed || 'projects' in parsed || 'version' in parsed) {
      return convertOperationalDataToAppState(parsed, baseState);
    }
  } catch (e) {
    console.error('Failed to parse incoming JSON:', e);
  }
  return null;
}

export function buildExportPayload(state: AppState, author: string): AppState {
  const nowIso = new Date().toISOString();
  return {
    ...state,
    syncMeta: {
      rev: state.syncMeta?.rev || 1,
      updatedAt: nowIso,
      updatedBy: author || state.currentUserRole || 'Team Member',
      lastSyncedAt: nowIso
    }
  };
}
