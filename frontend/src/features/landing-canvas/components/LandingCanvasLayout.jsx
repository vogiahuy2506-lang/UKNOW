import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineCollection,
  HiOutlineSparkles,
} from 'react-icons/hi';
import LandingCanvasTopbar from './LandingCanvasTopbar.jsx';
import CanvasPreviewArea from './CanvasPreviewArea.jsx';
import CanvasChatPanel from './CanvasChatPanel.jsx';
import StudioPagesPanel from './StudioPagesPanel.jsx';
import StudioLayersPanel from './StudioLayersPanel.jsx';
import StudioInspectorPanel from './StudioInspectorPanel.jsx';
import LandingQuickStartView from './LandingQuickStartView.jsx';
import useCanvasConversation from '../hooks/useCanvasConversation.js';
import {
  createLandingSubpage,
  deleteLandingSubpage,
  listLandingSubpages,
  updateLandingSubpage,
} from '../../landing-pages/services/landingPagesAdminApi.service.js';
import { applyInspectorPatchToHtml } from '../utils/canvasInspectorBridge.js';
import {
  buildSubpagePresetHtml,
  syncGlobalHeaderFooter,
} from '../utils/siteStudioPresets.util.js';

const DEFAULT_CHAT_WIDTH = 320;
const MIN_CHAT_WIDTH = 280;
const MAX_CHAT_WIDTH_RATIO = 0.5;

/**
 * Layout 2-panel bên trong main area của MainLayout:
 *
 * 1. Khi mới bắt đầu tạo trang (chưa có htmlContent và chưa có tin nhắn chat):
 *    - Khung Chat Studio AI hiển thị ở GIỮA trang rộng rãi, thoáng đãng.
 * 2. Khi người dùng nhập lệnh Enter / chọn gợi ý / dán HTML:
 *    - Khung chat lùi về bên trái (aside), mở preview area bên phải.
 *    - Tự động thu nhỏ sidebar chính của app về icon-only để mở rộng không gian.
 *    - Cho phép kéo thanh resizer giữa aside và preview để thay đổi kích thước khung chat.
 * 3. Tối ưu không gian dọc:
 *    - Toàn bộ điều khiển Xem trước / Mã HTML, Desktop / Tablet / Mobile, Zoom và Fit-to-screen
 *      được gộp trực tiếp lên Topbar, loại bỏ thanh preview toolbar thứ hai (tiết kiệm ~56px).
 *    - Hỗ trợ chế độ "Vừa màn hình" (Fit to Screen) để xem toàn bộ landing page.
 *    - Hỗ trợ chế độ "Toàn cảnh" để xem preview tràn màn hình.
 */
