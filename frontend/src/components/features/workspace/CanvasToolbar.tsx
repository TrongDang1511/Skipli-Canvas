import { FC, useState, useRef, useEffect } from 'react';
import { ViewportMode, ViewMode } from '../../../types/chat.types';
import { CanvasEditorMode } from '../../../types/editor.types';
import { cn } from '../../../utils/cn';
import { PublishPopover } from './PublishPopover';
import { FreePublishPopover } from './FreePublishPopover';
import {
  RotateCw,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Eye,
  PenTool,
  Save,
  Code2,
  Monitor,
  Tablet,
  Smartphone,
  Download,
  Layers,
  Undo2,
  Redo2,
  Rocket,
} from 'lucide-react';

interface CanvasToolbarProps {
  // View mode (Preview vs Code)
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;

  // Editor mode (Live Preview vs Visual Edit)
  editorMode: CanvasEditorMode;
  setEditorMode: (mode: CanvasEditorMode) => void;

  // Section Drawer
  isSectionDrawerOpen?: boolean;
  onToggleSectionDrawer?: () => void;

  // Undo / Redo
  canUndo?: boolean;
  canRedo?: boolean;
  undoCount?: number;
  redoCount?: number;
  lastUndoLabel?: string | null;
  lastRedoLabel?: string | null;
  onUndo?: () => void;
  onRedo?: () => void;

  // Save changes
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;

  // Viewport
  viewport: ViewportMode;
  setViewport: (mode: ViewportMode) => void;

  // Actions
  onRefresh: () => void;
  isCheckingS3: boolean;
  onOpenNewTab: () => void;
  onExport: () => void;
  hasStorageError: boolean;
  presignedUrl?: string;
  isStreaming: boolean;

  // One-Click Deploy (Bunny.net CDN)
  publishedUrl?: string;
  publishedVersion?: string;
  currentVersion?: string;
  lastPublishedAt?: string;
  isDeploying?: boolean;
  onDeploy?: () => void;

  // Free Public Site (/site/:slug lưu DB)
  sessionTitle?: string;
  freeSiteUrl?: string;
  freeSiteSlug?: string;
  freeSiteVersion?: string;
  lastFreePublishedAt?: string;
  isPublishingFree?: boolean;
  freeConflictError?: { message: string; suggestions: string[] } | null;
  onClearFreeConflict?: () => void;
  onPublishFree?: (slug: string) => void;
}

