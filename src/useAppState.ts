import { useState, useEffect } from 'react';
import { 
  AppState, MetricWidget, Deviation, ActionItem, Pillar, PulseLevel, 
  ProjectTrackRecord, MatrixPoint, MatrixSubPoint, MatrixItemStatus,
  Attachment, StickyNote
} from './types';
import { INITIAL_STATE, INITIAL_PROJECT_MATRICES, INITIAL_STICKY_NOTES } from './seedData';
import { convertOperationalDataToAppState } from './linkOperationalDataset';

const LOCAL_STORAGE_KEY = 'daily_pulse_huddleboards_state_v1';
const TRANSFERRED_DATASET_KEY = 'daily_pulse_transferred_dataset_version';
const CURRENT_DATASET_VERSION = '448336d1_v2';

const generateId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

/**
 * Returns today's local date in YYYY-MM-DD format.
 */
export function getLocalTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns true when a widget has an active completion date strictly before today.
 */
export function isWidgetCompletionOverdue(widget: Pick<MetricWidget, 'completionDate'>): boolean {
  if (!widget.completionDate) return false;
  return widget.completionDate < getLocalTodayDateStr();
}

/**
 * Computes green/red target state consistently across widget creation, updates, completion-date checks, and Excel sync.
 */
export function computeMetricState(
  widget: Pick<MetricWidget, 'id' | 'title' | 'pillar' | 'type' | 'actual' | 'target' | 'state' | 'completionDate'>
): 'green' | 'red' {
  if (isWidgetCompletionOverdue(widget)) {
    return 'red';
  }
  if (widget.actual === undefined || widget.target === undefined) {
    return widget.state || 'green';
  }
  const actual = widget.actual;
  const target = widget.target;
  const lowerKey = `${widget.id} ${widget.title}`.toLowerCase();
  const isLowerBetter =
    ((widget.pillar === 'Safety' || widget.pillar === 'Quality') && (widget.type === 'numeric' || widget.type === 'chart')) ||
    lowerKey.includes('downtime') ||
    lowerKey.includes('overtime') ||
    lowerKey.includes('scrap') ||
    lowerKey.includes('defect') ||
    lowerKey.includes('hazard') ||
    lowerKey.includes('energy') ||
    lowerKey.includes('emission') ||
    lowerKey.includes('risk');

  return (isLowerBetter ? actual <= target : actual >= target) ? 'green' : 'red';
}