export default function LandingCanvasLayout({
  form,
  setForm,
  editingId,
  saving,
  onClose,
  onSave,
  activeModalTab,
  onOpenSettingTab,
  onOpenTemplateGallery,
  onOpenVersionHistory,
  onOpenImportHtml,
  previewResetKey,
  chatPanel,
  previewPanel,
  // Nháp (F5): hội thoại khôi phục, báo hội thoại lên Editor để ghi nháp, banner dưới topbar.
  initialMessages = null,
  onMessagesChange,
  banner = null,
}) {
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [leftTab, setLeftTab] = useState('layers'); // 'layers' (Nội dung & Màu) | 'ai' (Nhờ AI sửa) | 'pages' (Trang con)
  const [selectedElement, setSelectedElement] = useState(null);
  const [checkedMobile, setCheckedMobile] = useState(false);
  const [subpages, setSubpages] = useState([]);
  const [activePageId, setActivePageId] = useState('home'); // 'home' | number
  const [syncingGlobal, setSyncingGlobal] = useState(false);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const subpageSaveTimerRef = useRef(null);
  const chatPanelRef = useRef(null);
  const containerRef = useRef(null);

  // Điều khiển chế độ xem trước (Gộp lên Topbar)
  const [previewMode, setPreviewMode] = useState('view'); // 'view' | 'code'
  const [viewport, setViewport] = useState('desktop'); // 'desktop' | 'tablet' | 'mobile'
  const [zoom, setZoom] = useState(1);
  const [isFitToScreen, setIsFitToScreen] = useState(false);
  const [, setFitPercent] = useState(null);

  const handleViewportChange = useCallback((nextVp) => {
    setViewport(nextVp);
    if (nextVp === 'mobile') setCheckedMobile(true);
  }, []);

  // Tải danh sách trang con (Multi-Page Site) khi mở trang đã lưu
  useEffect(() => {
    if (!editingId) {
      setSubpages([]);
      setActivePageId('home');
      return;
    }
    let cancelled = false;
    Promise.resolve(listLandingSubpages(editingId))
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setSubpages(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [editingId]);

  const activeSubpage = useMemo(
    () => (activePageId === 'home' ? null : subpages.find((p) => p.id === activePageId) || null),
    [activePageId, subpages]
  );

  const activePagePath = activeSubpage ? `/${activeSubpage.path}` : '/';
  const activeHtml = activeSubpage ? activeSubpage.htmlContent || '' : form?.htmlContent || '';

  const activeForm = useMemo(() => {
    if (!activeSubpage) return form;
    return {
      ...form,
      title: activeSubpage.title || form?.title || '',
      htmlContent: activeSubpage.htmlContent || '',
    };
  }, [activeSubpage, form]);

  const commitActiveHtml = useCallback(
    (nextHtml, { recordHistory = true } = {}) => {
      const prevHtml = activeHtml;
      if (recordHistory && prevHtml !== nextHtml) {
        setUndoStack((prev) => [...prev.slice(-29), prevHtml]);
        setRedoStack([]);
      }
      if (!activeSubpage) {
        setForm((prev) => ({ ...prev, htmlContent: nextHtml }));
      } else {
        const subId = activeSubpage.id;
        setSubpages((prev) =>
          prev.map((sp) => (sp.id === subId ? { ...sp, htmlContent: nextHtml } : sp))
        );
        if (editingId) {
          clearTimeout(subpageSaveTimerRef.current);
          subpageSaveTimerRef.current = setTimeout(() => {
            updateLandingSubpage(editingId, subId, { htmlContent: nextHtml }).catch(() => {});
          }, 500);
        }
      }
    },
    [activeHtml, activeSubpage, editingId, setForm]
  );

  const handleActiveSetForm = useCallback(
    (updater) => {
      if (!activeSubpage) {
        setForm(updater);
        return;
      }
      const nextForm = typeof updater === 'function' ? updater(activeForm) : updater;
      if (nextForm?.htmlContent !== undefined && nextForm.htmlContent !== activeSubpage.htmlContent) {
        commitActiveHtml(nextForm.htmlContent);
      }
    },
    [activeForm, activeSubpage, commitActiveHtml, setForm]
  );

  const handleUndoHtml = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-29), activeHtml]);
      commitActiveHtml(last, { recordHistory: false });
      return prev.slice(0, -1);
    });
  }, [activeHtml, commitActiveHtml]);

  const handleRedoHtml = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-29), activeHtml]);
      commitActiveHtml(next, { recordHistory: false });
      return prev.slice(0, -1);
    });
  }, [activeHtml, commitActiveHtml]);

  // Phím tắt Ctrl+Z / Ctrl+Shift+Z
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedoHtml();
        else handleUndoHtml();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedoHtml, handleUndoHtml]);

  const handleSelectPage = useCallback((pageId) => {
    setActivePageId(pageId);
    setSelectedElement(null);
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const handleCreateSubpage = useCallback(
    async (payload) => {
      if (!editingId) return null;
      try {
        const created = await createLandingSubpage(editingId, payload);
        setSubpages((prev) => [...prev, created]);
        handleSelectPage(created.id);
        toast.success(`Đã tạo trang con "/${created.path}"`);
        return created;
      } catch (err) {
        toast.error(err?.response?.data?.message || err?.message || 'Không thể tạo trang con');
        return null;
      }
    },
    [editingId, handleSelectPage]
  );

  const handleDeleteSubpage = useCallback(
    async (sp) => {
      if (!editingId || !sp?.id) return;
      try {
        await deleteLandingSubpage(editingId, sp.id);
        setSubpages((prev) => prev.filter((item) => item.id !== sp.id));
        if (activePageId === sp.id) handleSelectPage('home');
        toast.success(`Đã xoá trang "/${sp.path}"`);
      } catch {
        toast.error('Không thể xoá trang con lúc này');
      }
    },
    [activePageId, editingId, handleSelectPage]
  );

  const handleSyncHeaderFooterAll = useCallback(async () => {
    setSyncingGlobal(true);
    try {
      const brand = form?.title || 'Thương hiệu của bạn';
      const syncedHome = syncGlobalHeaderFooter(form?.htmlContent || '', brand, subpages);
      setForm((prev) => ({ ...prev, htmlContent: syncedHome }));
      if (editingId && subpages.length > 0) {
        const updatedList = await Promise.all(
          subpages.map(async (sp) => {
            const nextSpHtml = syncGlobalHeaderFooter(sp.htmlContent || '', brand, subpages);
            try {
              await updateLandingSubpage(editingId, sp.id, { htmlContent: nextSpHtml });
            } catch {}
            return { ...sp, htmlContent: nextSpHtml };
          })
        );
        setSubpages(updatedList);
      }
      toast.success('Đã đồng bộ Menu & Chân trang cho toàn bộ Website!');
    } finally {
      setSyncingGlobal(false);
    }
  }, [editingId, form?.htmlContent, form?.title, setForm, subpages]);

  const handleApplyElementPatch = useCallback(
    (patch) => {
      if (!selectedElement) return;
      const nextHtml = applyInspectorPatchToHtml(activeHtml, selectedElement, patch);
      if (nextHtml !== activeHtml) {
        commitActiveHtml(nextHtml);
        setSelectedElement((prev) => (prev ? { ...prev, ...patch } : prev));
      }
    },
    [activeHtml, commitActiveHtml, selectedElement]
  );

  const handleApplyBrandProfile = useCallback(
    ({ brandName, phone }) => {
      setForm((prev) => {
        const nextTitle = brandName || prev.title;
        const nextHtml = brandName
          ? syncGlobalHeaderFooter(prev.htmlContent || '', brandName, subpages)
          : prev.htmlContent;
        const prevEnh = prev.pageEnhancements || {};
        const prevCta = prevEnh.floatingCta || {};
        return {
          ...prev,
          title: nextTitle,
          htmlContent: nextHtml,
          ...(phone
            ? {
                pageEnhancements: {
                  ...prevEnh,
                  floatingCta: {
                    ...prevCta,
                    enabled: true,
                    zaloPhone: prevCta.zaloPhone || phone,
                    hotline: prevCta.hotline || phone,
                  },
                },
              }
            : {}),
        };
      });
    },
    [setForm, subpages]
  );

  // Kích thước khung chat (lưu localStorage, mặc định 460px)
  const [chatWidth, setChatWidth] = useState(() => {
    try {
      const saved = localStorage.getItem('founder_ai_landing_canvas_chat_width');
      const parsed = saved ? parseInt(saved, 10) : DEFAULT_CHAT_WIDTH;
      return Number.isFinite(parsed) && parsed >= MIN_CHAT_WIDTH ? parsed : DEFAULT_CHAT_WIDTH;
    } catch {
      return DEFAULT_CHAT_WIDTH;
    }
  });

  const [isResizing, setIsResizing] = useState(false);
  const chatWidthRef = useRef(chatWidth);
  chatWidthRef.current = chatWidth;

  const handleToggleChat = useCallback(() => {
    setChatCollapsed((cur) => !cur);
  }, []);

  const handleFocusChat = useCallback(() => {
    setChatCollapsed(false);
    requestAnimationFrame(() => chatPanelRef.current?.focus());
  }, []);

  /**
   * openTab: yêu cầu SettingsModal mở 1 tab cụ thể.
   */
  const openTab = useCallback(
    (tab) => {
      window.dispatchEvent(new CustomEvent('landing-canvas:change-setting-tab', { detail: tab }));
      if (activeModalTab) {
        onOpenSettingTab?.(tab);
      }
    },
    [activeModalTab, onOpenSettingTab]
  );

  // Khởi tạo conversation ở Layout để state không bị reset khi chuyển từ centered sang docked
  const hasExistingHtml = Boolean(String(form?.htmlContent || '').trim());
  const conversation = useCanvasConversation({
    form: activeForm,
    setForm: handleActiveSetForm,
    hasExistingHtml,
    openTab,
    editingId,
    initialMessages,
  });

  useEffect(() => {
    onMessagesChange?.(conversation.messages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.messages]);

  // Khi chưa có HTML và chưa có tin nhắn hay streaming AI -> Hiển thị khung chat ở giữa
  const hasChatActivity = (conversation?.messages?.length ?? 0) > 0 || conversation?.isStreaming;
  const isCentered = !hasExistingHtml && !hasChatActivity;

  // Khi lùi vào bên trái -> tự động thu nhỏ sidebar chính của ứng dụng để tối đa không gian
  useEffect(() => {
    if (!isCentered) {
      window.dispatchEvent(new CustomEvent('app:collapse-sidebar'));
    }
  }, [isCentered]);

  // Xử lý kéo thanh resizer thay đổi độ rộng chat panel
  const handleMouseDownResize = useCallback((e) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const rawWidth = e.clientX - rect.left;
      const maxWidth = Math.max(MIN_CHAT_WIDTH, rect.width * MAX_CHAT_WIDTH_RATIO);
      const newWidth = Math.round(Math.max(MIN_CHAT_WIDTH, Math.min(rawWidth, maxWidth)));
      chatWidthRef.current = newWidth;
      setChatWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      try {
        localStorage.setItem('founder_ai_landing_canvas_chat_width', String(chatWidthRef.current));
      } catch {}
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  // Nhấp đúp chuột để reset kích thước về mặc định (460px)
  const handleResetChatWidth = useCallback(() => {
    setChatWidth(DEFAULT_CHAT_WIDTH);
    chatWidthRef.current = DEFAULT_CHAT_WIDTH;
    try {
      localStorage.setItem('founder_ai_landing_canvas_chat_width', String(DEFAULT_CHAT_WIDTH));
    } catch {}
  }, []);

  return (
    <div className="flex flex-col h-full min-h-0 relative">
      <LandingCanvasTopbar
        form={form}
        setForm={setForm}
        editingId={editingId}
        saving={saving}
        onClose={onClose}
        onSave={onSave}
        activeModalTab={activeModalTab}
        onOpenSettingTab={onOpenSettingTab}
        onOpenTemplateGallery={onOpenTemplateGallery}
        onOpenVersionHistory={onOpenVersionHistory}
        onOpenImportHtml={onOpenImportHtml}
        // Đúng 1 Topbar duy nhất tinh gọn
        showPreviewControls={!isCentered}
        viewport={viewport}
        onViewportChange={handleViewportChange}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndoHtml}
        onRedo={handleRedoHtml}
        activePagePath={activePagePath}
        subpagesCount={subpages.length}
        onOpenPagesTab={() => {
          setChatCollapsed(false);
          setLeftTab('pages');
        }}
      />

      {banner}

      <div
        ref={containerRef}
        className={`flex-1 min-h-0 flex relative ${
          isResizing ? 'cursor-col-resize select-none' : ''
        }`}
      >
        {isCentered ? (
          /* Màn hình khởi tạo 30 giây thân thiện cho người low-tech (/landing/new) */
          <div className="flex-1 min-h-0 overflow-y-auto bg-[#FBF8F3] dark:bg-dk-bg flex flex-col items-center justify-center p-4 sm:p-8">
            {chatPanel ?? (
              <LandingQuickStartView
                disabled={conversation?.isStreaming}
                onStartGenerate={({ title, prompt }) => {
                  if (title && !form?.title?.trim()) {
                    setForm((prev) => ({ ...prev, title }));
                  }
                  setLeftTab('ai');
                  conversation.handleSend?.({ prompt });
                }}
                onOpenTemplateGallery={onOpenTemplateGallery}
                onOpenImportHtml={onOpenImportHtml}
              />
            )}
          </div>
        ) : (
          /* Giao diện 2 cột chuẩn: Chat bên trái + Preview bên phải kèm thanh kéo thay đổi kích thước */
          <>
            {/* Nút dock tab mép trái khi chat panel đang thu gọn */}
            {chatCollapsed && (
              <button
                type="button"
                onClick={handleToggleChat}
                className="fixed left-0 top-16 z-30 group inline-flex items-center gap-2 pl-3 pr-4 py-2.5 rounded-r-2xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs sm:text-sm font-bold shadow-lg hover:shadow-xl hover:pr-5 transition-all select-none cursor-pointer"
                title="Mở lại Trợ lý AI"
              >
                <HiOutlineSparkles className="w-4.5 h-4.5 animate-pulse" />
                <span>Mở Trợ lý AI</span>
              </button>
            )}

            {/* Left Studio Rail (AI · Trang · Khối, resizable) */}
            <aside
              style={{ width: chatCollapsed ? 0 : `${chatWidth}px` }}
              className={`shrink-0 border-r border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface flex flex-col min-h-0 transition-[width] ${
                isResizing ? 'transition-none select-none' : 'duration-150'
              } ${chatCollapsed ? 'border-r-0 overflow-hidden' : ''}`}
            >
              {!chatCollapsed && !chatPanel && (
                <div className="px-2.5 pt-2 pb-1.5 border-b border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface shrink-0">
                  <div className="grid grid-cols-2 gap-1 rounded-full bg-[#FBF8F3] dark:bg-dk-inset p-1 border border-[#ECE6DC] dark:border-dk-border">
                    <button
                      type="button"
                      onClick={() => setLeftTab('layers')}
                      className={`inline-flex items-center justify-center gap-1 rounded-full py-1.5 text-xs font-semibold transition-colors ${
                        leftTab === 'layers' || leftTab === 'pages'
                          ? 'bg-[#E85A1B] text-white shadow-2xs'
                          : 'text-[#66625B] hover:text-[#2C2825] dark:text-dk-text2'
                      }`}
                    >
                      <HiOutlineCollection className="w-3.5 h-3.5" />
                      <span>Nội dung &amp; Màu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeftTab('ai')}
                      className={`inline-flex items-center justify-center gap-1 rounded-full py-1.5 text-xs font-semibold transition-colors ${
                        leftTab === 'ai'
                          ? 'bg-[#E85A1B] text-white shadow-2xs'
                          : 'text-[#66625B] hover:text-[#2C2825] dark:text-dk-text2'
                      }`}
                    >
                      <HiOutlineSparkles className="w-3.5 h-3.5" />
                      <span>Nhờ AI sửa</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 flex flex-col">
                {chatPanel ??
                  (leftTab === 'pages' ? (
                    <StudioPagesPanel
                      editingId={editingId}
                      siteTitle={form?.title || 'Trang chủ'}
                      siteSlug={form?.slug || ''}
                      subpages={subpages}
                      activePageId={activePageId}
                      onSelectPage={handleSelectPage}
                      onCreateSubpage={handleCreateSubpage}
                      onDeleteSubpage={handleDeleteSubpage}
                      onSyncHeaderFooterAll={handleSyncHeaderFooterAll}
                      syncingGlobal={syncingGlobal}
                      onAskAiCreateSubpage={(sp) => {
                        setLeftTab('ai');
                        conversation.handleSend?.({
                          prompt: `Hãy thiết kế nội dung đầy đủ cho trang con "${sp.title}" (đường dẫn /${sp.path}) đồng bộ hoàn toàn màu sắc, phong cách và thương hiệu "${form?.title || ''}" với Trang chủ.`,
                        });
                      }}
                    />
                  ) : leftTab === 'layers' ? (
                    <StudioLayersPanel
                      html={activeHtml}
                      onChangeHtml={(next) => commitActiveHtml(next)}
                      onApplyBrandProfile={handleApplyBrandProfile}
                      onAskAiForSection={(prompt) => {
                        setLeftTab('ai');
                        conversation.handleSend?.({ prompt });
                      }}
                    />
                  ) : (
                    <CanvasChatPanel
                      ref={chatPanelRef}
                      conversation={conversation}
                      form={activeForm}
                      setForm={handleActiveSetForm}
                      openTab={openTab}
                      collapsed={chatCollapsed}
                      onToggleCollapsed={handleToggleChat}
                      editingId={editingId}
                      isCentered={false}
                      onOpenImportHtml={onOpenImportHtml}
                      onOpenTemplateGallery={onOpenTemplateGallery}
                    />
                  ))}
              </div>
            </aside>

            {/* Thanh kéo phân cách thay đổi kích thước (Resizer Handle) */}
            {!chatCollapsed && (
              <div
                role="separator"
                aria-orientation="vertical"
                tabIndex={0}
                onMouseDown={handleMouseDownResize}
                onDoubleClick={handleResetChatWidth}
                title="Kéo để thay đổi kích thước khung chat (Nhấp đúp để đặt lại)"
                className={`relative group w-2 -ml-1 z-20 cursor-col-resize select-none shrink-0 transition-colors flex items-center justify-center ${
                  isResizing ? 'bg-orange-500' : 'bg-transparent hover:bg-orange-400'
                }`}
              >
                <div
                  className={`w-0.5 h-7 rounded-full transition-colors ${
                    isResizing ? 'bg-white' : 'bg-gray-300 dark:bg-dk-strong group-hover:bg-white'
                  }`}
                />
              </div>
            )}

            {/* Preview Area (right, flex) */}
            <section
              className={`flex-1 min-w-0 bg-[#f8fafc] dark:bg-dk-inset flex flex-col min-h-0 ${
                isResizing ? 'pointer-events-none select-none' : ''
              }`}
            >
              {previewPanel ?? (
                <CanvasPreviewArea
                  key={`${previewResetKey}-${activePageId}`}
                  form={activeForm}
                  setForm={handleActiveSetForm}
                  onOpenImportHtml={onOpenImportHtml}
                  onOpenTemplateGallery={onOpenTemplateGallery}
                  onFocusChat={handleFocusChat}
                  onSendAiPrompt={(prompt) => {
                    setChatCollapsed(false);
                    setLeftTab('ai');
                    conversation.handleSend?.({ prompt });
                  }}
                  activePagePath={activePagePath}
                  canUndo={undoStack.length > 0}
                  canRedo={redoStack.length > 0}
                  onUndo={handleUndoHtml}
                  onRedo={handleRedoHtml}
                  onSelectElement={(el) => setSelectedElement(el)}
                  isChatCollapsed={chatCollapsed}
                  onToggleChat={handleToggleChat}
                  mode={previewMode}
                  onModeChange={setPreviewMode}
                  viewport={viewport}
                  onViewportChange={handleViewportChange}
                  zoom={zoom}
                  onZoomChange={setZoom}
                  isFitToScreen={isFitToScreen}
                  onToggleFitToScreen={() => setIsFitToScreen((prev) => !prev)}
                  onFitPercentChange={setFitPercent}
                />
              )}
            </section>

            {/* Cột chỉnh chi tiết CHỈ trượt ra khi người dùng bấm chọn 1 phần tử trên trang */}
            {selectedElement && !previewPanel && (
              <StudioInspectorPanel
                html={activeHtml}
                form={form}
                subpages={subpages}
                checkedMobile={checkedMobile}
                selectedElement={selectedElement}
                onClearSelection={() => setSelectedElement(null)}
                onApplyElementPatch={handleApplyElementPatch}
                onChangeHtml={(next) => commitActiveHtml(next)}
                onAskAiPrompt={(prompt) => {
                  setChatCollapsed(false);
                  setLeftTab('ai');
                  conversation.handleSend?.({ prompt });
                }}
                onSyncHeaderFooterAll={handleSyncHeaderFooterAll}
                onOpenSettings={(tab) => onOpenSettingTab?.(tab)}
                onSwitchToMobile={() => handleViewportChange('mobile')}
                onCreateThankYouSubpage={() => {
                  if (!editingId) {
                    toast('Hãy bấm Lưu Trang chủ trước khi tạo trang con /cam-on nhé!', { icon: '💡' });
                    return;
                  }
                  const html = buildSubpagePresetHtml('cam-on', form?.title || 'Thương hiệu của bạn', subpages);
                  handleCreateSubpage({
                    path: 'cam-on',
                    title: 'Cảm ơn bạn đã đăng ký',
                    htmlContent: html,
                    isPublished: true,
                  });
                }}
                onClose={() => setSelectedElement(null)}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