export const CanvasToolbar: FC<CanvasToolbarProps> = ({
  viewMode,
  setViewMode,
  editorMode,
  setEditorMode,
  // Section Drawer
  isSectionDrawerOpen,
  onToggleSectionDrawer,
  // Undo / Redo
  canUndo = false,
  canRedo = false,
  undoCount = 0,
  redoCount = 0,
  lastUndoLabel,
  lastRedoLabel,
  onUndo,
  onRedo,
  // Save changes
  isDirty,
  isSaving,
  onSave,
  viewport,
  setViewport,
  onRefresh,
  isCheckingS3,
  onOpenNewTab,
  onExport,
  hasStorageError,
  presignedUrl,
  isStreaming,
  publishedUrl,
  publishedVersion,
  currentVersion,
  lastPublishedAt,
  isDeploying = false,
  onDeploy,
  sessionTitle,
  freeSiteUrl,
  freeSiteSlug,
  freeSiteVersion,
  lastFreePublishedAt,
  isPublishingFree = false,
  freeConflictError,
  onClearFreeConflict,
  onPublishFree,
}) => {
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [isFreePublishOpen, setIsFreePublishOpen] = useState(false);
  const wasDeployingRef = useRef(false);
  const resolvedCurrentVersion = currentVersion || 'v1.1';
  const isOutdatedLive = Boolean(publishedUrl && publishedVersion && publishedVersion !== resolvedCurrentVersion);
  const isOutdatedFree = Boolean(freeSiteUrl && freeSiteVersion && freeSiteVersion !== resolvedCurrentVersion);

  useEffect(() => {
    if (wasDeployingRef.current && !isDeploying && publishedUrl) {
      setIsPublishOpen(true);
    }
    wasDeployingRef.current = Boolean(isDeploying);
  }, [isDeploying, publishedUrl]);

  return (
    <div className="relative mb-2 shrink-0">
      <div className="h-10 bg-white dark:bg-[#0B192C] border border-slate-200/90 dark:border-slate-800 rounded-lg px-2 sm:px-2.5 flex items-center justify-between text-xs text-slate-700 dark:text-stone-300 shadow-xs dark:shadow-md min-w-0 gap-1.5 sm:gap-2 transition-colors duration-200 overflow-x-auto overflow-y-hidden no-scrollbar">
      {/* Cụm trái: Điều khiển chế độ & Viewport */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <button
          onClick={onRefresh}
          title="Reload preview"
          disabled={isCheckingS3}
          className="p-1 text-slate-400 hover:text-slate-800 dark:text-stone-400 dark:hover:text-white rounded transition cursor-pointer disabled:opacity-50"
        >
          <RotateCw className={cn('w-3.5 h-3.5 stroke-[1.75]', isCheckingS3 && 'animate-spin text-[#D4AF37]')} />
        </button>

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {/* 1. Bộ chuyển đổi: [👁️ Preview] vs [✏️ Visual Edit] vs [💻 Code] */}
        <div className="flex items-center bg-slate-100 dark:bg-[#112240] p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80">
          <button
            type="button"
            onClick={() => {
              setViewMode('preview');
              setEditorMode('preview');
            }}
            title="Interactive Preview: Test links, buttons, cart drawers, modals, and tabs"
            className={cn(
              'flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer',
              viewMode === 'preview' && editorMode === 'preview'
                ? 'bg-white dark:bg-[#1E3E62] text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Eye className="w-3 h-3 stroke-[1.75] text-[#D4AF37]" />
            <span className="hidden sm:inline">Preview</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('preview');
              setEditorMode('visual_edit');
            }}
            title="Visual Editor: Click any element, text, button, or image to edit"
            className={cn(
              'flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer',
              viewMode === 'preview' && editorMode === 'visual_edit'
                ? 'bg-[#0B192C] text-[#D4AF37] dark:bg-[#1E3E62] dark:text-[#D4AF37] shadow-xs font-bold ring-1 ring-[#D4AF37]/50'
                : 'text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <PenTool className="w-3 h-3 stroke-[1.75] text-[#D4AF37]" />
            <span className="hidden sm:inline">Edit</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('code')}
            title="View HTML Source Code"
            className={cn(
              'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer',
              viewMode === 'code'
                ? 'bg-white dark:bg-[#1E3E62] text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Code2 className="w-3 h-3 stroke-[1.75] text-slate-500 dark:text-stone-400" />
            <span className="hidden md:inline">Code</span>
          </button>
        </div>

        {/* Nút Cấu Trúc Khối (Section Navigator) */}
        {editorMode === 'visual_edit' && onToggleSectionDrawer && (
          <button
            type="button"
            onClick={onToggleSectionDrawer}
            title="View and reorder layout sections"
            className={cn(
              'flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer border',
              isSectionDrawerOpen
                ? 'bg-[#0B192C] text-[#D4AF37] dark:bg-[#1E3E62] dark:text-[#D4AF37] border-[#D4AF37]/60 shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-stone-300 border-slate-200 dark:border-slate-700 hover:text-slate-950 dark:hover:text-white'
            )}
          >
            <Layers className="w-3.5 h-3.5 stroke-[1.75] text-[#D4AF37]" />
            <span className="hidden 2xl:inline">Sections</span>
          </button>
        )}

        {/* Nút Hoàn Tác & Làm Lại (Undo / Redo) */}
        {editorMode === 'visual_edit' && (
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#112240] p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title={canUndo ? `Undo: ${lastUndoLabel || 'Previous action'} (Ctrl+Z)` : 'Nothing to undo (Ctrl+Z)'}
              className={cn(
                'flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer',
                canUndo
                  ? 'text-slate-700 dark:text-stone-200 hover:bg-white dark:hover:bg-[#1E3E62] hover:text-slate-950 dark:hover:text-white shadow-xs'
                  : 'text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-50'
              )}
            >
              <Undo2 className="w-3.5 h-3.5 stroke-[1.75]" />
              {undoCount > 0 && (
                <span className="text-[9px] font-bold px-1 py-0.2 bg-amber-500/20 text-amber-700 dark:text-[#D4AF37] rounded-full">
                  {undoCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title={canRedo ? `Redo: ${lastRedoLabel || 'Previous undone action'} (Ctrl+Y)` : 'Nothing to redo (Ctrl+Y)'}
              className={cn(
                'flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer',
                canRedo
                  ? 'text-slate-700 dark:text-stone-200 hover:bg-white dark:hover:bg-[#1E3E62] hover:text-slate-950 dark:hover:text-white shadow-xs'
                  : 'text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-50'
              )}
            >
              <Redo2 className="w-3.5 h-3.5 stroke-[1.75]" />
              {redoCount > 0 && (
                <span className="text-[9px] font-bold px-1 py-0.2 bg-amber-500/20 text-amber-700 dark:text-[#D4AF37] rounded-full">
                  {redoCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* 2. Nút Lưu Thay Đổi (Hiển thị khi ở chế độ Chỉnh Sửa) */}
        {editorMode === 'visual_edit' && (
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving || !isDirty}
            title={isDirty ? 'Save changes (Ctrl+S)' : 'All changes saved'}
            className={cn(
              'flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer border shrink-0',
              isDirty
                ? 'bg-[#1E3E62] hover:bg-[#28507e] text-white border-[#16304d] dark:bg-[#1E3E62] dark:hover:bg-[#28507e] dark:border-blue-400/30 shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 opacity-60 cursor-not-allowed'
            )}
          >
            {isSaving ? (
              <Loader2 className="w-3 h-3 stroke-[1.75] animate-spin text-[#D4AF37]" />
            ) : (
              <Save className="w-3 h-3 stroke-[1.75] text-[#D4AF37] dark:text-amber-300" />
            )}
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
            <span className="hidden 2xl:inline">{!isSaving && ' Changes'}</span>
            <kbd className={cn(
              'hidden 2xl:inline text-[9px] font-medium px-1 py-0.2 rounded border transition',
              isDirty
                ? 'bg-white/15 border-white/25 text-white'
                : 'border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
            )}>
              Ctrl+S
            </kbd>
            {isDirty && <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] dark:bg-amber-400 ml-0.5 animate-pulse" />}
          </button>
        )}

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />

        {/* 3. Bộ chọn Viewport (Ẩn trên mobile < sm vì người dùng đang dùng thiết bị thật) */}
        <div className="hidden sm:flex items-center gap-0.5 bg-slate-100 dark:bg-[#112240] p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80 shrink-0">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            title="Desktop"
            className={cn(
              'p-1.5 rounded-md transition cursor-pointer',
              viewport === 'desktop'
                ? 'bg-white dark:bg-[#1E3E62] text-slate-900 dark:text-[#D4AF37] shadow-xs'
                : 'text-slate-400 dark:text-stone-400 hover:text-slate-700 dark:hover:text-white'
            )}
          >
            <Monitor className="w-3.5 h-3.5 stroke-[1.75]" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('tablet')}
            title="Tablet"
            className={cn(
              'p-1.5 rounded-md transition cursor-pointer',
              viewport === 'tablet'
                ? 'bg-white dark:bg-[#1E3E62] text-slate-900 dark:text-[#D4AF37] shadow-xs'
                : 'text-slate-400 dark:text-stone-400 hover:text-slate-700 dark:hover:text-white'
            )}
          >
            <Tablet className="w-3.5 h-3.5 stroke-[1.75]" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            title="Mobile"
            className={cn(
              'p-1.5 rounded-md transition cursor-pointer',
              viewport === 'mobile'
                ? 'bg-white dark:bg-[#1E3E62] text-slate-900 dark:text-[#D4AF37] shadow-xs'
                : 'text-slate-400 dark:text-stone-400 hover:text-slate-700 dark:hover:text-white'
            )}
          >
            <Smartphone className="w-3.5 h-3.5 stroke-[1.75]" />
          </button>
        </div>
      </div>

      {/* Cụm giữa: Địa chỉ URL giả lập - Ẩn khi không đủ không gian hoặc đang ở chế độ Visual Edit */}
      <div className={cn(
        'flex-1 max-w-[180px] xl:max-w-xs min-w-0 mx-2 bg-slate-100 dark:bg-[#112240] border border-slate-200 dark:border-slate-700/80 rounded-md px-2.5 py-1 items-center gap-1.5 text-[11px] text-slate-700 dark:text-stone-300 font-mono shrink-0',
        editorMode === 'visual_edit' ? 'hidden 2xl:flex' : 'hidden xl:flex'
      )}>
        <Globe className="w-3 h-3 stroke-[1.75] text-[#D4AF37] shrink-0" />
        <span className="truncate">https://preview.skipli-canvas.app/landing-page</span>
        {isStreaming && (
          <span className="ml-auto flex items-center gap-1 text-[10px] text-[#D4AF37] font-sans font-medium shrink-0">
            <Loader2 className="w-3 h-3 stroke-[1.75] animate-spin text-[#D4AF37]" />
            <span className="hidden 2xl:inline">Generating...</span>
          </span>
        )}
      </div>

      {/* Cụm phải: Toàn màn hình & Tải HTML */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 ml-auto">
        <button
          onClick={onOpenNewTab}
          disabled={!presignedUrl || hasStorageError}
          title="Open in new tab (Full screen)"
          className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white font-medium transition cursor-pointer px-1.5 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5 stroke-[1.75] text-slate-400 dark:text-stone-400" />
          <span className="hidden 2xl:inline">Full Screen</span>
        </button>

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />

        <button
          onClick={onExport}
          disabled={!presignedUrl}
          title="Download HTML file"
          className="flex items-center gap-1.5 px-2 py-1 bg-[#1E3E62] hover:bg-[#28507e] text-white dark:bg-[#1E3E62] dark:hover:bg-[#28507e] dark:border dark:border-blue-400/30 rounded-md font-semibold text-[11px] transition shadow-xs cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap touch-manipulation shrink-0"
        >
          <Download className="w-3.5 h-3.5 stroke-[1.75] text-[#D4AF37] dark:text-amber-300" />
          <span className="hidden 2xl:inline">Export HTML</span>
          <span className="hidden xl:inline 2xl:hidden">Export</span>
        </button>

        {onPublishFree && (
          <>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
            <button
              type="button"
              data-free-publish-trigger="true"
              onClick={() => {
                setIsPublishOpen(false);
                setIsFreePublishOpen((prev) => !prev);
              }}
              disabled={!presignedUrl || isPublishingFree || isStreaming}
              title={freeSiteUrl ? 'Manage free public site (/site/...)' : 'Publish free public link (/site/...)'}
              className={cn(
                'flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md font-semibold text-[11px] transition shadow-xs cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap touch-manipulation shrink-0 border',
                isOutdatedFree
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 hover:bg-amber-100'
                  : freeSiteUrl
                  ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200 hover:bg-sky-100'
                  : 'bg-white dark:bg-[#112240] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-stone-200 hover:bg-slate-50 dark:hover:bg-[#1a335c]'
              )}
            >
              {isPublishingFree ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                  <span>Saving...</span>
                </>
              ) : isOutdatedFree ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span>Update Free</span>
                </>
              ) : freeSiteUrl ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
                  <span>Free Live</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 stroke-[1.75] text-[#D4AF37]" />
                  <span>Free Live</span>
                </>
              )}
            </button>
          </>
        )}

        {onDeploy && (
          <>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setIsFreePublishOpen(false);
                if (publishedUrl) {
                  setIsPublishOpen((prev) => !prev);
                } else {
                  onDeploy();
                }
              }}
              // Cố ý không đưa isDirty vào disabled để khi user bấm nút, Toast sẽ nhắc lưu (Ctrl+S) rõ ràng
              disabled={!presignedUrl || isDeploying || isStreaming}
              title={publishedUrl ? 'Manage live website' : 'Publish website to a public live link'}
              className={cn(
                'flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md font-semibold text-[11px] transition shadow-xs cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap touch-manipulation shrink-0 border',
                isOutdatedLive
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 hover:bg-amber-100'
                  : publishedUrl
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100'
                  : 'bg-[#1E3E62] hover:bg-[#28507e] border-[#16304d] dark:border-blue-400/30 text-white'
              )}
            >
              {isDeploying ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                  <span>Publishing...</span>
                </>
              ) : isOutdatedLive ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span>Update Live</span>
                </>
              ) : publishedUrl ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live</span>
                </>
              ) : (
                <>
                  <Rocket className="w-3.5 h-3.5 stroke-[1.75] text-[#D4AF37]" />
                  <span>Publish</span>
                </>
              )}
            </button>
          </>
        )}
      </div>
      </div>

      {/* Đặt Popover ngoài thanh scroll ngang để không bị overflow-y-hidden cắt */}
      {onPublishFree && (
        <FreePublishPopover
          isOpen={isFreePublishOpen}
          onClose={() => setIsFreePublishOpen(false)}
          sessionTitle={sessionTitle}
          freeSiteUrl={freeSiteUrl}
          freeSiteSlug={freeSiteSlug}
          freeSiteVersion={freeSiteVersion}
          currentVersion={resolvedCurrentVersion}
          lastFreePublishedAt={lastFreePublishedAt}
          isPublishing={Boolean(isPublishingFree)}
          conflictError={freeConflictError}
          onClearConflict={onClearFreeConflict}
          onPublishFree={onPublishFree}
        />
      )}

      {onDeploy && (
        <PublishPopover
          isOpen={isPublishOpen}
          onClose={() => setIsPublishOpen(false)}
          publishedUrl={publishedUrl}
          publishedVersion={publishedVersion}
          currentVersion={resolvedCurrentVersion}
          lastPublishedAt={lastPublishedAt}
          isDeploying={Boolean(isDeploying)}
          onUpdateLive={onDeploy}
        />
      )}
    </div>
  );
};
