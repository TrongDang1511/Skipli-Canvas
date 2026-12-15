import { FC, useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useSession } from '../contexts/SessionContext';
import { useTheme } from '../contexts/ThemeContext';
import { useChatStream } from '../hooks/useChatStream';
import { useCredit } from '../hooks/useCredit';
import { ViewportMode, ViewMode, ChatMessage } from '../types/chat.types';
import { WorkspaceHeader } from '../components/layout/WorkspaceHeader';
import { HomeDashboard } from '../components/features/workspace/HomeDashboard';
import { ChatSidebar } from '../components/features/workspace/ChatSidebar';
import { CanvasPreview } from '../components/features/workspace/CanvasPreview';
import { CodeViewer } from '../components/features/workspace/CodeViewer';
import { RollbackWarningModal } from '../components/features/workspace/RollbackWarningModal';
import { PricingModal } from '../components/features/payment/PricingModal';
import { OutOfCreditsAlertModal } from '../components/features/payment/OutOfCreditsAlertModal';
import { CreditHistoryModal } from '../components/features/payment/CreditHistoryModal';
import { PaymentSuccessModal } from '../components/features/payment/PaymentSuccessModal';
import { StopConfirmModal, StopActionType } from '../components/features/workspace/StopConfirmModal';
import { FirstTimeLeadModal } from '../components/features/lead/FirstTimeLeadModal';
import { Toast, ToastType } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { sessionApi } from '../services/session.api';
import { chatService, ChatAssetsPayload } from '../services/chat.service';
import { storageService } from '../services/storage.service';
import { cn } from '../utils/cn';