export function useAppState() {
  const [state, setState] = useState<AppState>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          // Automated Self-Healing: Deduplicate any legacy duplicate keys in deviations
          if (Array.isArray(parsed.deviations)) {
            const seen = new Set();
            parsed.deviations = parsed.deviations.filter((d: any) => {
              if (!d || !d.id || seen.has(d.id)) {
                return false;
              }
              seen.add(d.id);
              return true;
            });
          }
          // Deduplicate any legacy widgets duplicates and filter out preset weekly/monthly widgets
          if (Array.isArray(parsed.widgets)) {
            const seen = new Set();
            parsed.widgets = parsed.widgets.filter((w: any) => {
              if (!w || !w.id || seen.has(w.id)) {
                return false;
              }
              // If it's a weekly or monthly widget, only allow custom created ones
              if ((w.level === 'weekly' || w.level === 'monthly') && !w.id.includes('custom-')) {
                return false;
              }
              seen.add(w.id);
              return true;
            }).map((w: any) => {
              if (w.completionDate && !w.originalCompletionDate) {
                w = { ...w, originalCompletionDate: w.completionDate };
              }
              if (isWidgetCompletionOverdue(w)) {
                w = { ...w, state: 'red' };
              }
              return w;
            });
          }
          // Deduplicate any legacy action item duplicates
          if (Array.isArray(parsed.actionItems)) {
            const seen = new Set();
            parsed.actionItems = parsed.actionItems.filter((a: any) => {
              if (!a || !a.id || seen.has(a.id)) {
                return false;
              }
              seen.add(a.id);
              return true;
            });
          }
          // Ensure projectMatrices are populated if missing in legacy localStorage
          if (!parsed.projectMatrices || !Array.isArray(parsed.projectMatrices) || parsed.projectMatrices.length === 0) {
            parsed.projectMatrices = INITIAL_PROJECT_MATRICES;
            parsed.activeProjectId = 'prj-1';
          }
          if (!parsed.activeProjectId && parsed.projectMatrices.length > 0) {
            parsed.activeProjectId = parsed.projectMatrices[0].id;
          }
          if (!parsed.stickyNotes || !Array.isArray(parsed.stickyNotes)) {
            parsed.stickyNotes = INITIAL_STICKY_NOTES;
          }
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load state from localStorage', e);
    }
    return INITIAL_STATE;
  });

  // Save to local storage whenever state changes
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Failed to save state to localStorage', e);
    }
  }, [state]);

  // Perform a safe one-time transfer of the newly converted attached dataset (448336d1)
  // so the updated Pulse Board immediately displays the transferred data without overwriting future edits.
  const [transferNotice, setTransferNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(TRANSFERRED_DATASET_KEY) === CURRENT_DATASET_VERSION) {
        return;
      }
    } catch {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/converted_daily_pulse_new_format.json');
        if (!res.ok) return;
        const converted = await res.json();
        if (!cancelled && converted && Array.isArray(converted.widgets) && Array.isArray(converted.projectMatrices)) {
          setState(converted);
          localStorage.setItem(TRANSFERRED_DATASET_KEY, CURRENT_DATASET_VERSION);
          setTransferNotice('Cleaned & transferred latest JSON (13 projects, 12 team members, 120 actions, 21 widgets, 336 bookings).');
        }
      } catch (e) {
        console.error('Failed to auto-transfer converted dataset:', e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setTeam = (teamName: string) => {
    setState((prev) => ({ ...prev, currentTeam: teamName }));
  };

  const setRole = (roleName: string) => {
    setState((prev) => ({ ...prev, currentUserRole: roleName }));
  };

  const updateWidgetValue = (id: string, updates: Partial<MetricWidget>) => {
    setState((prev) => {
      let updatedWidgets = prev.widgets.map((w): MetricWidget => {
        if (w.id === id) {
          const nextWidget: MetricWidget = { ...w, ...updates };

          // Preserve original completion date forever and record revisions when changed
          if (updates.completionDate !== undefined) {
            const incomingDate = updates.completionDate.trim();
            nextWidget.completionDate = incomingDate || undefined;

            if (w.originalCompletionDate) {
              nextWidget.originalCompletionDate = w.originalCompletionDate;
            } else if (w.completionDate) {
              nextWidget.originalCompletionDate = w.completionDate;
            } else if (incomingDate) {
              nextWidget.originalCompletionDate = incomingDate;
            }

            if (w.completionDate && incomingDate && incomingDate !== w.completionDate) {
              const incomingRevisions = updates.completionDateRevisions;
              const existingRevisions = w.completionDateRevisions || [];
              if (!incomingRevisions || incomingRevisions.length <= existingRevisions.length) {
                nextWidget.completionDateRevisions = [
                  ...existingRevisions,
                  {
                    previousDate: w.completionDate,
                    date: incomingDate,
                    revisedAt: getLocalTodayDateStr()
                  }
                ];
              }
            }
          } else if (w.originalCompletionDate) {
            nextWidget.originalCompletionDate = w.originalCompletionDate;
          }

          // Automatic state check whenever actual, target, or completionDate changes
          if (
            updates.state === undefined &&
            (updates.actual !== undefined ||
              updates.target !== undefined ||
              updates.completionDate !== undefined)
          ) {
            nextWidget.state = computeMetricState(nextWidget);
          } else if (isWidgetCompletionOverdue(nextWidget)) {
            nextWidget.state = 'red';
          }
          return nextWidget;
        }
        return w;
      });

      let nextProjectMatrices = prev.projectMatrices || [];
      const updatedWidget = updatedWidgets.find(w => w.id === id);
      if (updatedWidget && updatedWidget.projectId && updates.title !== undefined) {
        nextProjectMatrices = nextProjectMatrices.map(p => p.id === updatedWidget.projectId ? { ...p, name: updates.title! } : p);
      }

      // Synchronize linked widgets (two-way alignment)
      const sourceWidget = updatedWidgets.find(w => w.id === id);
      if (sourceWidget) {
        for (let i = 0; i < updatedWidgets.length; i++) {
          const w = updatedWidgets[i];
          if (w.linkedWidgetId === id) {
            updatedWidgets[i] = {
              ...w,
              actual: sourceWidget.actual !== undefined ? sourceWidget.actual : w.actual,
              target: sourceWidget.target !== undefined ? sourceWidget.target : w.target,
              value: sourceWidget.value !== undefined ? sourceWidget.value : w.value,
              state: sourceWidget.state,
              checklist: sourceWidget.checklist ? [...sourceWidget.checklist] : w.checklist,
              dataPoints: sourceWidget.dataPoints ? [...sourceWidget.dataPoints] : w.dataPoints,
              milestones: sourceWidget.milestones ? [...sourceWidget.milestones] : w.milestones,
            };
          } else if (id === w.id && w.linkedWidgetId) {
            const parentWidget = updatedWidgets.find(p => p.id === w.linkedWidgetId);
            if (parentWidget) {
              const parentIdx = updatedWidgets.findIndex(p => p.id === w.linkedWidgetId);
              if (parentIdx !== -1) {
                updatedWidgets[parentIdx] = {
                  ...parentWidget,
                  actual: w.actual !== undefined ? w.actual : parentWidget.actual,
                  target: w.target !== undefined ? w.target : parentWidget.target,
                  value: w.value !== undefined ? w.value : parentWidget.value,
                  state: w.state,
                  checklist: w.checklist ? [...w.checklist] : parentWidget.checklist,
                  dataPoints: w.dataPoints ? [...w.dataPoints] : parentWidget.dataPoints,
                  milestones: w.milestones ? [...w.milestones] : parentWidget.milestones,
                };
              }
            }
          }
        }
      }

      return {
        ...prev,
        widgets: updatedWidgets,
        projectMatrices: nextProjectMatrices
      };
    });
  };

  const toggleChecklistItem = (widgetId: string, itemId: string) => {
    setState((prev) => {
      const updatedWidgets = prev.widgets.map((w): MetricWidget => {
        if (w.id === widgetId && w.checklist) {
          const nextChecklist = w.checklist.map((item) => {
            if (item.id === itemId) {
              return { ...item, checked: !item.checked };
            }
            return item;
          });
          
          // If all items are checked and not overdue, state is green, else red
          const allChecked = nextChecklist.every((item) => item.checked);
          return {
            ...w,
            checklist: nextChecklist,
            state: allChecked && !isWidgetCompletionOverdue(w) ? 'green' : 'red'
          };
        }
        return w;
      });

      return {
        ...prev,
        widgets: updatedWidgets
      };
    });
  };

  const updateSafetyCross = (dayIndex: number, status: 'green' | 'red' | 'amber' | 'none') => {
    setState((prev) => ({
      ...prev,
      safetyCross: {
        ...prev.safetyCross,
        [dayIndex]: status
      }
    }));
  };

  const addWidget = (newWidget: Omit<MetricWidget, 'id' | 'state'>) => {
    setState((prev) => {
      const id = generateId('custom');
      const baseCompletionDate = newWidget.completionDate?.trim() || undefined;
      const widgetWithDates: Omit<MetricWidget, 'id' | 'state'> = {
        ...newWidget,
        completionDate: baseCompletionDate,
        originalCompletionDate: newWidget.originalCompletionDate || baseCompletionDate,
        completionDateRevisions: newWidget.completionDateRevisions || []
      };
      const initialState = computeMetricState({ ...widgetWithDates, id, state: 'green' });
      const widget: MetricWidget = {
        ...widgetWithDates,
        id,
        state: initialState
      };
      return {
        ...prev,
        widgets: [...prev.widgets, widget]
      };
    });
  };

  const deleteWidget = (id: string) => {
    setState((prev) => ({
      ...prev,
      widgets: prev.widgets.filter((w) => w.id !== id)
    }));
  };

  const addDeviation = (deviation: Omit<Deviation, 'id' | 'isResolved'>) => {
    setState((prev) => {
      const newDev: Deviation = {
        ...deviation,
        id: generateId('dev'),
        isResolved: false
      };
      return {
        ...prev,
        deviations: [newDev, ...prev.deviations]
      };
    });
  };

  const addMetricToWeeklyAnalysis = (widgetId: string) => {
    setState((prev) => {
      const widget = prev.widgets.find((w) => w.id === widgetId);
      if (!widget) return prev;

      // Check if an unresolved deviation already exists for this widget
      const hasExisting = prev.deviations.some(
        (d) => d.widgetId === widgetId && !d.isResolved
      );
      if (hasExisting) {
        return prev;
      }

      const devId = generateId('dev');
      const actualDisplay = widget.actual !== undefined ? widget.actual : (widget.value !== undefined ? widget.value : 'deviation');
      const targetDisplay = widget.target !== undefined ? widget.target : 'target';

      const newDev: Deviation = {
        id: devId,
        widgetId: widget.id,
        widgetTitle: widget.title,
        pillar: widget.pillar,
        level: 'weekly',
        date: new Date().toISOString().split('T')[0],
        description: `Deviation flagged: "${widget.title}" is outside target threshold (${actualDisplay} vs target ${targetDisplay}). Escalated to Weekly Stand-up for root cause analysis.`,
        fiveWhys: [
          `Why did "${widget.title}" deviate from target? (Level 1 Root Cause)`,
          'Why? (Level 2 Root Cause)',
          'Why? (Level 3 Root Cause)',
          'Why? (Level 4 Root Cause)',
          'Why? (Root cause driver established)'
        ],
        rootCause: 'Root cause analysis in progress...',
        isResolved: false
      };

      return {
        ...prev,
        deviations: [newDev, ...prev.deviations]
      };
    });
  };

  const removeMetricFromWeeklyAnalysis = (widgetId: string) => {
    setState((prev) => ({
      ...prev,
      deviations: prev.deviations.filter((d) => !(d.widgetId === widgetId && !d.isResolved))
    }));
  };

  const updateDeviation = (id: string, updates: Partial<Deviation>) => {
    setState((prev) => ({
      ...prev,
      deviations: prev.deviations.map((d) => {
        if (d.id === id) {
          const updated = { ...d, ...updates };
          // If a deviation is resolved, check if we should resolve any linked action item or widget
          return updated;
        }
        return d;
      })
    }));
  };

  const deleteDeviation = (id: string) => {
    setState((prev) => ({
      ...prev,
      deviations: prev.deviations.filter((d) => d.id !== id)
    }));
  };

  const computeNextRecurrenceDate = (currentDueDate: string | undefined, recurrence: ActionItem['recurrence']): string => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const parsedDue = currentDueDate ? new Date(`${currentDueDate}T00:00:00`) : new Date(today);
    const base = Number.isNaN(parsedDue.getTime()) || parsedDue < today ? new Date(today) : parsedDue;

    switch (recurrence) {
      case 'daily':
        base.setDate(base.getDate() + 1);
        break;
      case 'weekly':
        base.setDate(base.getDate() + 7);
        break;
      case 'biweekly':
        base.setDate(base.getDate() + 14);
        break;
      case 'monthly':
        base.setMonth(base.getMonth() + 1);
        break;
      case 'quarterly':
        base.setMonth(base.getMonth() + 3);
        break;
      default:
        base.setDate(base.getDate() + 7);
        break;
    }
    return base.toISOString().split('T')[0];
  };

  const addActionItem = (action: Omit<ActionItem, 'id'>) => {
    const newId = generateId('act');
    const recurrence = action.recurrence && action.recurrence !== 'none'
      ? action.recurrence
      : (action.isRepetitive ? 'weekly' : 'none');
    const isRepetitive = recurrence !== 'none';

    setState((prev) => {
      const newAction: ActionItem = {
        ...action,
        id: newId,
        recurrence,
        isRepetitive,
        completedCount: action.completedCount ?? 0
      };

      // If linked to a deviation, update the deviation's actionItemId
      let updatedDeviations = [...prev.deviations];
      if (action.deviationId) {
        updatedDeviations = prev.deviations.map((dev) => {
          if (dev.id === action.deviationId) {
            return { ...dev, actionItemId: newId };
          }
          return dev;
        });
      }

      return {
        ...prev,
        actionItems: [newAction, ...prev.actionItems],
        deviations: updatedDeviations
      };
    });
  };

  const updateActionItem = (id: string, updates: Partial<ActionItem>) => {
    setState((prev) => {
      const updatedActions = prev.actionItems.map((item) => {
        if (item.id === id) {
          const next = { ...item, ...updates };
          if (updates.recurrence !== undefined) {
            next.isRepetitive = updates.recurrence !== 'none';
          } else if (updates.isRepetitive !== undefined) {
            next.recurrence = updates.isRepetitive
              ? (next.recurrence && next.recurrence !== 'none' ? next.recurrence : 'weekly')
              : 'none';
          }
          return next;
        }
        return item;
      });

      // If an action item linked to a deviation is resolved, auto-resolve the deviation too
      let updatedDeviations = [...prev.deviations];
      const targetAction = updatedActions.find((a) => a.id === id);
      if (targetAction && targetAction.status === 'resolved' && targetAction.deviationId) {
        updatedDeviations = prev.deviations.map((dev) => {
          if (dev.id === targetAction.deviationId) {
            return { ...dev, isResolved: true };
          }
          return dev;
        });
      }

      return {
        ...prev,
        actionItems: updatedActions,
        deviations: updatedDeviations
      };
    });
  };

  const rollRepetitiveActionCycle = (id: string) => {
    const todayStr = new Date().toISOString().split('T')[0];
    setState((prev) => ({
      ...prev,
      actionItems: prev.actionItems.map((item) => {
        if (item.id !== id) return item;
        const freq = item.recurrence && item.recurrence !== 'none' ? item.recurrence : 'weekly';
        return {
          ...item,
          isRepetitive: true,
          recurrence: freq,
          status: 'open',
          lastCompletedDate: todayStr,
          completedCount: (item.completedCount || 0) + 1,
          dueDate: computeNextRecurrenceDate(item.dueDate, freq)
        };
      })
    }));
  };

  const deleteActionItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      actionItems: prev.actionItems.filter((item) => item.id !== id),
      // Clean up pointer in deviations
      deviations: prev.deviations.map((dev) => {
        if (dev.actionItemId === id) {
          return { ...dev, actionItemId: undefined };
        }
        return dev;
      })
    }));
  };

  const exportBackup = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(state, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    
    const formattedDate = new Date().toISOString().split('T')[0];
    downloadAnchor.setAttribute('download', `daily_pulse_huddleboards_backup_${formattedDate}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const importBackup = (jsonString: string): boolean => {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed && typeof parsed === 'object') {
        if ('widgets' in parsed && 'deviations' in parsed) {
          setState(parsed);
          return true;
        } else if ('tasks' in parsed || 'projects' in parsed || 'version' in parsed) {
          setState((prev) => convertOperationalDataToAppState(parsed, prev));
          return true;
        }
      }
    } catch (e) {
      console.error('Error parsing backup JSON file', e);
    }
    return false;
  };

  const loadLinkedOperationsFile = async (): Promise<boolean> => {
    try {
      let res = await fetch('/converted_daily_pulse_new_format.json');
      if (!res.ok) {
        res = await fetch('/assets/aistudio/File_to_link_448336d1.json');
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rawData = await res.json();
      if ('widgets' in rawData && 'projectMatrices' in rawData) {
        setState(rawData);
      } else {
        setState((prev) => convertOperationalDataToAppState(rawData, prev));
      }
      try {
        localStorage.setItem(TRANSFERRED_DATASET_KEY, CURRENT_DATASET_VERSION);
      } catch {
        // ignore storage errors
      }
      return true;
    } catch (e) {
      console.error('Error loading linked operations file:', e);
      return false;
    }
  };

  const updateSafetyNote = (dayIndex: number, note: string) => {
    setState((prev) => ({
      ...prev,
      safetyNotes: {
        ...(prev.safetyNotes || {}),
        [dayIndex]: note
      }
    }));
  };

  const addEmployee = (name: string, monthlyAvailableHours: number) => {
    setState((prev) => {
      const newEmp = {
        id: generateId('emp'),
        name,
        monthlyAvailableHours
      };
      const currentList = prev.employees || [];
      return {
        ...prev,
        employees: [...currentList, newEmp]
      };
    });
  };

  const updateEmployee = (id: string, updates: { name?: string; monthlyAvailableHours?: number }) => {
    setState((prev) => {
      const currentList = prev.employees || [];
      return {
        ...prev,
        employees: currentList.map((emp) => emp.id === id ? { ...emp, ...updates } : emp)
      };
    });
  };

  const deleteEmployee = (id: string) => {
    setState((prev) => {
      const currentList = prev.employees || [];
      const currentBookings = prev.timeBookings || [];
      return {
        ...prev,
        employees: currentList.filter((emp) => emp.id !== id),
        timeBookings: currentBookings.filter((book) => book.employeeId !== id)
      };
    });
  };

  const addTimeBooking = (booking: { employeeId: string; taskTitle: string; plannedHours: number; actualHours: number; date: string }) => {
    setState((prev) => {
      const newBook = {
        ...booking,
        id: generateId('book')
      };
      const currentList = prev.timeBookings || [];
      return {
        ...prev,
        timeBookings: [newBook, ...currentList]
      };
    });
  };

  const updateTimeBooking = (id: string, updates: { employeeId?: string; taskTitle?: string; plannedHours?: number; actualHours?: number; date?: string }) => {
    setState((prev) => {
      const currentList = prev.timeBookings || [];
      return {
        ...prev,
        timeBookings: currentList.map((book) => book.id === id ? { ...book, ...updates } : book)
      };
    });
  };

  const deleteTimeBooking = (id: string) => {
    setState((prev) => {
      const currentList = prev.timeBookings || [];
      return {
        ...prev,
        timeBookings: currentList.filter((book) => book.id !== id)
      };
    });
  };

  const saveSnapshot = (dateString: string) => {
    setState((prev) => {
      const snapshot = {
        widgets: prev.widgets,
        deviations: prev.deviations,
        actionItems: prev.actionItems,
        safetyCross: prev.safetyCross,
        safetyNotes: prev.safetyNotes || {},
        employees: prev.employees || [],
        timeBookings: prev.timeBookings || [],
        projectMatrices: prev.projectMatrices || [],
        activeProjectId: prev.activeProjectId
      };
      return {
        ...prev,
        history: {
          ...(prev.history || {}),
          [dateString]: snapshot
        }
      };
    });
  };

  const restoreSnapshot = (dateString: string) => {
    setState((prev) => {
      if (!prev.history || !prev.history[dateString]) return prev;
      const snapshot = prev.history[dateString];
      return {
        ...prev,
        widgets: snapshot.widgets,
        deviations: snapshot.deviations,
        actionItems: snapshot.actionItems,
        safetyCross: snapshot.safetyCross,
        safetyNotes: snapshot.safetyNotes,
        employees: snapshot.employees || prev.employees || [],
        timeBookings: snapshot.timeBookings || prev.timeBookings || [],
        projectMatrices: snapshot.projectMatrices || prev.projectMatrices || [],
        activeProjectId: snapshot.activeProjectId || prev.activeProjectId || 'prj-1'
      };
    });
  };

  const deleteSnapshot = (dateString: string) => {
    setState((prev) => {
      if (!prev.history) return prev;
      const nextHistory = { ...prev.history };
      delete nextHistory[dateString];
      return {
        ...prev,
        history: nextHistory
      };
    });
  };

  // ================= PROJECT MATRIX METHODS =================
  const setActiveProjectId = (id: string) => {
    setState((prev) => ({ ...prev, activeProjectId: id }));
  };

  const addProjectMatrix = (projectData: { name: string; code: string; description?: string; targetLaunchDate?: string; owner?: string; ownerEmployeeId?: string }) => {
    const newId = generateId('prj');
    setState((prev) => {
      const matchedEmp = projectData.owner
        ? (prev.employees || []).find(e => e.name.toLowerCase() === projectData.owner?.toLowerCase())
        : undefined;
      const newPrj: ProjectTrackRecord = {
        id: newId,
        name: projectData.name,
        code: projectData.code,
        description: projectData.description,
        targetLaunchDate: projectData.targetLaunchDate,
        owner: projectData.owner || matchedEmp?.name,
        ownerEmployeeId: projectData.ownerEmployeeId || matchedEmp?.id,
        overallStatus: 'green',
        lastUpdated: new Date().toISOString().split('T')[0],
        customCategories: [],
        points: []
      };
      const newWidget: MetricWidget = {
        id: generateId('widget'),
        title: projectData.name,
        pillar: 'Cost',
        level: 'daily',
        type: 'projectMatrix',
        state: 'green',
        projectId: newId,
        owner: newPrj.owner,
        description: projectData.description || `Project matrix tracking for ${projectData.name} (${projectData.code})`
      };
      return {
        ...prev,
        projectMatrices: [...(prev.projectMatrices || []), newPrj],
        widgets: [...prev.widgets, newWidget],
        activeProjectId: newId
      };
    });
    return newId;
  };

  const updateProjectMatrix = (id: string, updates: Partial<ProjectTrackRecord>) => {
    setState((prev) => {
      const nextProjects = (prev.projectMatrices || []).map((p) =>
        p.id === id ? { ...p, ...updates, lastUpdated: new Date().toISOString().split('T')[0] } : p
      );
      let nextWidgets = prev.widgets;
      if (updates.name !== undefined) {
        nextWidgets = prev.widgets.map((w) => (w.projectId === id ? { ...w, title: updates.name! } : w));
      }
      return {
        ...prev,
        projectMatrices: nextProjects,
        widgets: nextWidgets
      };
    });
  };

  const deleteProjectMatrix = (id: string) => {
    setState((prev) => {
      const remaining = (prev.projectMatrices || []).filter((p) => p.id !== id);
      const nextWidgets = (prev.widgets || []).filter((w) => w.projectId !== id);
      const nextActiveId = remaining.length > 0 ? remaining[0].id : undefined;
      return {
        ...prev,
        projectMatrices: remaining,
        widgets: nextWidgets,
        activeProjectId: prev.activeProjectId === id ? nextActiveId : prev.activeProjectId
      };
    });
  };

  const duplicateProjectMatrix = (id: string) => {
    setState((prev) => {
      const target = (prev.projectMatrices || []).find((p) => p.id === id);
      if (!target) return prev;
      const newId = generateId('prj');
      const cloned: ProjectTrackRecord = {
        ...target,
        id: newId,
        name: `${target.name} (Copy)`,
        code: `${target.code}-CPY`,
        lastUpdated: new Date().toISOString().split('T')[0],
        points: target.points.map((pt) => ({
          ...pt,
          id: generateId('pt'),
          subPoints: pt.subPoints.map((sub) => ({ ...sub, id: generateId('sub') }))
        }))
      };
      return {
        ...prev,
        projectMatrices: [...(prev.projectMatrices || []), cloned],
        activeProjectId: newId
      };
    });
  };

  const addMatrixPoint = (projectId: string, point: Omit<MatrixPoint, 'id' | 'subPoints'> & { subPoints?: MatrixSubPoint[] }) => {
    const newPtId = generateId('pt');
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const newPoint: MatrixPoint = {
            ...point,
            id: newPtId,
            subPoints: point.subPoints || []
          };
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            points: [...prj.points, newPoint]
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const updateMatrixPoint = (projectId: string, pointId: string, updates: Partial<MatrixPoint>) => {
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const nextPoints = prj.points.map((pt) => {
            if (pt.id === pointId) {
              const merged = { ...pt, ...updates };
              // If status is updated to completed, automatically set progressPercent to 100
              if (updates.status === 'completed' && updates.progressPercent === undefined) {
                merged.progressPercent = 100;
              }
              return merged;
            }
            return pt;
          });
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            points: nextPoints
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const deleteMatrixPoint = (projectId: string, pointId: string) => {
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            points: (prj.points || []).filter((pt) => pt.id !== pointId)
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const duplicateMatrixPoint = (projectId: string, pointId: string) => {
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const source = prj.points.find((p) => p.id === pointId);
          if (!source) return prj;
          const cloned: MatrixPoint = {
            ...source,
            id: generateId('pt'),
            title: `${source.title} (Copy)`,
            subPoints: source.subPoints.map((s) => ({ ...s, id: generateId('sub') }))
          };
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            points: [...prj.points, cloned]
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const addMatrixSubPoint = (projectId: string, pointId: string, subPoint: Omit<MatrixSubPoint, 'id'>) => {
    const newSubId = generateId('sub');
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const nextPoints = prj.points.map((pt) => {
            if (pt.id === pointId) {
              const newSub: MatrixSubPoint = {
                ...subPoint,
                id: newSubId
              };
              const updatedSubPoints = [...pt.subPoints, newSub];
              // Calculate progress % based on sub-points completion
              const completedCount = updatedSubPoints.filter((s) => s.status === 'completed').length;
              const autoProgress = Math.round((completedCount / updatedSubPoints.length) * 100);

              return {
                ...pt,
                subPoints: updatedSubPoints,
                progressPercent: autoProgress
              };
            }
            return pt;
          });
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            points: nextPoints
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const updateMatrixSubPoint = (projectId: string, pointId: string, subPointId: string, updates: Partial<MatrixSubPoint>) => {
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const nextPoints = (prj.points || []).map((pt) => {
            if (pt.id === pointId) {
              const currentSubs = pt.subPoints || [];
              const nextSubPoints = currentSubs.map((s) => (s.id === subPointId ? { ...s, ...updates } : s));
              const completedCount = nextSubPoints.filter((s) => s.status === 'completed').length;
              const autoProgress = nextSubPoints.length > 0 ? Math.round((completedCount / nextSubPoints.length) * 100) : (pt.progressPercent || 0);
              const isAllDone = nextSubPoints.length > 0 && nextSubPoints.every((s) => s.status === 'completed');

              return {
                ...pt,
                subPoints: nextSubPoints,
                progressPercent: autoProgress,
                status: isAllDone ? 'completed' : pt.status
              };
            }
            return pt;
          });
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            points: nextPoints
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const deleteMatrixSubPoint = (projectId: string, pointId: string, subPointId: string) => {
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const nextPoints = (prj.points || []).map((pt) => {
            if (pt.id === pointId) {
              const currentSubs = pt.subPoints || [];
              const remaining = currentSubs.filter((s) => s.id !== subPointId);
              const completedCount = remaining.filter((s) => s.status === 'completed').length;
              const autoProgress = remaining.length > 0 ? Math.round((completedCount / remaining.length) * 100) : (pt.progressPercent || 0);
              return {
                ...pt,
                subPoints: remaining,
                progressPercent: autoProgress
              };
            }
            return pt;
          });
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            points: nextPoints
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const addCustomMatrixCategory = (projectId: string, categoryName: string) => {
    const trimmed = categoryName.trim();
    if (!trimmed) return;
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const current = prj.customCategories || [];
          if (current.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return prj;
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            customCategories: [...current, trimmed]
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const deleteCustomMatrixCategory = (projectId: string, categoryName: string) => {
    const target = categoryName.trim();
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const currentCustom = prj.customCategories || [];
          const currentHidden = prj.hiddenCategories || [];
          return {
            ...prj,
            lastUpdated: new Date().toISOString().split('T')[0],
            customCategories: currentCustom.filter((c) => c.trim().toLowerCase() !== target.toLowerCase()),
            hiddenCategories: [...new Set([...currentHidden, target])],
            points: (prj.points || []).filter((pt) => pt.category?.trim().toLowerCase() !== target.toLowerCase())
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const updateCustomMatrixCategory = (projectId: string, oldName: string, newName: string) => {
    if (!newName.trim() || oldName === newName.trim()) return;
    setState((prev) => {
      const updated = (prev.projectMatrices || []).map((prj) => {
        if (prj.id === projectId) {
          const current = prj.customCategories || [];
          return {
            ...prj,
            customCategories: current.map((c) => c === oldName ? newName.trim() : c),
            points: prj.points.map((pt) => pt.category === oldName ? { ...pt, category: newName.trim() } : pt)
          };
        }
        return prj;
      });
      return { ...prev, projectMatrices: updated };
    });
  };

  const reorderWidgets = (draggedId: string, targetId: string) => {
    setState((prev) => {
      const draggedIdx = prev.widgets.findIndex((w) => w.id === draggedId);
      const targetIdx = prev.widgets.findIndex((w) => w.id === targetId);
      if (draggedIdx === -1 || targetIdx === -1) return prev;

      const updatedWidgets = [...prev.widgets];
      const draggedWidget = { ...updatedWidgets[draggedIdx] };
      const targetWidget = updatedWidgets[targetIdx];

      // Update the pillar of the dragged widget to match the target widget's pillar,
      // so that it physically moves between columns (sidewise)!
      if (draggedWidget.pillar !== targetWidget.pillar) {
        draggedWidget.pillar = targetWidget.pillar;
      }

      updatedWidgets.splice(draggedIdx, 1);
      updatedWidgets.splice(targetIdx, 0, draggedWidget);

      return {
        ...prev,
        widgets: updatedWidgets
      };
    });
  };

  const togglePinWidget = (id: string) => {
    setState((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) => w.id === id ? { ...w, pinned: !w.pinned } : w)
    }));
  };

  const togglePinPoint = (projectId: string, pointId: string) => {
    setState((prev) => ({
      ...prev,
      projectMatrices: (prev.projectMatrices || []).map((prj) => {
        if (prj.id !== projectId) return prj;
        return {
          ...prj,
          points: prj.points.map((pt) => pt.id === pointId ? { ...pt, pinned: !pt.pinned } : pt)
        };
      })
    }));
  };

  const addStickyNote = (note: Omit<StickyNote, 'id' | 'createdAt'>) => {
    const newNote: StickyNote = {
      ...note,
      id: generateId('sn'),
      createdAt: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    };
    setState((prev) => ({
      ...prev,
      stickyNotes: [newNote, ...(prev.stickyNotes || [])]
    }));
  };

  const updateStickyNote = (id: string, updates: Partial<StickyNote>) => {
    setState((prev) => ({
      ...prev,
      stickyNotes: (prev.stickyNotes || []).map((n) => n.id === id ? { ...n, ...updates } : n)
    }));
  };

  const deleteStickyNote = (id: string) => {
    setState((prev) => ({
      ...prev,
      stickyNotes: (prev.stickyNotes || []).filter((n) => n.id !== id)
    }));
  };

  const addPointAttachment = (projectId: string, pointId: string, attachment: Omit<Attachment, 'id' | 'timestamp'>) => {
    const newAttachment: Attachment = {
      ...attachment,
      id: generateId('att'),
      timestamp: new Date().toISOString()
    };
    setState((prev) => ({
      ...prev,
      projectMatrices: (prev.projectMatrices || []).map((prj) => {
        if (prj.id !== projectId) return prj;
        return {
          ...prj,
          points: prj.points.map((pt) => {
            if (pt.id !== pointId) return pt;
            return {
              ...pt,
              attachments: [...(pt.attachments || []), newAttachment]
            };
          })
        };
      })
    }));
  };

  const deletePointAttachment = (projectId: string, pointId: string, attachmentId: string) => {
    setState((prev) => ({
      ...prev,
      projectMatrices: (prev.projectMatrices || []).map((prj) => {
        if (prj.id !== projectId) return prj;
        return {
          ...prj,
          points: prj.points.map((pt) => {
            if (pt.id !== pointId) return pt;
            return {
              ...pt,
              attachments: (pt.attachments || []).filter((a) => a.id !== attachmentId)
            };
          })
        };
      })
    }));
  };

  const addActionItemAttachment = (actionId: string, attachment: Omit<Attachment, 'id' | 'timestamp'>) => {
    const newAttachment: Attachment = {
      ...attachment,
      id: generateId('att'),
      timestamp: new Date().toISOString()
    };
    setState((prev) => ({
      ...prev,
      actionItems: prev.actionItems.map((act) => {
        if (act.id !== actionId) return act;
        return {
          ...act,
          attachments: [...(act.attachments || []), newAttachment]
        };
      })
    }));
  };

  const deleteActionItemAttachment = (actionId: string, attachmentId: string) => {
    setState((prev) => ({
      ...prev,
      actionItems: prev.actionItems.map((act) => {
        if (act.id !== actionId) return act;
        return {
          ...act,
          attachments: (act.attachments || []).filter((a) => a.id !== attachmentId)
        };
      })
    }));
  };

  const addDeviationAttachment = (deviationId: string, attachment: Omit<Attachment, 'id' | 'timestamp'>) => {
    const newAttachment: Attachment = {
      ...attachment,
      id: generateId('att'),
      timestamp: new Date().toISOString()
    };
    setState((prev) => ({
      ...prev,
      deviations: prev.deviations.map((dev) => {
        if (dev.id !== deviationId) return dev;
        return {
          ...dev,
          attachments: [...(dev.attachments || []), newAttachment]
        };
      })
    }));
  };

  const deleteDeviationAttachment = (deviationId: string, attachmentId: string) => {
    setState((prev) => ({
      ...prev,
      deviations: prev.deviations.map((dev) => {
        if (dev.id !== deviationId) return dev;
        return {
          ...dev,
          attachments: (dev.attachments || []).filter((a) => a.id !== attachmentId)
        };
      })
    }));
  };

  const resetToTemplate = () => {
    setState(INITIAL_STATE);
  };

  return {
    state,
    setTeam,
    setRole,
    updateWidgetValue,
    toggleChecklistItem,
    updateSafetyCross,
    updateSafetyNote,
    addWidget,
    deleteWidget,
    reorderWidgets,
    togglePinWidget,
    togglePinPoint,
    addStickyNote,
    updateStickyNote,
    deleteStickyNote,
    addPointAttachment,
    deletePointAttachment,
    addActionItemAttachment,
    deleteActionItemAttachment,
    addDeviationAttachment,
    deleteDeviationAttachment,
    addDeviation,
    addMetricToWeeklyAnalysis,
    removeMetricFromWeeklyAnalysis,
    updateDeviation,
    deleteDeviation,
    addActionItem,
    updateActionItem,
    rollRepetitiveActionCycle,
    deleteActionItem,
    exportBackup,
    importBackup,
    loadLinkedOperationsFile,
    transferNotice,
    clearTransferNotice: () => setTransferNotice(null),
    resetToTemplate,
    saveSnapshot,
    restoreSnapshot,
    deleteSnapshot,
    addEmployee,
    updateEmployee,
    deleteEmployee,
    addTimeBooking,
    updateTimeBooking,
    deleteTimeBooking,
    // Project Matrix methods
    setActiveProjectId,
    addProjectMatrix,
    updateProjectMatrix,
    deleteProjectMatrix,
    duplicateProjectMatrix,
    addMatrixPoint,
    updateMatrixPoint,
    deleteMatrixPoint,
    duplicateMatrixPoint,
    addMatrixSubPoint,
    updateMatrixSubPoint,
    deleteMatrixSubPoint,
    addCustomMatrixCategory,
    deleteCustomMatrixCategory,
    updateCustomMatrixCategory
  };
}
