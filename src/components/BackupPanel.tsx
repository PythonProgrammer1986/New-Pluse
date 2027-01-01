import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Replace
} from 'lucide-react';
import { SyncMeta } from '../types';
import type { SyncActionResult } from './JsonSyncModal';

interface BackupPanelProps {
  onExport: () => void;
  onImport: (jsonString: string) => boolean;
  onMergeImport?: (jsonString: string) => SyncActionResult;
  onReplaceImport?: (jsonString: string) => boolean;
  onReset: () => void;
  onLoadLinkedOperations?: () => Promise<boolean>;
  onOpenSyncModal?: () => void;
  syncMeta?: SyncMeta;
  unsyncedChanges?: number;
  linkedFileName?: string | null;
  pendingConflictsCount?: number;
}

export default function BackupPanel({
  onExport,
  onImport,
  onMergeImport,
  onReplaceImport,
  onReset,
  onLoadLinkedOperations,
  onOpenSyncModal,
  syncMeta,
  unsyncedChanges = 0,
  linkedFileName,
  pendingConflictsCount = 0
}: BackupPanelProps) {
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [importStatus, setImportStatus] = useState<'idle' | 'success' | 'warn' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');

  const handleMergeFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (onMergeImport) {
        const res = onMergeImport(text);
        if (res.ok) {
          setImportStatus(res.conflictCount && res.conflictCount > 0 ? 'warn' : 'success');
          setStatusMessage(res.message);
          if (!res.conflictCount) {
            setTimeout(() => setImportStatus('idle'), 5000);
          }
        } else {
          setImportStatus('error');
          setStatusMessage(res.message);
        }
      } else {
        const success = onImport(text);
        if (success) {
          setImportStatus('success');
          setStatusMessage('Backup JSON merged safely with your current board.');
          setTimeout(() => setImportStatus('idle'), 4000);
        } else {
          setImportStatus('error');
          setStatusMessage('Invalid file structure. Make sure you are uploading a valid Huddleboard JSON backup.');
        }
      }
    };
    reader.onerror = () => {
      setImportStatus('error');
      setStatusMessage('Failed to read backup file.');
    };
    reader.readAsText(file);

    if (mergeInputRef.current) {
      mergeInputRef.current.value = '';
    }
  };

  const handleReplaceFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const ok = onReplaceImport ? onReplaceImport(text) : onImport(text);
      if (ok) {
        setImportStatus('success');
        setStatusMessage('Entire board replaced with uploaded JSON snapshot.');
        setTimeout(() => setImportStatus('idle'), 4000);
      } else {
        setImportStatus('error');
        setStatusMessage('Invalid file structure. Make sure you are uploading a valid Huddleboard JSON backup.');
      }
    };
    reader.onerror = () => {
      setImportStatus('error');
      setStatusMessage('Failed to read backup file.');
    };
    reader.readAsText(file);

    if (replaceInputRef.current) {
      replaceInputRef.current.value = '';
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#262A2E] text-sm flex items-center gap-2">
            <Download className="w-4 h-4 text-[#262A2E]" />
            Huddleboard Backup &amp; Multi-User JSON Sync
          </h3>
          <p className="text-xs text-gray-500 mt-1">
            Share one JSON backup safely across teammates using smart merge, conflict review, and revision tracking.
          </p>
        </div>

        {onOpenSyncModal && (
          <button
            type="button"
            onClick={onOpenSyncModal}
            className="px-3.5 py-2 bg-[#262A2E] hover:bg-[#3A3F45] text-[#FFC20E] font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Open Team Sync</span>
          </button>
        )}
      </div>

      {/* Live Revision & Sync Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#F7F8F9] border border-gray-200 rounded-xl p-3 text-xs">
        <div>
          <span className="text-[10px] font-mono uppercase text-gray-500 block">Revision</span>
          <span className="font-black text-[#262A2E] font-mono">v{syncMeta?.rev || 1}</span>
        </div>
        <div>
          <span className="text-[10px] font-mono uppercase text-gray-500 block">Last Saved By</span>
          <span className="font-bold text-[#262A2E] truncate block">{syncMeta?.updatedBy || 'Team Lead'}</span>
        </div>
        <div>
          <span className="text-[10px] font-mono uppercase text-gray-500 block">Linked File</span>
          <span className="font-bold text-[#262A2E] truncate block">{linkedFileName || 'Manual JSON'}</span>
        </div>
        <div>
          <span className="text-[10px] font-mono uppercase text-gray-500 block">Status</span>
          <span
            className={`font-bold block ${
              pendingConflictsCount > 0
                ? 'text-rose-600'
                : unsyncedChanges > 0
                  ? 'text-[#B45309]'
                  : 'text-emerald-700'
            }`}
          >
            {pendingConflictsCount > 0
              ? `${pendingConflictsCount} conflict(s)`
              : unsyncedChanges > 0
                ? `${unsyncedChanges} unsaved`
                : 'Synced'}
          </span>
        </div>
      </div>

      {/* Linked Operations Dataset 1-Click Sync */}
      {onLoadLinkedOperations && (
        <div className="bg-[#FFFBEB] border border-[#FFC20E]/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FileText className="w-5 h-5 text-[#262A2E] shrink-0 mt-0.5" />
            <div>
              <span className="text-xs font-bold text-[#262A2E] block">
                Converted Operations Dataset Ready (v5.7.3 → Pulse Board)
              </span>
              <span className="text-[11px] text-gray-600 block mt-0.5 leading-relaxed">
                Includes only data from the latest uploaded JSON (v5.7.3): 13 projects, 12 team members, 43 tasks + 58 SSQDCC + 19 follow-ups, 7 KPIs, 1 OKR, 336 hour bookings, 208 safety logs, agenda, ideas &amp; stand-up notes.
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/converted_daily_pulse_new_format.json"
              download="converted_daily_pulse_board_2026-12-31.json"
              className="px-3.5 py-2 bg-white hover:bg-[#F7F8F9] text-[#262A2E] border border-gray-300 font-bold text-xs rounded-lg shadow-xs cursor-pointer transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Converted JSON</span>
            </a>
            <button
              type="button"
              onClick={async () => {
                const ok = await onLoadLinkedOperations();
                if (ok) {
                  setImportStatus('success');
                  setStatusMessage('Converted Operations Dataset loaded into workspace.');
                  setTimeout(() => setImportStatus('idle'), 4000);
                } else {
                  setImportStatus('error');
                  setStatusMessage('Could not load converted operational dataset.');
                }
              }}
              className="px-4 py-2 bg-[#FFC20E] hover:bg-[#E5AE00] text-[#1F2328] font-bold text-xs rounded-lg shadow-xs cursor-pointer transition-colors"
            >
              Load Operations Data
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        {/* Export Button */}
        <button
          type="button"
          onClick={onExport}
          className="flex flex-col items-center justify-center p-4 bg-[#F7F8F9] border border-gray-200 hover:border-[#FFC20E] hover:bg-[#FFFBEB] rounded-xl text-center group transition-all cursor-pointer"
        >
          <Download className="w-5 h-5 text-[#262A2E] mb-2 group-hover:scale-110 transition-transform" />
          <span className="text-xs font-bold text-[#262A2E]">Export Backup</span>
          <span className="text-[10px] text-gray-500 mt-1">Download state .json</span>
        </button>

        {/* Smart Merge Import Button (Default Safe Multi-User Mode) */}
        <button
          type="button"
          onClick={() => mergeInputRef.current?.click()}
          className="flex flex-col items-center justify-center p-4 bg-[#FFFBEB] border border-[#FFC20E]/70 hover:border-[#E5AE00] hover:bg-[#FEF3C7] rounded-xl text-center group transition-all cursor-pointer"
        >
          <Upload className="w-5 h-5 text-[#1F2328] mb-2 group-hover:scale-110 transition-transform" />
          <span className="text-xs font-bold text-[#1F2328]">Smart Merge JSON</span>
          <span className="text-[10px] text-[#4B5563] mt-1">Combine team edits</span>
        </button>

        {/* Full Replace Button */}
        <button
          type="button"
          onClick={() => replaceInputRef.current?.click()}
          className="flex flex-col items-center justify-center p-4 bg-[#F7F8F9] border border-gray-200 hover:border-gray-400 hover:bg-gray-100 rounded-xl text-center group transition-all cursor-pointer"
        >
          <Replace className="w-5 h-5 text-gray-600 mb-2 group-hover:scale-110 transition-transform" />
          <span className="text-xs font-bold text-[#262A2E]">Replace All</span>
          <span className="text-[10px] text-gray-500 mt-1">Overwrite with .json</span>
        </button>

        <input
          type="file"
          ref={mergeInputRef}
          onChange={handleMergeFileChange}
          accept=".json"
          className="hidden"
        />
        <input
          type="file"
          ref={replaceInputRef}
          onChange={handleReplaceFileChange}
          accept=".json"
          className="hidden"
        />

        {/* Reset Template Button */}
        <button
          type="button"
          onClick={onReset}
          className="flex flex-col items-center justify-center p-4 bg-[#F7F8F9] border border-gray-200 hover:border-rose-400 hover:bg-rose-50/40 rounded-xl text-center group transition-all cursor-pointer"
        >
          <RefreshCw className="w-5 h-5 text-rose-600 mb-2 group-hover:rotate-45 transition-transform" />
          <span className="text-xs font-bold text-[#262A2E]">Reset Template</span>
          <span className="text-[10px] text-gray-500 mt-1">Restore default seed</span>
        </button>
      </div>

      {/* Notifications */}
      {importStatus === 'success' && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2 text-xs text-emerald-800 animate-fade-in">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <div>
            <span className="font-bold block">Sync Complete</span>
            <span className="text-[11px] mt-0.5 block">{statusMessage}</span>
          </div>
        </div>
      )}

      {importStatus === 'warn' && (
        <div className="p-3 bg-[#FFFBEB] border border-[#FFC20E] rounded-lg flex items-start justify-between gap-2 text-xs text-[#92400E] animate-fade-in">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
            <div>
              <span className="font-bold block">Conflicts Need Review</span>
              <span className="text-[11px] mt-0.5 block">{statusMessage}</span>
            </div>
          </div>
          {onOpenSyncModal && (
            <button
              type="button"
              onClick={onOpenSyncModal}
              className="px-2.5 py-1 bg-[#FFC20E] text-[#1F2328] rounded font-bold text-[10px] shrink-0 cursor-pointer"
            >
              Resolve
            </button>
          )}
        </div>
      )}

      {importStatus === 'error' && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800 animate-fade-in">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <div>
            <span className="font-bold block">Action Failed</span>
            <span className="text-[11px] mt-0.5 block">{statusMessage}</span>
          </div>
        </div>
      )}
    </div>
  );
}
