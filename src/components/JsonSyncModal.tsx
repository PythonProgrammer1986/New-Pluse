import React, { useRef, useState } from 'react';
import {
  X,
  RefreshCw,
  Link2,
  Unlink,
  Upload,
  Download,
  AlertTriangle,
  CheckCircle2,
  User,
  FileJson,
  Replace
} from 'lucide-react';
import { SyncConflict, SyncMeta } from '../types';

export interface SyncActionResult {
  ok: boolean;
  message: string;
  added?: number;
  updated?: number;
  deleted?: number;
  conflictCount?: number;
}

interface JsonSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  editorName: string;
  onEditorNameChange: (name: string) => void;
  syncMeta?: SyncMeta;
  unsyncedChanges: number;
  linkedFileName: string | null;
  supportsFileSync: boolean;
  isSyncing: boolean;
  pendingConflicts: SyncConflict[];
  onSyncNow: () => Promise<SyncActionResult>;
  onLinkFile: () => Promise<SyncActionResult>;
  onUnlinkFile: () => void;
  onMergeJson: (jsonString: string) => SyncActionResult;
  onReplaceJson: (jsonString: string) => boolean;
  onExportBackup: () => void;
  onResolveConflict: (conflictId: string, choice: 'local' | 'incoming') => void;
  onResolveAllConflicts: (choice: 'local' | 'incoming') => void;
}

