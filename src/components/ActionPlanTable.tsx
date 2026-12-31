import React, { useState, useMemo, useEffect } from 'react';
import { ActionItem, Pillar, RecurrenceFrequency } from '../types';
import VoiceInputButton from './VoiceInputButton';
import PhotoDrawingAttachmentModal from './PhotoDrawingAttachmentModal';
import {
  Search,
  Plus,
  Trash2,
  User,
  Filter,
  CheckSquare,
  Bell,
  Send,
  LayoutGrid,
  Table as TableIcon,
  Paperclip,
  Repeat,
  ArrowUpDown,
  RotateCw,
  Flag,
  ArrowUp,
  ArrowDown,
  Calendar
} from 'lucide-react';

interface ActionPlanTableProps {
  actionItems: ActionItem[];
  onUpdateActionItem: (id: string, updates: Partial<ActionItem>) => void;
  onRollRepetitiveAction?: (id: string) => void;
  onDeleteActionItem: (id: string) => void;
  onAddActionItem: (action: Omit<ActionItem, 'id'>) => void;
  onAddAttachment?: (actionId: string, att: any) => void;
  onDeleteAttachment?: (actionId: string, attId: string) => void;
  userRole: string;
  initialViewMode?: 'table' | 'kanban' | 'priority';
}

const PRIORITY_RANK: Record<ActionItem['priority'], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};

const PRIORITY_LANES: Array<{
  id: ActionItem['priority'];
  label: string;
  subtitle: string;
  dot: string;
  badgeClass: string;
}> = [
  {
    id: 'critical',
    label: 'Critical Priority',
    subtitle: 'Immediate escalation & blocker',
    dot: 'bg-rose-600',
    badgeClass: 'bg-rose-600 text-white'
  },
  {
    id: 'high',
    label: 'High Priority',
    subtitle: 'Complete this shift / week',
    dot: 'bg-[#FFC20E]',
    badgeClass: 'bg-[#FFC20E] text-[#1F2328]'
  },
  {
    id: 'medium',
    label: 'Medium Priority',
    subtitle: 'Planned standard action',
    dot: 'bg-[#3A3F45]',
    badgeClass: 'bg-[#3A3F45] text-white'
  },
  {
    id: 'low',
    label: 'Low Priority',
    subtitle: 'Backlog / continuous improvement',
    dot: 'bg-gray-400',
    badgeClass: 'bg-[#F3F4F6] text-[#4B5563] border border-gray-300'
  }
];

const RECURRENCE_LABELS: Record<RecurrenceFrequency, string> = {
  none: 'One-Time',
  daily: 'Daily',
  weekly: 'Weekly',
  biweekly: 'Bi-Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly'
};