export const WorkspacePreviewPage: FC = () => {
  const { user, updateUser } = useAuth();
  const { theme } = useTheme();
  const { sessionId: routeSessionId, tab: routeTab } = useParams<{ sessionId?: string; tab?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const paymentHandledRef = useRef<boolean>(false);

  const {
    credits,
    refreshBalance,
    updateCreditsDirectly,
    openPricingModal,
    openSuccessModal,
    openOutOfCreditsModal,
  } = useCredit();

  const {
    sessions,
    activeSession,
    activeSessionId,
    isLoadingSession,
    setActiveSessionId,
    selectSession,
    fetchSessions,
    fetchStorageFiles,
    fetchGroupedStorageFiles,
    updateActiveSessionLatestHtml,
    updateSessionMetadata,
    renameSession,
  } = useSession();

  const currentSession = activeSession || sessions.find((s) => s.id === (routeSessionId || activeSessionId));
  const activeSessionData = currentSession || activeSession;
  const currentVersionTag =
    activeSessionData?.versionCount && activeSessionData.versionCount > 0
      ? `v1.${activeSessionData.versionCount}`
      : 'v1.1';

  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [viewMode, setViewMode] = useState<ViewMode>(routeTab === 'code' ? 'code' : 'preview');
  const [mobileTab, setMobileTab] = useState<'chat' | 'preview'>('preview');
  const [rollbackTarget, setRollbackTarget] = useState<{
    message: ChatMessage;
    index: number;
    type?: 'prompt' | 'milestone';
  } | null>(null);
  const [isRollbacking, setIsRollbacking] = useState<boolean>(false);
  const [isDeploying, setIsDeploying] = useState<boolean>(false);
  const [isPublishingFree, setIsPublishingFree] = useState<boolean>(false);
  const [freeConflictError, setFreeConflictError] = useState<{ message: string; suggestions: string[] } | null>(null);
  const [prefillPrompt, setPrefillPrompt] = useState<string>('');
  const [isFirstTimeLeadModalOpen, setIsFirstTimeLeadModalOpen] = useState(false);
  const [toastInfo, setToastInfo] = useState<{
    isOpen: boolean;
    type?: ToastType;
    title?: string;
    message: string;
  }>({
    isOpen: false,
    message: '',
  });

  // Quản lý kéo thả tùy chỉnh độ rộng giữa Chat và Preview
  const DEFAULT_CHAT_WIDTH = 400;
  const MIN_CHAT_WIDTH = 280;
  const MAX_CHAT_WIDTH = 750;

  const [chatWidth, setChatWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('skipli_workspace_chat_width');
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= MIN_CHAT_WIDTH && parsed <= MAX_CHAT_WIDTH) {
          return parsed;
        }
      }
    } catch {
      // Ignore localStorage error
    }
    return DEFAULT_CHAT_WIDTH;
  });

  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const maxAllowed = Math.min(MAX_CHAT_WIDTH, window.innerWidth * 0.65);
      const newWidth = Math.max(MIN_CHAT_WIDTH, Math.min(e.clientX, maxAllowed));
      setChatWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      try {
        localStorage.setItem('skipli_workspace_chat_width', chatWidth.toString());
      } catch {
        // Ignore
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, chatWidth]);

  const handleMouseDownResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDoubleClickReset = () => {
    setChatWidth(DEFAULT_CHAT_WIDTH);
    try {
      localStorage.setItem('skipli_workspace_chat_width', DEFAULT_CHAT_WIDTH.toString());
    } catch {
      // Ignore
    }
  };

  const {
    messages,
    hasStartedChat,
    isStreaming,
    extractedHtml,
    presignedUrl,
    sendPrompt,
    stopGeneration,
    resetCanvas,
    loadSession,
    updateExtractedHtml,
    applyRollback,
    discardLocalTurn,
  } = useChatStream({
    onTurnComplete: async (newOrExistingSessionId, newHtml, creditsRemaining) => {
      await Promise.all([fetchSessions(), fetchStorageFiles(), fetchGroupedStorageFiles()]);
      if (newOrExistingSessionId) {
        setActiveSessionId(newOrExistingSessionId);
        if (routeSessionId !== newOrExistingSessionId) {
          navigate(`/workspace/${newOrExistingSessionId}`, { replace: true });
        }
      }
      if (newHtml) {
        updateActiveSessionLatestHtml(newHtml);
      }
      if (creditsRemaining !== undefined) {
        updateCreditsDirectly(creditsRemaining);
      }
      // Lead Capture Dual Trigger 1: Trigger after turn completes with valid HTML
      if (user && user.hasSubmittedLead !== true && newHtml && newHtml.trim().length > 200) {
        setIsFirstTimeLeadModalOpen(true);
      }
    },
  });

  // Tự động mở bảng giá nâng cấp Credit khi user bấm link từ email (/dashboard?upgrade=true)
  useEffect(() => {
    if (searchParams.get('upgrade') !== 'true') return;

    openPricingModal();
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('upgrade');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, openPricingModal]);

  // Tự động lắng nghe kết quả thanh toán từ Stripe Checkout redirect về (chạy duy nhất 1 lần khi có param)
  useEffect(() => {
    const paymentStatus = searchParams.get('payment');
    const sessionId = searchParams.get('session_id');

    if (!paymentStatus) {
      paymentHandledRef.current = false;
      return;
    }

    if (!paymentHandledRef.current) {
      paymentHandledRef.current = true;

      if (paymentStatus === 'success') {
        // Lấy thông tin gói từ URL params hoặc fallback sang sessionStorage
        const urlPlanName = searchParams.get('plan_name');
        const urlCredits = searchParams.get('credits');
        let planName = urlPlanName ? decodeURIComponent(urlPlanName) : '';
        let creditsAdded = urlCredits ? parseInt(urlCredits, 10) : 0;

        if (!planName || !creditsAdded) {
          const pendingRaw = sessionStorage.getItem('pending_payment_plan');
          if (pendingRaw) {
            try {
              const pendingData = JSON.parse(pendingRaw);
              planName = planName || pendingData.planName;
              creditsAdded = creditsAdded || pendingData.creditsAdded;
            } catch {
              // ignore
            }
          }
        }
        sessionStorage.removeItem('pending_payment_plan');

        refreshBalance();
        openSuccessModal({
          planName: planName || 'Pro Studio',
          creditsAdded: creditsAdded || 300,
          sessionId: sessionId || undefined
        });
      } else if (paymentStatus === 'cancelled') {
        sessionStorage.removeItem('pending_payment_plan');
        setToastInfo({
          isOpen: true,
          type: 'info',
          title: 'Payment Cancelled',
          message: 'Stripe transaction was safely cancelled. Your account has not been charged.'
        });
      }

      // Xóa query params trên URL ngay lập tức để tránh lặp lại
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, refreshBalance, openSuccessModal]);

  // Tự động đồng bộ URL params -> load session
  useEffect(() => {
    if (routeSessionId) {
      if (routeSessionId !== activeSessionId) {
        selectSession(routeSessionId).then((detail) => {
          if (detail) {
            loadSession(
              detail.messages || [],
              detail.session.latestHtml || '',
              detail.session.presignedUrl
            );
          }
        });
      }
    } else {
      if (activeSessionId) {
        resetCanvas();
        setActiveSessionId(null);
      }
    }
  }, [routeSessionId]);

  // Đồng bộ tab trên URL -> viewMode
  useEffect(() => {
    if (routeTab === 'code') {
      setViewMode('code');
    } else {
      setViewMode('preview');
    }
  }, [routeTab]);

  const handleSetViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    const targetId = routeSessionId || activeSessionId;
    if (targetId) {
      if (mode === 'code') {
        navigate(`/workspace/${targetId}/code`, { replace: true });
      } else {
        navigate(`/workspace/${targetId}`, { replace: true });
      }
    }
  };

  const handleSaveHtml = async (cleanHtml: string) => {
    if (!activeSessionId) {
      setToastInfo({
        isOpen: true,
        type: 'error',
        title: 'No Active Session',
        message: 'Please start or select a project before saving.',
      });
      return;
    }

    try {
      const result = await sessionApi.overwriteCanvas(activeSessionId, cleanHtml);
      updateExtractedHtml(result.cleanHtml);
      updateActiveSessionLatestHtml(result.cleanHtml);

      // Cập nhật lại session detail và storage để thẻ mốc và version mới hiển thị ngay
      const [detail] = await Promise.all([
        selectSession(activeSessionId),
        fetchStorageFiles(),
        fetchGroupedStorageFiles(),
      ]);

      if (detail) {
        loadSession(
          detail.messages || [],
          detail.session.latestHtml || '',
          detail.session.presignedUrl
        );
      }

      setToastInfo({
        isOpen: true,
        type: 'success',
        title: 'Saved Successfully',
        message: 'All changes on the website have been saved.',
      });
    } catch (err: unknown) {
      const msg = (err as any)?.response?.data?.error || (err instanceof Error ? err.message : 'Failed to save website changes');
      setToastInfo({
        isOpen: true,
        type: 'error',
        title: 'Save Failed',
        message: msg,
      });
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    const detail = await selectSession(sessionId);
    if (detail) {
      loadSession(
        detail.messages || [],
        detail.session.latestHtml || '',
        detail.session.presignedUrl
      );
      if (routeSessionId !== sessionId) {
        navigate(`/workspace/${sessionId}`);
      }
    }
  };

  const handleSendPrompt = async (promptText: string, assets?: ChatAssetsPayload) => {
    // Chặn prompt khi hết tiền (< 1.0 credit) -> Mở modal giải thích
    if (credits < 1.0) {
      openOutOfCreditsModal();
      return;
    }
    setMobileTab('chat');
    // Trừ tạm 1.0 credit ngay lập tức trên UI (Optimistic Hold) để đồng bộ thời gian thực với sổ cái backend
    updateCreditsDirectly(Math.max(0, credits - 1.0));
    try {
      await sendPrompt(promptText, activeSessionId || undefined, assets);
    } catch {
      // Nếu có lỗi mạng hoặc bị reject, hoàn lại số dư chính xác từ database
      refreshBalance();
    }
  };

  const handleStartRollback = (message: ChatMessage, index: number) => {
    setRollbackTarget({ message, index, type: 'prompt' });
  };

  const handleStartRollbackMilestone = (message: ChatMessage, index: number) => {
    setRollbackTarget({ message, index, type: 'milestone' });
  };

  const handleConfirmRollback = async () => {
    if (!activeSessionId || !rollbackTarget) return;

    if (isStreaming) {
      stopGeneration();
    }

    // Nếu là lượt chat nháp ở client (chưa lưu vào DB do bị Stop hoặc lỗi giữa chừng)
    // -> Chỉ cắt bỏ tin nhắn nháp trên UI và điền lại prompt, KHÔNG gọi Backend xóa bản HTML cũ
    if (rollbackTarget.type === 'prompt' && rollbackTarget.message.id.startsWith('user-')) {
      discardLocalTurn(rollbackTarget.message.id);
      setPrefillPrompt(rollbackTarget.message.text);
      setToastInfo({
        isOpen: true,
        type: 'success',
        title: 'Prompt Restored',
        message: 'Draft turn removed. Your prompt has been restored in the chat input while keeping the current website intact!',
      });
      setRollbackTarget(null);
      return;
    }

    try {
      setIsRollbacking(true);

      // Nhánh 1: Khôi phục về mốc chỉnh sửa thủ công (Cách B)
      if (rollbackTarget.type === 'milestone') {
        const result = await sessionApi.rollbackMilestone(
          activeSessionId,
          rollbackTarget.message.id
        );

        // Giữ lại thẻ mốc sửa tay này trong messages
        applyRollback(rollbackTarget.message.id, result.restoredHtml, result.presignedUrl, true);
        updateActiveSessionLatestHtml(result.restoredHtml || '', result.presignedUrl || '');
        fetchSessions();
        fetchGroupedStorageFiles();

        setToastInfo({
          isOpen: true,
          type: 'success',
          title: 'Milestone Restored',
          message: result.restoredVersion
            ? `Reverted website layout to version ${result.restoredVersion}!`
            : 'Reverted website to manual edit milestone!',
        });
        setRollbackTarget(null);
        return;
      }

      // Nhánh 2: Khôi phục về lượt chat của người dùng (Rollback User Turn)
      const result = await sessionApi.rollbackUserTurn(
        activeSessionId,
        rollbackTarget.message.id,
        rollbackTarget.message.text
      );

      applyRollback(rollbackTarget.message.id, result.restoredHtml, result.presignedUrl, false);
      updateActiveSessionLatestHtml(result.restoredHtml || '', result.presignedUrl || '');
      fetchSessions();
      fetchGroupedStorageFiles();

      // Tự động điền câu prompt cũ vào ô nhập liệu
      setPrefillPrompt(rollbackTarget.message.text);

      setToastInfo({
        isOpen: true,
        type: 'success',
        title: 'Rollback Successful',
        message: result.restoredVersion
          ? `Reverted to version ${result.restoredVersion}. The prompt has been restored in the chat input!`
          : 'Reverted to initial state. You can edit the prompt and regenerate immediately!',
      });
      setRollbackTarget(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to rollback to previous version';
      setToastInfo({
        isOpen: true,
        type: 'error',
        title: 'Rollback Failed',
        message: msg,
      });
    } finally {
      setIsRollbacking(false);
    }
  };

  const isWorkspaceEditorOpen = Boolean(routeSessionId || activeSessionId || hasStartedChat);

  // Lead Capture Dual Trigger 2: Trigger ONLY when inside Workspace Editor (never on HomeDashboard)
  useEffect(() => {
    if (!isWorkspaceEditorOpen) {
      setIsFirstTimeLeadModalOpen(false);
      return;
    }
    const html = extractedHtml || currentSession?.latestHtml;
    const hasWebsite = Boolean(
      (html && html.trim().length > 200) ||
      presignedUrl ||
      currentSession?.presignedUrl
    );
    if (user && user.hasSubmittedLead !== true && hasWebsite) {
      setIsFirstTimeLeadModalOpen(true);
    }
  }, [
    isWorkspaceEditorOpen,
    user?.hasSubmittedLead,
    extractedHtml,
    currentSession?.latestHtml,
    presignedUrl,
    currentSession?.presignedUrl,
  ]);

  const handleExportHtml = async () => {
    if (user && user.hasSubmittedLead !== true) {
      setIsFirstTimeLeadModalOpen(true);
      return;
    }

    let htmlToExport = extractedHtml;
    if (!htmlToExport) {
      const targetUrl = presignedUrl || activeSession?.presignedUrl;
      if (targetUrl) {
        try {
          const res = await fetch(targetUrl, { cache: 'no-store' });
          if (res.ok) htmlToExport = await res.text();
        } catch {
          // Bỏ qua nếu không fetch được từ presignedUrl
        }
      }
    }

    if (!htmlToExport) return;

    const exportHtml = await storageService.inlineHtmlImages(htmlToExport);
    const safeTitle = (activeSession?.title || 'skipli_canvas_website').replace(/[^a-z0-9-_]/gi, '_');
    const blob = new Blob([exportHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDeployToBunny = async (isDirtyFromCanvas?: boolean) => {
    // 1. Chặn nếu đang sửa tay ở Visual Editor mà chưa bấm Save (Ctrl+S)
    if (isDirtyFromCanvas) {
      setToastInfo({
        isOpen: true,
        type: 'info',
        title: 'Unsaved Changes',
        message: 'Please save your visual edits (Ctrl+S) before publishing to live.',
      });
      return;
    }

    // 2. Chặn Lead Gate giống Export HTML
    if (user && user.hasSubmittedLead !== true) {
      setIsFirstTimeLeadModalOpen(true);
      return;
    }

    const targetId = currentSession?.id || activeSessionId || routeSessionId;
    if (!targetId) return;

    try {
      setIsDeploying(true);
      const result = await sessionApi.deploySession(targetId);

      // Cập nhật thẳng state local (0ms, không gọi selectSession làm chớp loading màn hình)
      updateSessionMetadata(targetId, {
        publishedUrl: result.publishedUrl,
        publishedSlug: result.publishedSlug,
        publishedVersion: result.publishedVersion,
        lastPublishedAt: result.lastPublishedAt,
      });

      setToastInfo({
        isOpen: true,
        type: 'success',
        title: result.isUpdate ? 'Live Website Updated!' : 'Website Published!',
        message: result.purgeSucceeded
          ? `Your website is live at ${result.publishedUrl}`
          : `Uploaded to ${result.publishedUrl} (CDN cache purge may take a few seconds).`,
      });
    } catch (err: unknown) {
      const msg =
        (err as any)?.response?.data?.error ||
        (err instanceof Error ? err.message : 'Failed to publish website.');
      setToastInfo({
        isOpen: true,
        type: 'error',
        title: 'Publish Failed',
        message: msg,
      });
    } finally {
      setIsDeploying(false);
    }
  };

  useEffect(() => {
    setFreeConflictError(null);
  }, [activeSessionData?.id]);

  const handlePublishFreeSite = async (slug: string, isDirtyFromCanvas?: boolean) => {
    // 1. Chặn nếu đang sửa tay ở Visual Editor mà chưa bấm Save (Ctrl+S)
    if (isDirtyFromCanvas) {
      setToastInfo({
        isOpen: true,
        type: 'info',
        title: 'Unsaved Changes',
        message: 'Please save your visual edits (Ctrl+S) before updating your free public site.',
      });
      return;
    }

    // 2. Chặn Lead Gate giống Export HTML & Bunny Deploy
    if (user && user.hasSubmittedLead !== true) {
      setIsFirstTimeLeadModalOpen(true);
      return;
    }

    const targetId = currentSession?.id || activeSessionId || routeSessionId;
    if (!targetId) return;

    try {
      setIsPublishingFree(true);
      setFreeConflictError(null);
      const result = await sessionApi.publishFreeSite(targetId, slug);

      updateSessionMetadata(targetId, {
        freeSiteUrl: result.freeSiteUrl,
        freeSiteSlug: result.freeSiteSlug,
        freeSiteVersion: result.freeSiteVersion,
        lastFreePublishedAt: result.lastFreePublishedAt,
      });

      setToastInfo({
        isOpen: true,
        type: 'success',
        title: result.isUpdate ? 'Free Public Site Updated!' : 'Free Website Live!',
        message: `Anyone can view your website at ${result.freeSiteUrl}`,
      });
    } catch (err: unknown) {
      const resp = (err as any)?.response;
      if (resp?.status === 409 && resp?.data?.code === 'SLUG_CONFLICT') {
        setFreeConflictError({
          message: resp.data.error,
          suggestions: Array.isArray(resp.data.suggestions) ? resp.data.suggestions : [],
        });
        return;
      }

      const msg = resp?.data?.error || (err instanceof Error ? err.message : 'Failed to publish free website.');
      // Hiển thị lỗi 400/500 ngay bên trong FreePublishPopover để user thấy rõ nguyên nhân tại chỗ
      setFreeConflictError({
        message: msg,
        suggestions: [],
      });
      setToastInfo({
        isOpen: true,
        type: 'error',
        title: 'Publish Free Failed',
        message: msg,
      });
    } finally {
      setIsPublishingFree(false);
    }
  };

  const handleLeadSuccess = (data: { phone: string }) => {
    setIsFirstTimeLeadModalOpen(false);
    updateUser({
      hasSubmittedLead: true,
      phone: data.phone,
      phoneVerified: true,
    });
    setToastInfo({
      isOpen: true,
      type: 'success',
      title: 'Website Unlocked!',
      message: 'Congratulations! Your full preview, code inspector, and export features are now ready to use.',
    });
  };

  const handleBackToDashboard = () => {
    resetCanvas();
    setActiveSessionId(null);
    navigate('/dashboard');
  };

  // State quản lý Modal xác nhận Dừng tiến trình / Tạo dự án mới khi AI đang chạy
  const [stopConfirm, setStopConfirm] = useState<{
    isOpen: boolean;
    actionType: StopActionType;
  }>({
    isOpen: false,
    actionType: 'stop',
  });
  const [isStopping, setIsStopping] = useState<boolean>(false);

  const handleRequestStop = () => {
    if (isStreaming) {
      setStopConfirm({ isOpen: true, actionType: 'stop' });
    } else {
      stopGeneration();
    }
  };

  const handleRequestBackToDashboard = () => {
    if (isStreaming) {
      setStopConfirm({ isOpen: true, actionType: 'dashboard' });
    } else {
      handleBackToDashboard();
    }
  };

  const handleRequestNewProject = () => {
    if (isStreaming) {
      setStopConfirm({ isOpen: true, actionType: 'new_project' });
    } else {
      handleBackToDashboard();
    }
  };

  const handleConfirmStopAction = async () => {
    setIsStopping(true);
    try {
      // 1. Dừng streaming và abort client fetch ngay lập tức
      stopGeneration();

      // 2. Tự động khôi phục tạm 1.0 credit trực tiếp trên UI
      updateCreditsDirectly(credits + 1.0);

      // 3. Gọi API dừng và hoàn vé hold PENDING (nếu có)
      await chatService.stopChat();

      // 4. Đồng bộ lại số dư chính thức từ Database
      await refreshBalance();

      const prevAction = stopConfirm.actionType;
      setStopConfirm((prev) => ({ ...prev, isOpen: false }));

      setToastInfo({
        isOpen: true,
        type: 'info',
        title: 'Generation Stopped & Refunded',
        message: 'Website generation was safely stopped. 1.0 credit has been refunded to your account.',
      });

      // 5. Nếu hành động là chuyển sang New Project hoặc Dashboard -> chuyển trang
      if (prevAction === 'new_project' || prevAction === 'dashboard') {
        handleBackToDashboard();
      }
    } catch (err) {
      console.error('[WorkspacePreviewPage] Lỗi khi dừng tiến trình:', err);
    } finally {
      setIsStopping(false);
    }
  };

  return (
    <div
      className={cn(
        'min-h-dvh h-dvh w-full flex flex-col overflow-hidden font-sans transition-colors duration-200',
        theme === 'dark' ? 'dark bg-[#0B192C] text-stone-100' : 'light bg-[#FAF9F6] text-slate-900'
      )}
    >
      {!isWorkspaceEditorOpen ? (
        /* MÀN HÌNH 1: DASHBOARD (Quản lý tất cả Projects & Storage theo chuẩn Lovable) */
        <HomeDashboard
          userName={user?.name || user?.email?.split('@')[0]}
          onStartChat={handleSendPrompt}
          onSelectSession={handleSelectSession}
          isStreaming={isStreaming}
        />
      ) : (
        /* MÀN HÌNH 2: WORKSPACE EDITOR (Chỉ dành riêng cho 1 Project - Không gian làm việc tối đa) */
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {/* Header trên cùng của Workspace Editor: Logo SkipliCanvas (click -> Back to Dashboard) */}
          <WorkspaceHeader
            sessionTitle={currentSession?.title}
            activeVersion={currentSession?.versionCount ? `v1.${currentSession.versionCount}` : undefined}
            onBackToDashboard={handleRequestBackToDashboard}
            onNewProject={handleRequestNewProject}
            onRenameTitle={async (newTitle: string) => {
              if (activeSessionId) {
                await renameSession(activeSessionId, newTitle);
              }
            }}
            mobileTab={mobileTab}
            onSelectMobileTab={setMobileTab}
            isStreaming={isStreaming}
          />

          {/* 2 Cột Làm Việc Tập Trung: Chat Bên Trái & Live Preview / Code Bên Phải có thể Kéo Resize */}
          <div
            className={cn(
              'flex-1 flex overflow-hidden relative transition-all duration-500',
              isFirstTimeLeadModalOpen && 'filter blur-md pointer-events-none select-none'
            )}
          >
            {/* Khung Chat Riêng Của Dự Án */}
            <div
              className={cn(
                'h-full flex-col shrink-0',
                mobileTab === 'chat' ? 'flex w-full' : 'hidden lg:flex'
              )}
              style={typeof window !== 'undefined' && window.innerWidth >= 1024 && chatWidth ? { width: `${chatWidth}px` } : undefined}
            >
              <ChatSidebar
                width={chatWidth}
                sessionId={activeSessionId || undefined}
                messages={messages}
                isStreaming={isStreaming}
                isLoadingSession={isLoadingSession}
                onSendPrompt={handleSendPrompt}
                onStopGeneration={handleRequestStop}
                sessionTitle={currentSession?.title}
                onStartRollback={handleStartRollback}
                onRollbackMilestone={handleStartRollbackMilestone}
                prefillPrompt={prefillPrompt}
                onSwitchToPreview={() => setMobileTab('preview')}
              />
            </div>

            {/* Thanh Kéo Tinh Chỉnh Kích Thước (Draggable Resizer) - Chỉ kích hoạt trên Desktop */}
            <div
              onMouseDown={handleMouseDownResize}
              onDoubleClick={handleDoubleClickReset}
              className={cn(
                'relative hidden lg:flex items-center justify-center w-2 -ml-1 z-30 group cursor-col-resize select-none transition-colors shrink-0',
                isDragging
                  ? 'bg-[#1E3E62] dark:bg-[#D4AF37]'
                  : 'bg-transparent hover:bg-[#1E3E62]/30 dark:hover:bg-[#D4AF37]/30'
              )}
              title="Drag to resize panels (Double click to reset to 400px)"
            >
              {/* Đường kẻ trung tâm */}
              <div
                className={cn(
                  'w-[2px] h-full transition-colors',
                  isDragging
                    ? 'bg-[#1E3E62] dark:bg-[#D4AF37]'
                    : 'bg-slate-200 dark:bg-slate-800 group-hover:bg-[#1E3E62] dark:group-hover:bg-[#D4AF37]'
                )}
              />
              {/* Grip Indicator dạng viên thuốc có chấm */}
              <div
                className={cn(
                  'absolute w-1.5 h-8 rounded-full transition-all duration-150 shadow-xs flex flex-col items-center justify-center gap-0.5',
                  isDragging
                    ? 'bg-[#1E3E62] dark:bg-[#D4AF37] scale-110'
                    : 'bg-slate-300 dark:bg-slate-700 group-hover:bg-[#1E3E62] dark:group-hover:bg-[#D4AF37]'
                )}
              >
                <div className="w-0.5 h-0.5 rounded-full bg-white dark:bg-slate-950" />
                <div className="w-0.5 h-0.5 rounded-full bg-white dark:bg-slate-950" />
                <div className="w-0.5 h-0.5 rounded-full bg-white dark:bg-slate-950" />
              </div>
            </div>

            {/* Khung Live Preview Canvas hoặc Code Viewer Cực Rộng Rãi */}
            <div
              className={cn(
                'flex-1 min-w-0 h-full overflow-hidden',
                mobileTab === 'preview' ? 'flex' : 'hidden lg:flex'
              )}
            >
              {viewMode === 'preview' ? (
                <CanvasPreview
                  sessionId={currentSession?.id || activeSessionId || routeSessionId}
                  presignedUrl={presignedUrl || activeSession?.presignedUrl}
                  htmlContent={extractedHtml || activeSession?.latestHtml}
                  onSaveHtml={handleSaveHtml}
                  viewport={viewport}
                  setViewport={setViewport}
                  viewMode={viewMode}
                  setViewMode={handleSetViewMode}
                  onExport={handleExportHtml}
                  isStreaming={isStreaming}
                  isLoadingSession={isLoadingSession}
                  onSwitchToChat={() => setMobileTab('chat')}
                  publishedUrl={activeSessionData?.publishedUrl}
                  publishedVersion={activeSessionData?.publishedVersion}
                  currentVersion={currentVersionTag}
                  lastPublishedAt={activeSessionData?.lastPublishedAt}
                  isDeploying={isDeploying}
                  onDeploy={handleDeployToBunny}
                  sessionTitle={activeSessionData?.title}
                  freeSiteUrl={activeSessionData?.freeSiteUrl}
                  freeSiteSlug={activeSessionData?.freeSiteSlug}
                  freeSiteVersion={activeSessionData?.freeSiteVersion}
                  lastFreePublishedAt={activeSessionData?.lastFreePublishedAt}
                  isPublishingFree={isPublishingFree}
                  freeConflictError={freeConflictError}
                  onClearFreeConflict={() => setFreeConflictError(null)}
                  onPublishFree={handlePublishFreeSite}
                />
              ) : (
                <CodeViewer
                  code={extractedHtml}
                  presignedUrl={presignedUrl || activeSession?.presignedUrl}
                  viewMode={viewMode}
                  setViewMode={handleSetViewMode}
                />
              )}
            </div>

            {/* Tấm chắn chuột trong suốt khi đang kéo để iframe không nuốt mất sự kiện chuột */}
            {isDragging && (
              <div className="fixed inset-0 z-50 cursor-col-resize select-none pointer-events-auto" />
            )}
          </div>
        </div>
      )}

      {/* Thông báo Toast sang trọng khi lưu hoặc có sự kiện */}
      <Toast
        isOpen={toastInfo.isOpen}
        type={toastInfo.type}
        title={toastInfo.title}
        message={toastInfo.message}
        onClose={() => setToastInfo((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Modal Cảnh Báo Rollback & Sửa Prompt / Quay lại mốc sửa tay */}
      <RollbackWarningModal
        isOpen={!!rollbackTarget}
        mode={rollbackTarget?.type || 'prompt'}
        milestoneVersion={rollbackTarget?.message.version?.replace(/\s*\([^)]*\)/g, '').trim()}
        promptText={rollbackTarget?.message.text || ''}
        deletedMessagesCount={
          rollbackTarget
            ? rollbackTarget.type === 'milestone'
              ? Math.max(0, messages.length - (rollbackTarget.index + 1))
              : messages.length - rollbackTarget.index
            : 0
        }
        deletedVersions={
          rollbackTarget
            ? messages
              .slice(rollbackTarget.type === 'milestone' ? rollbackTarget.index + 1 : rollbackTarget.index)
              .filter((m) => (m.sender === 'ai' || m.sender === 'system') && m.version)
              .map((m) => m.version!.replace(/\s*\([^)]*\)/g, '').trim())
            : []
        }
        isSubmitting={isRollbacking}
        onClose={() => setRollbackTarget(null)}
        onConfirm={handleConfirmRollback}
      />

      {/* 4 Modal Quản Lý Thanh Toán & Tín Dụng AI Toàn Cục */}
      <PricingModal />
      <OutOfCreditsAlertModal />
      <CreditHistoryModal />
      <PaymentSuccessModal />

      {/* Modal xác nhận Dừng tiến trình / Hủy để tạo dự án mới & Bảo đảm hoàn 1.0 credit */}
      <StopConfirmModal
        isOpen={stopConfirm.isOpen}
        actionType={stopConfirm.actionType}
        onClose={() => setStopConfirm((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleConfirmStopAction}
        isProcessing={isStopping}
      />

      {/* Modal khóa màn hình và thu thập thông tin khách hàng lần đầu */}
      <FirstTimeLeadModal
        isOpen={isFirstTimeLeadModalOpen}
        onSuccess={handleLeadSuccess}
        previewUrl={window.location.href}
      />
    </div>
  );
};