function formatDateTime(iso?: string): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function JsonSyncModal({
  isOpen,
  onClose,
  editorName,
  onEditorNameChange,
  syncMeta,
  unsyncedChanges,
  linkedFileName,
  supportsFileSync,
  isSyncing,
  pendingConflicts,
  onSyncNow,
  onLinkFile,
  onUnlinkFile,
  onMergeJson,
  onReplaceJson,
  onExportBackup,
  onResolveConflict,
  onResolveAllConflicts
}: JsonSyncModalProps) {
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [showReplaceWarning, setShowReplaceWarning] = useState(false);

  if (!isOpen) return null;

  const handleMergeUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      const result = onMergeJson(text);
      if (result.ok) {
        setFeedback({
          type: result.conflictCount && result.conflictCount > 0 ? 'warn' : 'ok',
          text: result.message
        });
      } else {
        setFeedback({ type: 'err', text: result.message });
      }
    };
    reader.onerror = () => setFeedback({ type: 'err', text: 'Failed to read JSON file.' });
    reader.readAsText(file);
    if (mergeInputRef.current) mergeInputRef.current.value = '';
  };

  const handleReplaceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      const ok = onReplaceJson(text);
      if (ok) {
        setShowReplaceWarning(false);
        setFeedback({ type: 'ok', text: 'Full board replaced with uploaded JSON snapshot.' });
      } else {
        setFeedback({ type: 'err', text: 'Invalid JSON backup format.' });
      }
    };
    reader.onerror = () => setFeedback({ type: 'err', text: 'Failed to read JSON file.' });
    reader.readAsText(file);
    if (replaceInputRef.current) replaceInputRef.current.value = '';
  };

  const handleSyncClick = async () => {
    setFeedback(null);
    const res = await onSyncNow();
    setFeedback({
      type: !res.ok ? 'err' : res.conflictCount && res.conflictCount > 0 ? 'warn' : 'ok',
      text: res.message
    });
  };

  const handleLinkClick = async () => {
    setFeedback(null);
    const res = await onLinkFile();
    setFeedback({
      type: !res.ok ? 'err' : res.conflictCount && res.conflictCount > 0 ? 'warn' : 'ok',
      text: res.message
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#262A2E] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FFC20E] text-[#1F2328] flex items-center justify-center shrink-0">
              <FileJson className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-wide uppercase">Team JSON Sync</h2>
              <p className="text-[11px] text-gray-300">
                Smart-merge backup JSON so multiple people never overwrite each other
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white cursor-pointer transition-colors"
            aria-label="Close sync dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Status Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="bg-[#F7F8F9] border border-gray-200 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block font-mono">
                Revision
              </span>
              <span className="text-sm font-black text-[#262A2E] font-mono">
                v{syncMeta?.rev || 1}
              </span>
              <span className="text-[10px] text-gray-500 block truncate mt-0.5">
                Last by {syncMeta?.updatedBy || editorName}
              </span>
            </div>

            <div className="bg-[#F7F8F9] border border-gray-200 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block font-mono">
                Last Synced
              </span>
              <span className="text-xs font-bold text-[#262A2E] block mt-0.5">
                {formatDateTime(syncMeta?.lastSyncedAt)}
              </span>
            </div>

            <div
              className={`border rounded-xl p-3 ${
                pendingConflicts.length > 0
                  ? 'bg-rose-50 border-rose-200'
                  : unsyncedChanges > 0
                    ? 'bg-[#FFFBEB] border-[#FFC20E]/60'
                    : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-600 block font-mono">
                Pending Edits
              </span>
              <span className="text-sm font-black text-[#262A2E] font-mono">
                {pendingConflicts.length > 0
                  ? `${pendingConflicts.length} conflict(s)`
                  : unsyncedChanges > 0
                    ? `${unsyncedChanges} unsaved`
                    : 'Up to date'}
              </span>
            </div>
          </div>

          {/* Editor Name */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-[#F7F8F9] border border-gray-200 rounded-xl p-3">
            <label
              htmlFor="sync-editor-name"
              className="text-xs font-bold text-[#262A2E] flex items-center gap-1.5 shrink-0"
            >
              <User className="w-3.5 h-3.5 text-[#E5AE00]" />
              <span>Your Name:</span>
            </label>
            <input
              id="sync-editor-name"
              type="text"
              value={editorName}
              onChange={(e) => onEditorNameChange(e.target.value)}
              placeholder="e.g. Rahul / Shift Lead"
              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:border-[#FFC20E] text-[#262A2E]"
            />
            <span className="text-[10px] text-gray-500">
              Stamped on every JSON save
            </span>
          </div>

          {/* Conflicts Resolver (shown only when two people edited the exact same item) */}
          {pendingConflicts.length > 0 && (
            <div className="border border-rose-200 bg-rose-50/70 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <h3 className="text-xs font-black text-rose-900 uppercase tracking-wide">
                    {pendingConflicts.length} Simultaneous Edit Conflict(s)
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onResolveAllConflicts('local')}
                    className="px-2.5 py-1 bg-white border border-gray-300 hover:bg-gray-50 text-[#262A2E] rounded-lg text-[10px] font-bold cursor-pointer"
                  >
                    Keep All Mine
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveAllConflicts('incoming')}
                    className="px-2.5 py-1 bg-[#262A2E] hover:bg-[#3A3F45] text-[#FFC20E] rounded-lg text-[10px] font-bold cursor-pointer"
                  >
                    Use All Incoming
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {pendingConflicts.map((c) => (
                  <div
                    key={c.id}
                    className="bg-white border border-rose-200 rounded-lg p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#262A2E] truncate">{c.title}</span>
                      <span className="text-[10px] font-mono uppercase bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                        {c.collection}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="border border-gray-200 rounded-lg p-2 bg-[#F7F8F9] flex flex-col justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold text-gray-500 uppercase block">
                            My Version ({formatDateTime(c.localUpdatedAt)})
                          </span>
                          <p className="text-[11px] text-[#262A2E] mt-0.5 break-words">
                            {c.localSummary}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onResolveConflict(c.id, 'local')}
                          className="w-full py-1 bg-white border border-gray-300 hover:border-[#262A2E] text-[#262A2E] rounded text-[10px] font-bold cursor-pointer"
                        >
                          Keep Mine
                        </button>
                      </div>
                      <div className="border border-[#FFC20E]/60 rounded-lg p-2 bg-[#FFFBEB] flex flex-col justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold text-[#92400E] uppercase block">
                            Incoming ({formatDateTime(c.incomingUpdatedAt)})
                          </span>
                          <p className="text-[11px] text-[#262A2E] mt-0.5 break-words">
                            {c.incomingSummary}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onResolveConflict(c.id, 'incoming')}
                          className="w-full py-1 bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] rounded text-[10px] font-bold cursor-pointer"
                        >
                          Use Incoming
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Direct Shared JSON File Sync */}
          <div className="border border-gray-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black text-[#262A2E] uppercase tracking-wide flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#E5AE00]" />
                  <span>Shared Backup JSON File</span>
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {linkedFileName
                    ? `Linked to "${linkedFileName}" — clicking Sync pulls, smart-merges, and saves back.`
                    : 'Link the JSON file inside your OneDrive, SharePoint, Teams, or shared network folder for 1-click Sync.'}
                </p>
              </div>
              {linkedFileName && (
                <button
                  type="button"
                  onClick={onUnlinkFile}
                  className="px-2.5 py-1 text-[10px] font-bold text-gray-600 hover:text-rose-600 border border-gray-200 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Unlink className="w-3 h-3" />
                  <span>Unlink</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSyncing}
                onClick={handleSyncClick}
                className="px-4 py-2 bg-[#FFC20E] hover:bg-[#E5AE00] disabled:opacity-60 text-[#1F2328] font-black text-xs rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>
                  {isSyncing
                    ? 'Syncing...'
                    : linkedFileName
                      ? 'Sync Now (Merge & Save)'
                      : 'Check Tabs & Refresh'}
                </span>
              </button>

              {supportsFileSync ? (
                <button
                  type="button"
                  onClick={handleLinkClick}
                  className="px-3.5 py-2 bg-[#262A2E] hover:bg-[#3A3F45] text-white font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#FFC20E]" />
                  <span>{linkedFileName ? 'Change Linked File' : 'Link Shared JSON File'}</span>
                </button>
              ) : (
                <span className="text-[11px] text-gray-500">
                  Direct file linking works in Chrome/Edge (not restricted iframes). Use Smart Merge &amp; Export below on any browser.
                </span>
              )}
            </div>
          </div>

          {/* Manual Merge & Export Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => mergeInputRef.current?.click()}
              className="flex flex-col items-start p-4 bg-[#FFFBEB] border border-[#FFC20E]/60 hover:bg-[#FEF3C7] rounded-xl text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 text-xs font-black text-[#1F2328]">
                <Upload className="w-4 h-4" />
                <span>Import &amp; Smart Merge JSON</span>
              </div>
              <span className="text-[11px] text-[#4B5563] mt-1 leading-snug">
                Safely combines a teammate&apos;s JSON with your edits. Keeps new items from both people and flags same-item conflicts.
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onExportBackup();
                setFeedback({
                  type: 'ok',
                  text: 'Exported updated JSON backup and marked local edits as synced.'
                });
              }}
              className="flex flex-col items-start p-4 bg-[#F7F8F9] border border-gray-200 hover:border-[#262A2E] hover:bg-gray-100 rounded-xl text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 text-xs font-black text-[#262A2E]">
                <Download className="w-4 h-4" />
                <span>Export Updated JSON Backup</span>
              </div>
              <span className="text-[11px] text-[#4B5563] mt-1 leading-snug">
                Saves the latest board with revision #{syncMeta?.rev || 1} and your name ({editorName}) for sharing with the team.
              </span>
            </button>
          </div>

          <input
            ref={mergeInputRef}
            type="file"
            accept=".json"
            onChange={handleMergeUpload}
            className="hidden"
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept=".json"
            onChange={handleReplaceUpload}
            className="hidden"
          />

          {/* Secondary: Full Replace */}
          <div className="border-t border-gray-200 pt-3 flex flex-col gap-2">
            {!showReplaceWarning ? (
              <button
                type="button"
                onClick={() => setShowReplaceWarning(true)}
                className="self-start text-[11px] font-semibold text-gray-500 hover:text-rose-600 flex items-center gap-1.5 cursor-pointer"
              >
                <Replace className="w-3.5 h-3.5" />
                <span>Need to overwrite the entire board with a snapshot instead?</span>
              </button>
            ) : (
              <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-rose-800">
                  Full Replace discards local edits not present in the uploaded JSON file.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReplaceWarning(false)}
                    className="px-2.5 py-1 text-[10px] font-bold bg-white border border-gray-300 rounded cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => replaceInputRef.current?.click()}
                    className="px-2.5 py-1 text-[10px] font-bold bg-rose-600 hover:bg-rose-700 text-white rounded cursor-pointer"
                  >
                    Choose JSON to Replace All
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Feedback banner */}
          {feedback && (
            <div
              className={`p-3 rounded-lg border flex items-start gap-2 text-xs ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : feedback.type === 'warn'
                    ? 'bg-[#FFFBEB] border-[#FFC20E] text-[#92400E]'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
