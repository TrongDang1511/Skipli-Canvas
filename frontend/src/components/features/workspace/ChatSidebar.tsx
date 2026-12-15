import { FC, useState, useRef, useEffect, KeyboardEvent } from 'react';
import { ChatMessage } from '../../../types/chat.types';
import { chatService, ChatAssetsPayload } from '../../../services/chat.service';
import { FormattedChatMessage } from '../../ui/FormattedChatMessage';
import { cn } from '../../../utils/cn';
import { useCredit } from '../../../hooks/useCredit';
import { RestaurantAssetsModal, RestaurantAssetsValue } from './RestaurantAssetsModal';
import {
  Sparkles,
  Send,
  Square,
  Wand2,
  Layers,
  Copy,
  Check,
  Pencil,
  RotateCcw,
  Loader2,
  ArrowRight,
  Globe,
  Plus,
  X,
  Image as ImageIcon,
} from 'lucide-react';

interface ChatSidebarProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  isLoadingSession?: boolean;
  sessionId?: string;
  onSendPrompt: (prompt: string, assets?: ChatAssetsPayload) => void;
  onStopGeneration: () => void;
  sessionTitle?: string;
  onStartRollback?: (message: ChatMessage, index: number) => void;
  onRollbackMilestone?: (message: ChatMessage, index: number) => void;
  prefillPrompt?: string;
  width?: number;
  onSwitchToPreview?: () => void;
}