export default function ActionPlanTable({
  actionItems,
  onUpdateActionItem,
  onRollRepetitiveAction,
  onDeleteActionItem,
  onAddActionItem,
  onAddAttachment,
  onDeleteAttachment,
  initialViewMode = 'table'
}: ActionPlanTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in-progress' | 'resolved'>('all');
  const [pillarFilter, setPillarFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ActionItem['priority']>('all');
  const [recurrenceFilter, setRecurrenceFilter] = useState<'all' | 'repetitive' | 'one-time'>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'dueDate'>('priority');
  const [viewMode, setViewMode] = useState<'table' | 'kanban' | 'priority'>(initialViewMode);

  useEffect(() => {
    if (initialViewMode) {
      setViewMode(initialViewMode);
    }
  }, [initialViewMode]);
  const [cadenceSubFilter, setCadenceSubFilter] = useState<'all' | RecurrenceFrequency>('all');
  const [attachmentAction, setAttachmentAction] = useState<ActionItem | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const [newPillar, setNewPillar] = useState<Pillar>('Quality');
  const [newDueDate, setNewDueDate] = useState('');
  const [newPriority, setNewPriority] = useState<ActionItem['priority']>('medium');
  const [newRecurrence, setNewRecurrence] = useState<RecurrenceFrequency>('none');
  const [newNotes, setNewNotes] = useState('');

  const [pingAlert, setPingAlert] = useState<string | null>(null);
  const [showReminders, setShowReminders] = useState(false);

  const isTaskRepetitive = (a: ActionItem) =>
    Boolean(a.isRepetitive || (a.recurrence && a.recurrence !== 'none'));

  const getTaskFrequency = (a: ActionItem): RecurrenceFrequency => {
    if (a.recurrence && a.recurrence !== 'none') return a.recurrence;
    return a.isRepetitive ? 'weekly' : 'none';
  };

  const getPriorityPillClass = (priority: ActionItem['priority']) => {
    switch (priority) {
      case 'critical':
        return 'bg-rose-600 text-white border-rose-700';
      case 'high':
        return 'bg-[#FFC20E] text-[#1F2328] border-[#E5AE00]';
      case 'medium':
        return 'bg-[#3A3F45] text-white border-[#262A2E]';
      default:
        return 'bg-[#F3F4F6] text-[#4B5563] border-gray-300';
    }
  };

  const showToast = (msg: string) => {
    setPingAlert(msg);
    setTimeout(() => {
      setPingAlert(null);
    }, 3500);
  };

  const handleRollCycle = (action: ActionItem) => {
    if (onRollRepetitiveAction) {
      onRollRepetitiveAction(action.id);
    } else {
      const freq = getTaskFrequency(action);
      const base = action.dueDate ? new Date(`${action.dueDate}T00:00:00`) : new Date();
      if (freq === 'daily') base.setDate(base.getDate() + 1);
      else if (freq === 'biweekly') base.setDate(base.getDate() + 14);
      else if (freq === 'monthly') base.setMonth(base.getMonth() + 1);
      else if (freq === 'quarterly') base.setMonth(base.getMonth() + 3);
      else base.setDate(base.getDate() + 7);
      onUpdateActionItem(action.id, {
        status: 'open',
        dueDate: base.toISOString().split('T')[0],
        lastCompletedDate: new Date().toISOString().split('T')[0],
        completedCount: (action.completedCount || 0) + 1
      });
    }
    showToast(`Completed cycle for "${action.title}" and scheduled next occurrence.`);
  };

  const handleStepPriority = (action: ActionItem, direction: 'up' | 'down') => {
    const order: ActionItem['priority'][] = ['critical', 'high', 'medium', 'low'];
    const idx = order.indexOf(action.priority);
    const nextIdx = direction === 'up' ? Math.max(0, idx - 1) : Math.min(order.length - 1, idx + 1);
    if (nextIdx !== idx) {
      onUpdateActionItem(action.id, { priority: order[nextIdx] });
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'Pillar',
      'Title',
      'Owner',
      'Due Date',
      'Priority',
      'Recurrence',
      'Completed Cycles',
      'Status',
      'Notes'
    ];
    const rows = actionItems.map((a) => [
      a.pillar,
      `"${a.title.replace(/"/g, '""')}"`,
      `"${a.owner.replace(/"/g, '""')}"`,
      a.dueDate,
      a.priority,
      RECURRENCE_LABELS[getTaskFrequency(a)],
      String(a.completedCount || 0),
      a.status,
      `"${(a.notes || '').replace(/"/g, '""')}"`
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `epiroc_pulse_countermeasures_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCreateAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newOwner.trim()) return;

    onAddActionItem({
      pillar: newPillar,
      title: newTitle.trim(),
      owner: newOwner.trim(),
      dueDate:
        newDueDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      priority: newPriority,
      status: 'open',
      isRepetitive: newRecurrence !== 'none',
      recurrence: newRecurrence,
      completedCount: 0,
      notes: newNotes.trim() || undefined
    });

    setNewTitle('');
    setNewOwner('');
    setNewDueDate('');
    setNewPriority('medium');
    setNewRecurrence('none');
    setNewNotes('');
    setShowAddForm(false);
  };

  const handlePingOwner = (action: ActionItem) => {
    showToast(`Reminder sent to ${action.owner} for: "${action.title}".`);
  };

  const filteredActions = useMemo(() => {
    return actionItems
      .filter((action) => {
        const q = searchTerm.toLowerCase();
        const matchesSearch =
          action.title.toLowerCase().includes(q) ||
          action.owner.toLowerCase().includes(q) ||
          (action.notes && action.notes.toLowerCase().includes(q));

        const matchesStatus = statusFilter === 'all' || action.status === statusFilter;
        const matchesPillar = pillarFilter === 'all' || action.pillar === pillarFilter;
        const matchesPriority = priorityFilter === 'all' || action.priority === priorityFilter;
        const rep = isTaskRepetitive(action);
        const matchesRecurrence =
          recurrenceFilter === 'all' ||
          (recurrenceFilter === 'repetitive' && rep) ||
          (recurrenceFilter === 'one-time' && !rep);

        return (
          matchesSearch &&
          matchesStatus &&
          matchesPillar &&
          matchesPriority &&
          matchesRecurrence
        );
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          const pDiff = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
          if (pDiff !== 0) return pDiff;
          return (a.dueDate || '').localeCompare(b.dueDate || '');
        }
        return (a.dueDate || '').localeCompare(b.dueDate || '');
      });
  }, [
    actionItems,
    searchTerm,
    statusFilter,
    pillarFilter,
    priorityFilter,
    recurrenceFilter,
    sortBy
  ]);

  const repetitiveTasks = useMemo(() => {
    return actionItems
      .filter((a) => isTaskRepetitive(a))
      .filter((a) => cadenceSubFilter === 'all' || getTaskFrequency(a) === cadenceSubFilter)
      .sort((a, b) => {
        const pDiff = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
        if (pDiff !== 0) return pDiff;
        return (a.dueDate || '').localeCompare(b.dueDate || '');
      });
  }, [actionItems, cadenceSubFilter]);

  const totalRepetitiveCount = actionItems.filter(isTaskRepetitive).length;
  const totalCyclesCompleted = actionItems.reduce((acc, a) => acc + (a.completedCount || 0), 0);
  const pendingActions = actionItems.filter((a) => a.status !== 'resolved');

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const overdueActions = pendingActions.filter((a) => {
    try {
      const due = new Date(a.dueDate);
      return due < todayStart;
    } catch {
      return false;
    }
  });

  return (
    <div className="space-y-4">
      {/* Toast Notification */}
      {pingAlert && (
        <div className="bg-[#262A2E] text-white px-5 py-3 rounded-xl shadow-md animate-fade-in flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#FFC20E]" />
            <span className="text-xs font-semibold">{pingAlert}</span>
          </div>
          <span className="text-[10px] bg-[#FFC20E] text-[#1F2328] px-2 py-0.5 rounded font-mono font-bold">
            UPDATED
          </span>
        </div>
      )}

      {/* Main Actions Register */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs flex flex-col min-h-[560px]">
        <div className="px-5 py-4 border-b border-gray-200 bg-[#F7F8F9] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#262A2E] text-sm flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#FFC20E]" />
                Master Action Plan, Prioritization & Repetitive Tasks
              </h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">
                Prioritize tasks from Critical to Low and manage recurring Daily, Weekly, or Monthly checklists with automatic next-cycle scheduling.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* View Mode Switcher */}
              <div className="flex items-center gap-1 bg-white border border-gray-200 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'table'
                      ? 'bg-[#FFC20E] text-[#1F2328]'
                      : 'text-[#6B7280] hover:text-[#262A2E]'
                  }`}
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('kanban')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'kanban'
                      ? 'bg-[#FFC20E] text-[#1F2328]'
                      : 'text-[#6B7280] hover:text-[#262A2E]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Kanban</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('priority')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'priority'
                      ? 'bg-[#FFC20E] text-[#1F2328]'
                      : 'text-[#6B7280] hover:text-[#262A2E]'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Priority & Repetitive</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 rounded-full ${
                      viewMode === 'priority'
                        ? 'bg-[#262A2E] text-[#FFC20E]'
                        : 'bg-[#FFFBEB] text-[#1F2328] border border-[#FFC20E]/50'
                    }`}
                  >
                    {totalRepetitiveCount}
                  </span>
                </button>
              </div>

              {pendingActions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowReminders(!showReminders)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors border ${
                    showReminders
                      ? 'bg-[#262A2E] text-white border-[#262A2E]'
                      : 'bg-white hover:bg-gray-50 text-[#3A3F45] border-gray-300'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>Reminders ({pendingActions.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportCSV}
                className="px-3 py-1.5 bg-white hover:bg-gray-50 text-[#3A3F45] border border-gray-300 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="px-3 py-1.5 bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" /> Log Task
              </button>
            </div>
          </div>

          {/* Collapsible Reminders Drawer */}
          {showReminders && pendingActions.length > 0 && (
            <div className="p-3 bg-white border border-gray-200 rounded-xl space-y-3 animate-fade-in">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#262A2E] uppercase tracking-widest font-mono">
                  Pending Reminders ({overdueActions.length} overdue)
                </span>
                <span className="text-[10px] text-[#6B7280]">Quick-ping owners for follow-up</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {pendingActions.slice(0, 3).map((action) => {
                  const due = new Date(action.dueDate);
                  const isOverdue = due < todayStart;
                  const rep = isTaskRepetitive(action);
                  return (
                    <div
                      key={action.id}
                      className={`p-2.5 rounded-lg border flex flex-col justify-between min-h-[100px] bg-[#F7F8F9] ${
                        isOverdue ? 'border-rose-300' : 'border-gray-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <span
                              className={`text-[9px] font-bold font-mono px-1.5 py-0.5 rounded uppercase border ${getPriorityPillClass(
                                action.priority
                              )}`}
                            >
                              {action.priority}
                            </span>
                            {rep && (
                              <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#FFC20E] text-[#1F2328] flex items-center gap-0.5">
                                <Repeat className="w-2.5 h-2.5" />
                                {RECURRENCE_LABELS[getTaskFrequency(action)]}
                              </span>
                            )}
                          </div>
                          <span className="text-[9px] font-mono text-[#6B7280]">Due: {action.dueDate}</span>
                        </div>
                        <h4 className="text-[11px] font-bold text-[#262A2E] mt-1 truncate" title={action.title}>
                          {action.title}
                        </h4>
                        <span className="text-[9px] text-[#6B7280] block mt-0.5 font-mono">
                          Owner: {action.owner}
                        </span>
                      </div>

                      <div className="flex items-center justify-between mt-1.5 pt-1.5 border-t border-gray-200">
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider ${
                            isOverdue ? 'text-rose-600' : 'text-[#D97706]'
                          }`}
                        >
                          {isOverdue ? 'Overdue' : 'Pending'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePingOwner(action)}
                          className="px-2 py-0.5 bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] rounded text-[9px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Send className="w-2.5 h-2.5" />
                          <span>Ping {action.owner.split(' ')[0]}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filters & Prioritization Controls */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-[#6B7280]" />
              <input
                type="text"
                placeholder="Search by task, owner, or notes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs pl-9 pr-3 py-2 border border-gray-300 bg-white rounded-lg text-[#262A2E] focus:outline-none focus:ring-2 focus:ring-[#FFC20E]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white border border-gray-300 rounded-lg px-2.5 py-1.5">
                <Filter className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                <select
                  value={pillarFilter}
                  onChange={(e) => setPillarFilter(e.target.value)}
                  className="text-xs bg-transparent text-[#262A2E] font-medium focus:outline-none cursor-pointer"
                >
                  <option value="all">All Pillars</option>
                  <option value="Safety">Safety</option>
                  <option value="Sustainability">Sustainability</option>
                  <option value="Quality">Quality</option>
                  <option value="Delivery">Delivery</option>
                  <option value="Cost">Cost</option>
                  <option value="Capital">Capital</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-white border border-gray-300 rounded-lg px-2.5 py-1.5">
                <Flag className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as any)}
                  className="text-xs bg-transparent text-[#262A2E] font-medium focus:outline-none cursor-pointer"
                >
                  <option value="all">All Priorities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-white border border-gray-300 rounded-lg px-2.5 py-1.5">
                <Repeat className="w-3.5 h-3.5 text-[#262A2E] shrink-0" />
                <select
                  value={recurrenceFilter}
                  onChange={(e) => setRecurrenceFilter(e.target.value as any)}
                  className="text-xs bg-transparent text-[#262A2E] font-medium focus:outline-none cursor-pointer"
                >
                  <option value="all">All Tasks ({actionItems.length})</option>
                  <option value="repetitive">Repetitive Only ({totalRepetitiveCount})</option>
                  <option value="one-time">One-Time Only ({actionItems.length - totalRepetitiveCount})</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setSortBy(sortBy === 'priority' ? 'dueDate' : 'priority')}
                className="px-2.5 py-1.5 bg-white hover:bg-[#FFFBEB] border border-gray-300 hover:border-[#FFC20E] rounded-lg text-xs font-bold text-[#262A2E] flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Toggle sort order between Priority and Due Date"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-[#D97706]" />
                <span>Sort: {sortBy === 'priority' ? 'Priority' : 'Due Date'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-0.5">
            <div className="flex items-center gap-1">
              {(['all', 'open', 'in-progress', 'resolved'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-colors capitalize border-b-2 cursor-pointer ${
                    statusFilter === status
                      ? 'border-[#FFC20E] text-[#262A2E] font-bold'
                      : 'border-transparent text-[#6B7280] hover:text-[#262A2E]'
                  }`}
                >
                  {status === 'all' ? 'All Actions' : status.replace('-', ' ')}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-[11px] font-mono text-[#6B7280] pb-1">
              <span className="flex items-center gap-1">
                <Repeat className="w-3.5 h-3.5 text-[#D97706]" />
                <strong className="text-[#262A2E]">{totalRepetitiveCount}</strong> repetitive
              </span>
              <span>·</span>
              <span>
                <strong className="text-[#262A2E]">{totalCyclesCompleted}</strong> cycles completed
              </span>
            </div>
          </div>
        </div>

        {/* Add Form */}
        {showAddForm && (
          <form onSubmit={handleCreateAction} className="bg-[#FFFBEB] p-4 border-b border-[#FFC20E]/40 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-[#4B5563] font-semibold uppercase mb-1">
                  Task / Action Description *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Description of the countermeasure or recurring check"
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-[#FFC20E] text-[#262A2E]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#4B5563] font-semibold uppercase mb-1">
                  Owner *
                </label>
                <input
                  type="text"
                  required
                  value={newOwner}
                  onChange={(e) => setNewOwner(e.target.value)}
                  placeholder="e.g. Dave Miller"
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-[#FFC20E] text-[#262A2E]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#4B5563] font-semibold uppercase mb-1">
                  Pillar
                </label>
                <select
                  value={newPillar}
                  onChange={(e) => setNewPillar(e.target.value as Pillar)}
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-[#FFC20E] text-[#262A2E]"
                >
                  <option value="Safety">Safety</option>
                  <option value="Sustainability">Sustainability</option>
                  <option value="Quality">Quality</option>
                  <option value="Delivery">Delivery</option>
                  <option value="Cost">Cost</option>
                  <option value="Capital">Capital</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-[#4B5563] font-semibold uppercase mb-1">
                  Target / Next Due Date
                </label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-[#FFC20E] text-[#262A2E] font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#4B5563] font-semibold uppercase mb-1">
                  Prioritization
                </label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as ActionItem['priority'])}
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-[#FFC20E] text-[#262A2E] font-semibold"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-[#4B5563] font-semibold uppercase mb-1">
                  Repetitive Cadence
                </label>
                <select
                  value={newRecurrence}
                  onChange={(e) => setNewRecurrence(e.target.value as RecurrenceFrequency)}
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-[#FFC20E] text-[#262A2E] font-semibold"
                >
                  <option value="none">One-Time Task</option>
                  <option value="daily">Repetitive — Daily</option>
                  <option value="weekly">Repetitive — Weekly</option>
                  <option value="biweekly">Repetitive — Bi-Weekly</option>
                  <option value="monthly">Repetitive — Monthly</option>
                  <option value="quarterly">Repetitive — Quarterly</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-[#4B5563] font-semibold uppercase mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="SOP updates, root cause links..."
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-300 bg-white rounded-md focus:outline-none focus:ring-2 focus:ring-[#FFC20E] text-[#262A2E]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1.5">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 text-xs text-[#4B5563] hover:bg-white rounded-md font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] text-xs font-extrabold rounded-md cursor-pointer"
              >
                Save Task
              </button>
            </div>
          </form>
        )}

        {/* Workspace */}
        {viewMode === 'priority' ? (
          <div className="flex-1 p-4 bg-[#F7F8F9] grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: Prioritization Lanes (Critical -> High -> Medium -> Low) */}
            <div className="xl:col-span-8 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flag className="w-4 h-4 text-[#D97706]" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider font-mono text-[#262A2E]">
                    Prioritization Queue (Drag cards or use arrows to reprioritize)
                  </h4>
                </div>
                <span className="text-[11px] font-mono text-[#6B7280]">
                  {filteredActions.length} tasks shown
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {PRIORITY_LANES.map((lane) => {
                  const laneItems = filteredActions.filter((a) => a.priority === lane.id);
                  return (
                    <div
                      key={lane.id}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const id = e.dataTransfer.getData('text/plain');
                        if (id) onUpdateActionItem(id, { priority: lane.id });
                      }}
                      className="bg-white border border-gray-200 rounded-xl p-3.5 flex flex-col gap-3 shadow-xs min-h-[240px]"
                    >
                      <div className="flex items-center justify-between border-b border-gray-200 pb-2.5">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${lane.dot}`} />
                            <h5 className="text-xs font-extrabold uppercase tracking-wider font-mono text-[#262A2E]">
                              {lane.label}
                            </h5>
                          </div>
                          <span className="text-[10px] text-[#6B7280] block mt-0.5">{lane.subtitle}</span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md font-mono ${lane.badgeClass}`}>
                          {laneItems.length}
                        </span>
                      </div>

                      <div className="space-y-2.5 flex-1">
                        {laneItems.length === 0 ? (
                          <div className="h-28 border-2 border-dashed border-gray-200 rounded-xl flex items-center justify-center text-[#9CA3AF] text-[10px] font-mono">
                            Drop tasks here to set {lane.id} priority
                          </div>
                        ) : (
                          laneItems.map((action) => {
                            const rep = isTaskRepetitive(action);
                            const freq = getTaskFrequency(action);
                            const isOverdue =
                              action.status !== 'resolved' &&
                              new Date(action.dueDate) < todayStart;

                            return (
                              <div
                                key={action.id}
                                draggable
                                onDragStart={(e) => e.dataTransfer.setData('text/plain', action.id)}
                                className={`p-3 rounded-xl border transition-colors cursor-grab active:cursor-grabbing space-y-2 ${
                                  rep
                                    ? 'bg-[#FFFBEB]/60 border-[#FFC20E]/60 hover:border-[#FFC20E]'
                                    : 'bg-[#F7F8F9] border-gray-200 hover:border-[#FFC20E]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase font-mono bg-[#3A3F45] text-white">
                                      {action.pillar}
                                    </span>
                                    {rep && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded font-mono bg-[#FFC20E] text-[#1F2328] flex items-center gap-1">
                                        <Repeat className="w-2.5 h-2.5" />
                                        {RECURRENCE_LABELS[freq]}
                                        {(action.completedCount || 0) > 0 && (
                                          <span className="opacity-80">· {action.completedCount}x</span>
                                        )}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => handleStepPriority(action, 'up')}
                                      disabled={action.priority === 'critical'}
                                      className="p-1 rounded hover:bg-white text-[#4B5563] disabled:opacity-30 cursor-pointer"
                                      title="Raise priority"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleStepPriority(action, 'down')}
                                      disabled={action.priority === 'low'}
                                      className="p-1 rounded hover:bg-white text-[#4B5563] disabled:opacity-30 cursor-pointer"
                                      title="Lower priority"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>

                                <h6
                                  className={`text-xs font-bold leading-snug ${
                                    action.status === 'resolved'
                                      ? 'line-through text-[#9CA3AF]'
                                      : 'text-[#262A2E]'
                                  }`}
                                >
                                  {action.title}
                                </h6>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-gray-200/80 text-[10px] font-mono">
                                  <div className="flex items-center gap-2 text-[#4B5563]">
                                    <span className="font-semibold">{action.owner}</span>
                                    <span className={isOverdue ? 'text-rose-600 font-bold' : 'text-[#6B7280]'}>
                                      {action.dueDate}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <select
                                      value={action.status}
                                      onChange={(e) =>
                                        onUpdateActionItem(action.id, { status: e.target.value as any })
                                      }
                                      className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border border-gray-300 bg-white text-[#262A2E] cursor-pointer"
                                    >
                                      <option value="open">Open</option>
                                      <option value="in-progress">In Progress</option>
                                      <option value="resolved">Resolved</option>
                                    </select>
                                    {rep && (
                                      <button
                                        type="button"
                                        onClick={() => handleRollCycle(action)}
                                        className="px-2 py-0.5 bg-[#262A2E] hover:bg-[#3A3F45] text-[#FFC20E] rounded text-[9px] font-bold flex items-center gap-1 cursor-pointer"
                                        title="Mark cycle done and roll to next due date"
                                      >
                                        <RotateCw className="w-2.5 h-2.5" />
                                        <span>Next</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: Dedicated Repetitive Tasks Schedule */}
            <div className="xl:col-span-4 bg-white border border-gray-200 rounded-xl p-4 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between border-b border-gray-200 pb-3">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider font-mono text-[#262A2E] flex items-center gap-1.5">
                    <Repeat className="w-4 h-4 text-[#D97706]" />
                    Repetitive Tasks Schedule
                  </h4>
                  <p className="text-[10px] text-[#6B7280] mt-0.5">
                    Recurring checks ordered by prioritization
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#FFC20E] text-[#1F2328] text-[10px] font-mono font-black">
                  {repetitiveTasks.length}
                </span>
              </div>

              {/* Cadence Chips */}
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'daily', 'weekly', 'biweekly', 'monthly', 'quarterly'] as const).map(
                  (freq) => (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => setCadenceSubFilter(freq)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors border ${
                        cadenceSubFilter === freq
                          ? 'bg-[#FFC20E] text-[#1F2328] border-[#FFC20E]'
                          : 'bg-[#F7F8F9] text-[#4B5563] border-gray-200 hover:text-[#262A2E]'
                      }`}
                    >
                      {freq === 'all' ? 'All Cadences' : RECURRENCE_LABELS[freq]}
                    </button>
                  )
                )}
              </div>

              {/* Repetitive Task Cards */}
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-0.5">
                {repetitiveTasks.length === 0 ? (
                  <div className="py-10 px-4 text-center border-2 border-dashed border-gray-200 rounded-xl bg-[#F7F8F9]">
                    <Repeat className="w-7 h-7 text-gray-300 mx-auto mb-2" />
                    <p className="text-xs font-semibold text-[#262A2E]">No repetitive tasks yet</p>
                    <p className="text-[10px] text-[#6B7280] mt-1">
                      Set any task cadence to Daily, Weekly, or Monthly to track recurring cycles here.
                    </p>
                  </div>
                ) : (
                  repetitiveTasks.map((task) => {
                    const freq = getTaskFrequency(task);
                    const isOverdue =
                      task.status !== 'resolved' && new Date(task.dueDate) < todayStart;
                    return (
                      <div
                        key={task.id}
                        className="p-3 bg-[#F7F8F9] border border-gray-200 hover:border-[#FFC20E] rounded-xl space-y-2 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${getPriorityPillClass(
                                task.priority
                              )}`}
                            >
                              {task.priority}
                            </span>
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#FFC20E] text-[#1F2328] font-mono flex items-center gap-1">
                              <Repeat className="w-2.5 h-2.5 text-[#D97706]" />
                              {RECURRENCE_LABELS[freq]}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-[#6B7280]">
                            {task.completedCount || 0} cycles
                          </span>
                        </div>

                        <h5 className="text-xs font-bold text-[#262A2E] leading-snug">{task.title}</h5>

                        <div className="flex items-center justify-between text-[10px] font-mono text-[#6B7280]">
                          <span>{task.owner}</span>
                          <span className={`flex items-center gap-1 ${isOverdue ? 'text-rose-600 font-bold' : ''}`}>
                            <Calendar className="w-3 h-3" />
                            Next: {task.dueDate}
                          </span>
                        </div>

                        <div className="pt-2 border-t border-gray-200 flex items-center justify-between gap-2">
                          <span className="text-[9px] text-[#6B7280] font-mono">
                            {task.lastCompletedDate
                              ? `Last done: ${task.lastCompletedDate}`
                              : 'Not completed yet'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRollCycle(task)}
                            className="px-2.5 py-1 bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] rounded-lg text-[10px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>Complete & Next</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : viewMode === 'kanban' ? (
          <div className="flex-1 overflow-x-auto p-4 bg-[#F7F8F9]">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-[720px] h-full">
              {(['open', 'in-progress', 'resolved'] as const).map((colStatus) => {
                const colItems = filteredActions.filter((a) => a.status === colStatus);
                return (
                  <div
                    key={colStatus}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData('text/plain');
                      if (id) onUpdateActionItem(id, { status: colStatus });
                    }}
                    className="bg-white border border-gray-200 rounded-xl p-3.5 flex flex-col h-full shadow-xs"
                  >
                    <div className="flex items-center justify-between pb-2.5 border-b border-gray-200 mb-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${
                            colStatus === 'open'
                              ? 'bg-rose-500'
                              : colStatus === 'in-progress'
                              ? 'bg-[#FFC20E]'
                              : 'bg-emerald-500'
                          }`}
                        />
                        <span className="text-xs font-extrabold uppercase tracking-wider font-mono text-[#262A2E]">
                          {colStatus === 'open'
                            ? 'Open'
                            : colStatus === 'in-progress'
                            ? 'In Progress'
                            : 'Resolved'}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#4B5563] font-mono">
                        {colItems.length}
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-2.5">
                      {colItems.map((action) => {
                        const hasAttachments = action.attachments && action.attachments.length > 0;
                        const rep = isTaskRepetitive(action);
                        const freq = getTaskFrequency(action);
                        return (
                          <div
                            key={action.id}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData('text/plain', action.id)}
                            className="p-3 bg-[#F7F8F9] border border-gray-200 rounded-xl hover:border-[#FFC20E] cursor-grab active:cursor-grabbing transition-colors space-y-2"
                          >
                            <div className="flex items-center justify-between gap-1 flex-wrap">
                              <div className="flex items-center gap-1">
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase font-mono bg-[#3A3F45] text-white">
                                  {action.pillar}
                                </span>
                                {rep && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded font-mono bg-[#FFFBEB] text-[#1F2328] border border-[#FFC20E] flex items-center gap-0.5">
                                    <Repeat className="w-2.5 h-2.5 text-[#D97706]" />
                                    {RECURRENCE_LABELS[freq]}
                                  </span>
                                )}
                              </div>
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase border ${getPriorityPillClass(
                                  action.priority
                                )}`}
                              >
                                {action.priority}
                              </span>
                            </div>

                            <h5
                              className={`text-xs font-bold leading-snug ${
                                action.status === 'resolved'
                                  ? 'line-through text-[#9CA3AF]'
                                  : 'text-[#262A2E]'
                              }`}
                            >
                              {action.title}
                            </h5>

                            {action.notes && (
                              <p className="text-[10px] text-[#6B7280] line-clamp-2">{action.notes}</p>
                            )}

                            <div className="pt-2 border-t border-gray-200 flex items-center justify-between text-[10px] text-[#6B7280] font-mono">
                              <span className="truncate max-w-[90px]">{action.owner}</span>
                              <div className="flex items-center gap-1.5">
                                {rep && (
                                  <button
                                    type="button"
                                    onClick={() => handleRollCycle(action)}
                                    title="Complete cycle & advance due date"
                                    className="px-1.5 py-0.5 rounded bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] font-bold text-[9px] flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <RotateCw className="w-2.5 h-2.5" />
                                    <span>Next</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setAttachmentAction(action)}
                                  title="Attach photo or drawing"
                                  className={`p-1 rounded hover:bg-gray-200 cursor-pointer flex items-center gap-0.5 ${
                                    hasAttachments ? 'text-[#D97706] font-bold' : 'text-[#6B7280]'
                                  }`}
                                >
                                  <Paperclip className="w-3 h-3" />
                                  {hasAttachments && <span>{action.attachments?.length}</span>}
                                </button>
                                <span>{action.dueDate.slice(5)}</span>
                                <button
                                  type="button"
                                  onClick={() => onDeleteActionItem(action.id)}
                                  className="hover:text-rose-600 p-0.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {colItems.length === 0 && (
                        <div className="h-28 border-2 border-dashed border-gray-200 rounded-xl flex items-center justify-center text-[#9CA3AF] text-[10px] font-mono">
                          Drag actions here
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-xs min-w-[940px]">
              <thead className="bg-[#F7F8F9] text-[#4B5563] font-bold uppercase tracking-wider text-[10px] border-b border-gray-200 sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 w-[125px]">Pillar</th>
                  <th className="py-2.5 px-3">Action / Task Details</th>
                  <th className="py-2.5 px-3 w-[135px]">Owner</th>
                  <th className="py-2.5 px-3 w-[125px]">Target Date</th>
                  <th className="py-2.5 px-3 w-[105px]">Priority</th>
                  <th className="py-2.5 px-3 w-[135px]">Repetitive</th>
                  <th className="py-2.5 px-3 w-[120px]">Status</th>
                  <th className="py-2.5 px-3 w-[95px] text-center">Tools</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {/* Inline Quick-Add Row */}
                <tr className="bg-[#FFFBEB] border-b border-[#FFC20E]/50">
                  <td className="py-2 px-3">
                    <select
                      value={newPillar}
                      onChange={(e) => setNewPillar(e.target.value as Pillar)}
                      className="w-full text-xs font-bold font-mono px-2 py-1 rounded border border-gray-300 bg-white text-[#262A2E]"
                    >
                      <option value="Safety">Safety</option>
                      <option value="Sustainability">Sustainability</option>
                      <option value="Quality">Quality</option>
                      <option value="Delivery">Delivery</option>
                      <option value="Cost">Cost</option>
                      <option value="Capital">Capital</option>
                    </select>
                  </td>
                  <td className="py-2 px-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Quick add task or recurring check..."
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newTitle && newOwner) {
                              handleCreateAction(e);
                            }
                          }}
                          className="w-full text-xs font-semibold px-2 py-1 rounded border border-gray-300 bg-white text-[#262A2E] focus:outline-none focus:ring-2 focus:ring-[#FFC20E]"
                        />
                        <VoiceInputButton
                          onTranscript={(txt) => setNewTitle((prev) => (prev ? `${prev} ${txt}` : txt))}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Notes or context..."
                        value={newNotes}
                        onChange={(e) => setNewNotes(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newTitle && newOwner) {
                            handleCreateAction(e);
                          }
                        }}
                        className="w-full text-[10px] px-2 py-0.5 rounded border border-gray-300 bg-white text-[#4B5563] focus:outline-none"
                      />
                    </div>
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      placeholder="Owner..."
                      value={newOwner}
                      onChange={(e) => setNewOwner(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newTitle && newOwner) {
                          handleCreateAction(e);
                        }
                      }}
                      className="w-full text-xs font-semibold px-2 py-1 rounded border border-gray-300 bg-white text-[#262A2E] focus:outline-none focus:ring-2 focus:ring-[#FFC20E]"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="date"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      className="w-full text-xs font-mono px-2 py-1 rounded border border-gray-300 bg-white text-[#262A2E]"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <select
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value as ActionItem['priority'])}
                      className="w-full text-xs font-bold font-mono px-1.5 py-1 rounded border border-gray-300 bg-white text-[#262A2E]"
                    >
                      <option value="critical">Critical</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </td>
                  <td className="py-2 px-3">
                    <select
                      value={newRecurrence}
                      onChange={(e) => setNewRecurrence(e.target.value as RecurrenceFrequency)}
                      className="w-full text-xs font-bold font-mono px-1.5 py-1 rounded border border-gray-300 bg-white text-[#262A2E]"
                    >
                      <option value="none">One-Time</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="biweekly">Bi-Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly</option>
                    </select>
                  </td>
                  <td className="py-2 px-3" colSpan={2}>
                    <button
                      type="button"
                      onClick={handleCreateAction}
                      disabled={!newTitle.trim() || !newOwner.trim()}
                      className={`w-full py-1.5 rounded-lg text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors ${
                        newTitle.trim() && newOwner.trim()
                          ? 'bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] cursor-pointer'
                          : 'bg-gray-200 text-[#9CA3AF] cursor-not-allowed'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Row
                    </button>
                  </td>
                </tr>

                {filteredActions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#6B7280]">
                      <span className="text-xs font-semibold block text-[#262A2E]">
                        No Tasks Match Filters
                      </span>
                      <span className="text-[10px] mt-1 block">
                        Type above to add a new task or adjust your filters.
                      </span>
                    </td>
                  </tr>
                ) : (
                  filteredActions.map((action) => {
                    const hasAttachments = action.attachments && action.attachments.length > 0;
                    const rep = isTaskRepetitive(action);
                    const freq = getTaskFrequency(action);
                    return (
                      <tr key={action.id} className="hover:bg-[#F7F8F9] transition-colors">
                        <td className="py-2.5 px-3">
                          <select
                            value={action.pillar}
                            onChange={(e) => onUpdateActionItem(action.id, { pillar: e.target.value as any })}
                            className="w-full text-[10px] font-bold font-mono px-2 py-1 rounded border border-gray-200 bg-[#F7F8F9] text-[#262A2E] focus:ring-2 focus:ring-[#FFC20E] focus:outline-none cursor-pointer uppercase"
                          >
                            <option value="Safety">Safety</option>
                            <option value="Sustainability">Sustainability</option>
                            <option value="Quality">Quality</option>
                            <option value="Delivery">Delivery</option>
                            <option value="Cost">Cost</option>
                            <option value="Capital">Capital</option>
                          </select>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="flex flex-col gap-1 w-full">
                            <input
                              type="text"
                              value={action.title}
                              onChange={(e) => onUpdateActionItem(action.id, { title: e.target.value })}
                              placeholder="Action description..."
                              className={`w-full text-xs font-semibold bg-transparent border-b border-transparent hover:border-gray-300 focus:border-[#FFC20E] focus:bg-white rounded px-1 py-0.5 focus:outline-none ${
                                action.status === 'resolved'
                                  ? 'line-through text-[#9CA3AF]'
                                  : 'text-[#262A2E]'
                              }`}
                            />
                            <div className="flex items-center gap-1.5 w-full">
                              <input
                                type="text"
                                value={action.notes || ''}
                                onChange={(e) => onUpdateActionItem(action.id, { notes: e.target.value })}
                                placeholder="Add notes..."
                                className="w-full text-[10px] text-[#6B7280] bg-transparent border-b border-transparent hover:border-gray-300 focus:border-[#FFC20E] focus:bg-white rounded px-1 py-0.5 focus:outline-none"
                              />
                              {action.deviationId && (
                                <span className="shrink-0 text-[8px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded uppercase font-mono">
                                  Linked
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1 w-full">
                            <User className="w-3 text-[#9CA3AF] shrink-0" />
                            <input
                              type="text"
                              value={action.owner}
                              onChange={(e) => onUpdateActionItem(action.id, { owner: e.target.value })}
                              placeholder="Owner..."
                              className="w-full text-xs font-semibold bg-transparent border-b border-transparent hover:border-gray-300 focus:border-[#FFC20E] focus:bg-white rounded px-1 focus:outline-none text-[#3A3F45]"
                            />
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <input
                            type="date"
                            value={action.dueDate}
                            onChange={(e) => onUpdateActionItem(action.id, { dueDate: e.target.value })}
                            className="w-full text-xs font-mono bg-transparent border border-transparent hover:border-gray-300 focus:border-[#FFC20E] focus:bg-white rounded px-1 py-0.5 focus:outline-none text-[#4B5563]"
                          />
                        </td>

                        <td className="py-2.5 px-3">
                          <select
                            value={action.priority}
                            onChange={(e) =>
                              onUpdateActionItem(action.id, {
                                priority: e.target.value as ActionItem['priority']
                              })
                            }
                            className={`w-full text-[10px] font-bold font-mono px-1.5 py-1 rounded border focus:outline-none cursor-pointer uppercase ${getPriorityPillClass(
                              action.priority
                            )}`}
                          >
                            <option value="critical">Critical</option>
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                          </select>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="flex flex-col gap-1">
                            <select
                              value={freq}
                              onChange={(e) =>
                                onUpdateActionItem(action.id, {
                                  recurrence: e.target.value as RecurrenceFrequency,
                                  isRepetitive: e.target.value !== 'none'
                                })
                              }
                              className={`w-full text-[10px] font-bold font-mono px-1.5 py-1 rounded border focus:outline-none cursor-pointer ${
                                rep
                                  ? 'bg-[#FFFBEB] border-[#FFC20E] text-[#1F2328]'
                                  : 'bg-white border-gray-200 text-[#6B7280]'
                              }`}
                            >
                              <option value="none">One-Time</option>
                              <option value="daily">Daily</option>
                              <option value="weekly">Weekly</option>
                              <option value="biweekly">Bi-Weekly</option>
                              <option value="monthly">Monthly</option>
                              <option value="quarterly">Quarterly</option>
                            </select>
                            {rep && (action.completedCount || 0) > 0 && (
                              <span className="text-[9px] font-mono text-[#6B7280] px-0.5">
                                {action.completedCount} cycle{(action.completedCount || 0) > 1 ? 's' : ''} done
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <select
                            value={action.status}
                            onChange={(e) => onUpdateActionItem(action.id, { status: e.target.value as any })}
                            className={`w-full text-[10px] font-bold uppercase font-mono px-2 py-1.5 rounded border focus:outline-none cursor-pointer ${
                              action.status === 'resolved'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : action.status === 'in-progress'
                                ? 'bg-[#FFFBEB] border-[#FFC20E] text-[#1F2328]'
                                : 'bg-white border-gray-300 text-[#3A3F45]'
                            }`}
                          >
                            <option value="open">Open</option>
                            <option value="in-progress">In Progress</option>
                            <option value="resolved">Resolved</option>
                          </select>
                        </td>

                        <td className="py-2.5 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {rep && (
                              <button
                                type="button"
                                onClick={() => handleRollCycle(action)}
                                title="Complete cycle & advance to next due date"
                                className="p-1 bg-[#FFFBEB] hover:bg-[#FFC20E] border border-[#FFC20E]/60 text-[#1F2328] rounded transition-colors cursor-pointer"
                              >
                                <RotateCw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setAttachmentAction(action)}
                              title="Attach photo or drawing sketch"
                              className={`p-1 rounded hover:bg-gray-200 cursor-pointer relative ${
                                hasAttachments ? 'text-[#D97706]' : 'text-[#6B7280] hover:text-[#262A2E]'
                              }`}
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              {hasAttachments && (
                                <span className="absolute -top-1 -right-1 bg-[#FFC20E] text-[#1F2328] font-mono text-[8px] font-black w-3.5 h-3.5 rounded-full flex items-center justify-center">
                                  {action.attachments?.length}
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteActionItem(action.id)}
                              className="p-1 hover:bg-rose-50 text-[#6B7280] hover:text-rose-600 rounded transition-colors cursor-pointer"
                              title="Delete Action"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {attachmentAction && (
        <PhotoDrawingAttachmentModal
          title={`Action Item: ${attachmentAction.title}`}
          attachments={attachmentAction.attachments || []}
          onAddAttachment={(att) => {
            if (onAddAttachment) {
              onAddAttachment(attachmentAction.id, att);
            } else {
              onUpdateActionItem(attachmentAction.id, {
                attachments: [
                  ...(attachmentAction.attachments || []),
                  { ...att, id: `att-${Date.now()}`, timestamp: new Date().toISOString() }
                ]
              });
            }
          }}
          onDeleteAttachment={(attId) => {
            if (onDeleteAttachment) {
              onDeleteAttachment(attachmentAction.id, attId);
            } else {
              onUpdateActionItem(attachmentAction.id, {
                attachments: (attachmentAction.attachments || []).filter((a) => a.id !== attId)
              });
            }
          }}
          onClose={() => setAttachmentAction(null)}
        />
      )}
    </div>
  );
}