export const ChatSidebar: FC<ChatSidebarProps> = ({
  messages,
  isStreaming,
  isLoadingSession = false,
  sessionId,
  onSendPrompt,
  onStopGeneration,
  sessionTitle,
  onStartRollback,
  onRollbackMilestone,
  prefillPrompt,
  width,
  onSwitchToPreview,
}) => {
  const { credits, openOutOfCreditsModal } = useCredit();
  const [inputText, setInputText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
  const [isAssetsModalOpen, setIsAssetsModalOpen] = useState(false);
  const [attachedAssets, setAttachedAssets] = useState<RestaurantAssetsValue>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isStreaming) {
      setIsContextMenuOpen(false);
    }
  }, [isStreaming]);

  useEffect(() => {
    if (!isContextMenuOpen) return;
    const handleClickOutside = (e: globalThis.MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setIsContextMenuOpen(false);
      }
    };
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setIsContextMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isContextMenuOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  useEffect(() => {
    if (prefillPrompt !== undefined && prefillPrompt !== '') {
      setInputText(prefillPrompt);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto';
          textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`;
          textareaRef.current.focus();
          const len = prefillPrompt.length;
          textareaRef.current.setSelectionRange(len, len);
        }
      }, 50);
    }
  }, [prefillPrompt]);

  const handleCopyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch (err) {
      console.warn('Failed to copy prompt:', err);
    }
  };

  const handleSend = () => {
    if (!inputText.trim() || isStreaming) return;
    // Chặn prompt khi hết tiền (< 1.0 credit) -> Mở modal giải thích
    if (credits < 1.0) {
      openOutOfCreditsModal();
      return;
    }
    const hasAssets = Boolean(attachedAssets.logoS3Key || attachedAssets.menuS3Key);
    onSendPrompt(
      inputText,
      hasAssets
        ? {
            logoS3Key: attachedAssets.logoS3Key,
            logoUrl: attachedAssets.logoUrl,
            menuS3Key: attachedAssets.menuS3Key,
            menuUrl: attachedAssets.menuUrl,
            menuFileName: attachedAssets.menuFileName,
          }
        : undefined
    );
    setInputText('');
    setAttachedAssets({});
    setIsContextMenuOpen(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
  };

  return (
    <aside
      style={typeof window !== 'undefined' && window.innerWidth >= 1024 && width ? { width: `${width}px` } : undefined}
      className="w-full bg-white dark:bg-[#0B192C] border-r border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-stone-100 flex flex-col h-full shrink-0 select-none shadow-xs dark:shadow-xl z-20 transition-colors duration-200"
    >
      <div className="h-12 px-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-stone-300 bg-slate-50/80 dark:bg-[#070F1E]/80">
        <div className="flex items-center gap-2 min-w-0 pr-2">
          {sessionTitle ? (
            <>
              <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-[#D4AF37] shrink-0" />
              <span className="truncate text-navy-900 dark:text-white font-bold" title={sessionTitle}>
                {sessionTitle}
              </span>
            </>
          ) : (
            <>
              <Layers className="w-3.5 h-3.5 text-amber-500 dark:text-[#D4AF37] shrink-0" />
              <span className="truncate">Interaction & Prompt History</span>
            </>
          )}
        </div>
        <span className="text-[10px] text-slate-600 dark:text-stone-400 bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 px-2 py-0.5 rounded font-mono shrink-0">
          {messages.length} steps
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 pb-16 space-y-4 text-xs">
        {isLoadingSession ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center animate-fadeIn select-none">
            <Loader2 className="w-6 h-6 stroke-[2] text-[#D4AF37] animate-spin mb-2.5" />
            <p className="text-xs font-semibold text-slate-800 dark:text-stone-200">
              Loading conversation data...
            </p>
            <p className="text-[11px] text-slate-400 dark:text-stone-500 mt-0.5 font-sans">
              Synchronizing version history
            </p>
          </div>
        ) : (
          messages.map((msg, index) => {
          const isSystem = msg.sender === 'system' || msg.eventType === 'manual_edit';
          const isAi = msg.sender === 'ai';
          const isUser = !isSystem && !isAi;

          return (
            <div key={msg.id} className="space-y-2">
              {/* Nhánh 1: Thẻ mốc hệ thống (Chỉnh sửa Canvas thủ công) - Căn giữa, tối giản, thanh lịch */}
              {isSystem && (
                <div className="flex flex-col items-center my-3 px-1">
                  <div className="w-full flex items-center gap-2 mb-2">
                    <div className="h-[1px] flex-1 bg-slate-200 dark:bg-slate-800" />
                    <span className="text-[10px] font-mono font-medium text-slate-400 dark:text-stone-500 uppercase tracking-wider">
                      Edit Milestone
                    </span>
                    <div className="h-[1px] flex-1 bg-slate-200 dark:bg-slate-800" />
                  </div>

                  <div className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#11213B] border border-slate-200 dark:border-slate-800/80 shadow-2xs flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-700 dark:text-[#D4AF37] border border-amber-500/25 flex items-center justify-center shrink-0">
                        <Pencil className="w-3 h-3" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-xs text-slate-800 dark:text-stone-200 truncate">
                            {msg.text || 'Saved Canvas edits'}
                          </span>
                          {msg.version && (
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-800 dark:text-[#D4AF37] border border-amber-500/30 shrink-0">
                              {msg.version.replace(/\s*\([^)]*\)/g, '').trim()}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 dark:text-stone-500">
                          {msg.time}
                        </span>
                      </div>
                    </div>

                    {onRollbackMilestone && !isStreaming && (
                      <button
                        type="button"
                        onClick={() => onRollbackMilestone(msg, index)}
                        title="Revert to this edit state"
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-stone-300 border border-slate-200 dark:border-slate-700 hover:border-amber-400 hover:text-amber-800 dark:hover:text-[#D4AF37] transition cursor-pointer shrink-0 shadow-2xs active:scale-95"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Revert</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Nhánh 2: Tin nhắn của Người dùng */}
              {isUser && (
                <div className="group flex flex-col items-end">
                  <div className="max-w-[88%] bg-amber-500/10 dark:bg-[#1E3E62] text-slate-900 dark:text-white p-3 rounded-2xl rounded-tr-xs shadow-2xs border border-amber-500/30 dark:border-slate-700/60">
                    {(msg.attachments?.logoUrl || msg.attachments?.menuUrl) && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {msg.attachments.logoUrl && (
                          <a
                            href={msg.attachments.logoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open attached logo"
                            className="group/att flex items-center gap-1.5 p-1.5 pr-2.5 rounded-xl bg-white/80 dark:bg-[#0B192C]/80 border border-emerald-200 dark:border-emerald-700/70 hover:border-amber-500 transition shadow-2xs"
                          >
                            <img
                              src={msg.attachments.logoUrl}
                              alt="Attached Logo"
                              className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 shrink-0"
                            />
                            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Logo
                            </span>
                          </a>
                        )}
                        {msg.attachments.menuUrl && (
                          <a
                            href={msg.attachments.menuUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open attached menu photo"
                            className="group/att flex items-center gap-1.5 p-1.5 pr-2.5 rounded-xl bg-white/80 dark:bg-[#0B192C]/80 border border-amber-200 dark:border-amber-700/70 hover:border-amber-500 transition shadow-2xs"
                          >
                            <img
                              src={msg.attachments.menuUrl}
                              alt="Attached Menu"
                              className="w-8 h-8 rounded-lg object-cover bg-white shrink-0"
                            />
                            <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                              Menu
                            </span>
                          </a>
                        )}
                      </div>
                    )}
                    <p className="leading-relaxed whitespace-pre-wrap select-text font-medium">{msg.text}</p>
                    <span className="text-[10px] text-amber-800/80 dark:text-stone-400 mt-1 block text-right">
                      {msg.time}
                    </span>
                  </div>

                  {/* Hover Action Bar: Copy + Sửa Prompt */}
                  <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150 mt-1 mr-1">
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(msg.id, msg.text)}
                      title="Copy prompt"
                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>

                    {onStartRollback && !isStreaming && (
                      <button
                        type="button"
                        onClick={() => onStartRollback(msg, index)}
                        title="Edit prompt & Rollback to this step"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-navy-900 dark:text-stone-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer flex items-center justify-center border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
                      >
                        <Pencil className="w-3 h-3 text-amber-600 dark:text-[#D4AF37]" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Nhánh 3: Tin nhắn phản hồi của AI */}
              {isAi && (
                <div className="space-y-2">
                  <div className="bg-slate-50 dark:bg-[#0e1e36] border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-xs dark:shadow-md space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-navy-900 dark:text-stone-200 font-semibold text-xs">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-[#D4AF37]" />
                        <span>Skipli AI Builder</span>
                      </div>
                      {msg.version && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-[#D4AF37] border border-amber-500/30 font-semibold">
                          {msg.version.replace(/\s*\([^)]*\)/g, '').trim()}
                        </span>
                      )}
                    </div>

                    {msg.isLoading && (
                      <div className="flex items-center gap-3 p-3 bg-white dark:bg-[#112240] border border-slate-200 dark:border-slate-700/80 rounded-xl">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-500 dark:bg-[#D4AF37] animate-bounce [animation-delay:-0.3s]" />
                          <span className="w-2 h-2 rounded-full bg-amber-500 dark:bg-[#D4AF37] animate-bounce [animation-delay:-0.15s]" />
                          <span className="w-2 h-2 rounded-full bg-amber-500 dark:bg-[#D4AF37] animate-bounce" />
                        </div>
                        <span className="text-xs font-medium text-slate-800 dark:text-stone-200">
                          Skipli AI is processing and generating layout...
                        </span>
                      </div>
                    )}

                    {!msg.isLoading && (
                      <FormattedChatMessage
                        content={chatService.formatChatDisplay(msg.text, msg.version, msg.isLoading)}
                      />
                    )}

                    <div className="pt-1.5 flex items-center justify-end text-[10px] text-slate-400 dark:text-stone-500 border-t border-slate-200/80 dark:border-slate-800">
                      <span>{msg.time}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        }))}
        <div ref={messagesEndRef} />
      </div>

      <div className="relative p-3 pb-safe bg-slate-50 dark:bg-[#070F1E] border-t border-slate-200/90 dark:border-slate-800">
        {/* Nút nổi Floating Action Button (FAB / Bong bóng) trên Mobile để chuyển sang Live Preview với 1 chạm */}
        {onSwitchToPreview && (
          <div className="lg:hidden absolute -top-12 right-3 z-30">
            <button
              type="button"
              onClick={onSwitchToPreview}
              className={cn(
                'flex items-center gap-1.5 px-3.5 py-2 rounded-full shadow-2xl border text-xs font-bold active:scale-95 transition-all cursor-pointer touch-manipulation backdrop-blur-md',
                isStreaming
                  ? 'bg-[#0B192C] text-white border-amber-500/60 shadow-amber-500/20 animate-pulse'
                  : 'bg-[#1E3E62] hover:bg-[#28507e] text-white border-blue-400/40'
              )}
              title="Switch to website preview"
            >
              {isStreaming ? (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] animate-spin shrink-0" />
                  <span>Generating Layout (View)</span>
                  <ArrowRight className="w-3 h-3 text-[#D4AF37] shrink-0" />
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>Preview Web</span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="bg-white dark:bg-[#112240] border border-slate-200 dark:border-slate-700 focus-within:border-amber-500 dark:focus-within:border-[#D4AF37] focus-within:ring-1 focus-within:ring-amber-500/30 rounded-2xl p-2.5 shadow-xs dark:shadow-lg transition">
          <textarea
            ref={textareaRef}
            rows={2}
            value={inputText}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            placeholder="Describe the layout or feature you want to create (e.g., 5-star hotel landing page...)"
            disabled={isStreaming}
            className="w-full resize-none bg-transparent border-0 border-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 text-base md:text-xs text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-400 leading-relaxed max-h-40 font-sans"
          />

          {(attachedAssets.logoUrl || attachedAssets.menuUrl) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2">
              {attachedAssets.logoUrl && (
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <img
                    src={attachedAssets.logoUrl}
                    alt="Logo"
                    className="w-4 h-4 rounded object-contain bg-white shrink-0"
                  />
                  <span>Logo attached</span>
                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() =>
                      setAttachedAssets((prev) => ({ ...prev, logoS3Key: undefined, logoUrl: undefined }))
                    }
                    className="hover:text-red-500 cursor-pointer disabled:opacity-50"
                    title="Remove logo"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {attachedAssets.menuUrl && (
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300 max-w-full">
                  <img
                    src={attachedAssets.menuUrl}
                    alt="Menu"
                    className="w-4 h-4 rounded object-cover bg-white shrink-0"
                  />
                  <span className="truncate max-w-[140px]">
                    Menu: {attachedAssets.menuFileName || 'Photo attached'}
                  </span>
                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() =>
                      setAttachedAssets((prev) => ({
                        ...prev,
                        menuS3Key: undefined,
                        menuUrl: undefined,
                        menuFileName: undefined,
                      }))
                    }
                    className="hover:text-red-500 cursor-pointer shrink-0 disabled:opacity-50"
                    title="Remove menu photo"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700/60 mt-1">
            <div ref={contextMenuRef} className="relative flex items-center gap-2">
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => setIsContextMenuOpen((prev) => !prev)}
                title="Add Context"
                className={cn(
                  'w-7 h-7 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-stone-200 border border-slate-200 dark:border-slate-700 transition shrink-0',
                  isStreaming
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer'
                )}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {isContextMenuOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-60 rounded-xl bg-white dark:bg-[#0F2138] border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50">
                  <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Add Context
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsContextMenuOpen(false);
                      setIsAssetsModalOpen(true);
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 transition cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-amber-500 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-800 dark:text-white">Logo & Menu</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Upload logo & menu photo
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopGeneration}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/30 border border-red-500/40 text-xs font-semibold rounded-xl transition shadow-xs cursor-pointer active:scale-95"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!inputText.trim()}
                  className={cn(
                    'flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl transition shadow-xs active:scale-95',
                    inputText.trim()
                      ? 'bg-[#1E3E62] text-white hover:bg-[#28507e] dark:bg-[#1E3E62] dark:hover:bg-[#28507e] dark:border dark:border-blue-400/30 font-bold cursor-pointer'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-200 dark:border-slate-700'
                  )}
                >
                  <Wand2 className="w-3.5 h-3.5 text-[#D4AF37] dark:text-amber-300" />
                  <span>Generate</span>
                  <Send className="w-3 h-3 ml-0.5 text-[#D4AF37] dark:text-amber-300" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-1.5 text-center text-[10px] text-slate-400 dark:text-stone-500">
          Press <kbd className="px-1 py-0.5 bg-white dark:bg-slate-800 rounded text-[9px] font-mono text-slate-600 dark:text-stone-400 border border-slate-200 dark:border-slate-700">Enter</kbd> to send,{' '}
          <kbd className="px-1 py-0.5 bg-white dark:bg-slate-800 rounded text-[9px] font-mono text-slate-600 dark:text-stone-400 border border-slate-200 dark:border-slate-700">Shift + Enter</kbd> for new line
        </div>
      </div>

      <RestaurantAssetsModal
        isOpen={isAssetsModalOpen}
        sessionId={sessionId}
        initialValue={attachedAssets}
        onClose={() => setIsAssetsModalOpen(false)}
        onApply={setAttachedAssets}
      />
    </aside>
  );
};
