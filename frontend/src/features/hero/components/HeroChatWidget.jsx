import { useState, useRef, useEffect } from 'react';
import {
  HiOutlineX,
  HiOutlineChatAlt2,
  HiOutlinePaperAirplane,
  HiOutlineCheckCircle,
} from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import { escapeHtml } from '../../../utils/miniMarkdownToHtml';

const VISITOR_ID_KEY = 'founderai_consultation_visitor_id';

function getVisitorId() {
  let id = localStorage.getItem(VISITOR_ID_KEY);
  if (!id) {
    id = 'v_' + Math.random().toString(36).substring(2) + Date.now().toString(36);
    localStorage.setItem(VISITOR_ID_KEY, id);
  }
  return id;
}

export default function HeroChatWidget() {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [contactReason, setContactReason] = useState('quota');
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [contactForm, setContactForm] = useState(null);
  const [contactData, setContactData] = useState({ name: '', email: '', phone: '', message: '' });
  const [isMinimized, setIsMinimized] = useState(true);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const i18nKey = (key) => t(`heroPage.${key}`);

  const quickReplies = i18nKey('heroConsultation.quickReplies') || [];
  const welcomeMessage =
    i18nKey('heroConsultation.welcomeMessage') ||
    'Chào bạn! Tôi là trợ lý FounderAI. Bạn muốn tìm hiểu về gửi tin Zalo, chăm sóc khách tự động hay bảng giá?';
  const widgetTitle = i18nKey('heroConsultation.title') || 'Trợ lý FounderAI';
  const freeChatsText = i18nKey('heroConsultation.freeChats') || 'Trực tuyến 24/7';
  const quotaTitle = i18nKey('heroConsultation.quotaTitle') || 'Để lại thông tin nhận tư vấn';
  const quotaExceededText =
    i18nKey('heroConsultation.quotaExceeded') ||
    'Bạn đã dùng hết lượt hỏi nhanh. Điền thông tin bên dưới để đội ngũ FounderAI hỗ trợ trực tiếp nhé!';
  const busyTitle = i18nKey('heroConsultation.busyTitle');
  const busyText = i18nKey('heroConsultation.busyMessage');
  const placeholderText = i18nKey('heroConsultation.placeholder') || 'Nhập câu hỏi của bạn...';
  const openChatText = i18nKey('heroConsultation.openChat') || 'Tư vấn';
  const suggestionsTitle = i18nKey('heroConsultation.suggestionsTitle') || 'Câu hỏi thường gặp';

  useEffect(() => {
    if (isOpen && !isMinimized) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [isOpen, isMinimized, messages]);

  const handleOpen = () => {
    setIsOpen(true);
    setIsMinimized(false);
    if (messages.length === 0) {
      setMessages([{ role: 'assistant', content: welcomeMessage }]);
    }
    setTimeout(() => inputRef.current?.focus(), 250);
  };

  const handleMinimize = () => {
    setIsMinimized(true);
    setTimeout(() => setIsOpen(false), 180);
  };

  const handleQuickReply = (reply) => {
    if (typeof reply.response === 'string' && reply.response) {
      setMessages((prev) => [...prev, { role: 'user', content: reply.text }]);
      setTimeout(() => {
        setMessages((prev) => [...prev, { role: 'assistant', content: reply.response }]);
      }, 280);
      if (reply.isAction === 'open_campaign_demo') {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('open-campaign-flow', { detail: { flowKey: 'email' } }));
        }, 380);
      }
      return;
    }
    sendMessage(reply.text);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    return sendMessage(input);
  };

  const sendMessage = async (rawText) => {
    const userMessage = String(rawText || '').trim();
    if (!userMessage || isLoading || quotaExceeded) return;

    setInput('');
    setIsLoading(true);
    setShowSuggestions(false);
    setMessages((prev) => [...prev, { role: 'user', content: userMessage }]);

    try {
      const visitorId = getVisitorId();
      const response = await fetch('/api/public/hero/consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId, message: userMessage }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        if (data.code === 'QUOTA_EXCEEDED') {
          setContactReason('quota');
          setQuotaExceeded(true);
          setMessages((prev) => [...prev, { role: 'assistant', content: quotaExceededText }]);
        } else if (data.code === 'BUSY') {
          setContactReason('busy');
          setQuotaExceeded(true);
          setMessages((prev) => [...prev, { role: 'assistant', content: busyText }]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: data.message || 'Xin lỗi, đã xảy ra lỗi. Vui lòng thử lại.',
            },
          ]);
        }
        return;
      }

      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
    } catch (error) {
      console.error('Consultation error:', error);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Xin lỗi, đã xảy ra lỗi kết nối. Vui lòng thử lại.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleContactSubmit = async (e) => {
    e.preventDefault();
    if (!contactData.name || !contactData.email || !contactData.phone) return;
    if (!contactData.message.trim() || contactData.message.trim().length < 10) {
      setContactForm({ error: 'Vui lòng mô tả nhu cầu ít nhất 10 ký tự' });
      return;
    }

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactData),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setContactForm({ success: true });
      } else {
        setContactForm({ error: data.message || 'Đã xảy ra lỗi. Vui lòng thử lại.' });
      }
    } catch (error) {
      console.error('Contact form error:', error);
      setContactForm({ error: 'Đã xảy ra lỗi kết nối. Vui lòng thử lại.' });
    }
  };

  const formatMarkdown = (text) => {
    return escapeHtml(text)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br/>');
  };

  // Compact Warm Editorial Dark Floating Trigger (replaces bulky orange pill)
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={handleOpen}
        data-help-shot-hide
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full bg-[#141413] hover:bg-[#23211E] text-white border border-white/15 shadow-[0_12px_32px_-8px_rgba(20,20,19,0.45)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
        aria-label="Open chat"
      >
        <span className="relative flex items-center justify-center w-8 h-8 rounded-full bg-[#E85A1B] text-white shrink-0">
          <HiOutlineChatAlt2 className="w-4 h-4" />
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#141413]" />
        </span>
        <span className="text-[13px] font-semibold tracking-tight">{openChatText}</span>
      </button>
    );
  }

  return (
    <div
      data-help-shot-hide
      className={`fixed bottom-5 right-4 sm:right-5 z-50 w-[380px] max-w-[calc(100vw-32px)] transition-all duration-200 ${
        isMinimized ? 'h-0 opacity-0 overflow-hidden' : 'h-[540px] max-h-[calc(100vh-96px)] opacity-100'
      }`}
    >
      <div className="bg-white dark:bg-dk-surface rounded-3xl shadow-[0_24px_64px_-16px_rgba(20,20,19,0.28)] border border-[#ECE6DC] dark:border-dk-border h-full flex flex-col overflow-hidden">
        {/* Editorial Dark Header */}
        <div className="bg-[#0F1115] px-4 py-3.5 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#E85A1B] flex items-center justify-center shrink-0">
              <span className="font-editorial text-white font-semibold text-base leading-none">F</span>
            </div>
            <div className="min-w-0">
              <h3 className="font-editorial text-white font-semibold text-base leading-tight truncate">
                {widgetTitle}
              </h3>
              <p className="text-[11px] text-stone-400 flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                <span>{freeChatsText}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleMinimize}
            className="text-stone-400 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors"
            aria-label="Minimize"
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        </div>

        {/* Warm Sunlit Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FBF8F3] dark:bg-dk-inset">
          {messages.map((msg, idx) => (
            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                  msg.role === 'user'
                    ? 'bg-[#181614] dark:bg-orange-600 text-white rounded-br-sm'
                    : 'bg-white dark:bg-dk-surface text-[#141413] dark:text-dk-text rounded-bl-sm border border-[#ECE6DC] dark:border-dk-border'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#78726A] dark:text-dk-muted">
                      FounderAI
                    </span>
                  </div>
                )}
                <p
                  className={`text-[13.5px] leading-relaxed ${
                    msg.role === 'user' ? 'text-white' : 'text-[#2B2926] dark:text-dk-text2'
                  }`}
                  dangerouslySetInnerHTML={{ __html: formatMarkdown(msg.content) }}
                />
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-white dark:bg-dk-surface rounded-2xl rounded-bl-sm border border-[#ECE6DC] dark:border-dk-border px-4 py-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 bg-[#E85A1B] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 bg-[#E85A1B] rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 bg-[#E85A1B] rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          {quotaExceeded && !contactForm && (
            <div className="bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border rounded-2xl p-4">
              <p className="text-amber-800 dark:text-amber-300 text-xs font-semibold mb-3">
                {contactReason === 'busy' ? busyTitle : quotaTitle}
              </p>
              <form onSubmit={handleContactSubmit} className="space-y-2.5">
                <input
                  type="text"
                  placeholder="Họ và tên"
                  value={contactData.name}
                  onChange={(e) => setContactData({ ...contactData, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#141413] dark:text-dk-text placeholder:text-[#9A948A] rounded-xl focus:outline-none focus:border-[#E85A1B]"
                  required
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={contactData.email}
                  onChange={(e) => setContactData({ ...contactData, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#141413] dark:text-dk-text placeholder:text-[#9A948A] rounded-xl focus:outline-none focus:border-[#E85A1B]"
                  required
                />
                <input
                  type="tel"
                  placeholder="Số điện thoại"
                  value={contactData.phone}
                  onChange={(e) => setContactData({ ...contactData, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#141413] dark:text-dk-text placeholder:text-[#9A948A] rounded-xl focus:outline-none focus:border-[#E85A1B]"
                  required
                />
                <textarea
                  placeholder="Câu hỏi của bạn"
                  value={contactData.message}
                  onChange={(e) => setContactData({ ...contactData, message: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#141413] dark:text-dk-text placeholder:text-[#9A948A] rounded-xl focus:outline-none focus:border-[#E85A1B] resize-none"
                  rows={2}
                />
                <button
                  type="submit"
                  className="w-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold py-2.5 rounded-full transition-colors"
                >
                  Gửi yêu cầu
                </button>
              </form>
            </div>
          )}

          {contactForm?.success && (
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 text-center">
              <HiOutlineCheckCircle className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto mb-1.5" />
              <p className="text-emerald-900 dark:text-emerald-300 text-sm font-semibold">Đã gửi thành công!</p>
              <p className="text-emerald-700 dark:text-emerald-400 text-xs mt-1">
                Đội ngũ tư vấn sẽ liên hệ với bạn sớm nhất.
              </p>
            </div>
          )}

          {contactForm?.error && (
            <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3 text-center">
              <p className="text-red-600 dark:text-red-400 text-xs">{contactForm.error}</p>
            </div>
          )}

          {/* Quick Reply Suggestions */}
          {showSuggestions && messages.length <= 2 && quickReplies.length > 0 && (
            <div className="pt-2">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#78726A] dark:text-dk-muted mb-2">
                {suggestionsTitle}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {quickReplies.map((reply) => (
                  <button
                    key={reply.id}
                    type="button"
                    onClick={() => handleQuickReply(reply)}
                    className="px-3 py-1.5 bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border hover:border-[#E85A1B] hover:text-[#E85A1B] dark:hover:text-orange-400 text-[#4A4640] dark:text-dk-text2 rounded-full text-xs font-medium transition-colors"
                  >
                    {reply.text}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Pill Input Bar */}
        <form
          id="hero-chat-form"
          onSubmit={handleSubmit}
          className="border-t border-[#ECE6DC] dark:border-dk-border p-3 bg-white dark:bg-dk-surface"
        >
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={placeholderText}
              disabled={isLoading || quotaExceeded}
              className="flex-1 px-4 py-2.5 bg-[#FBF8F3] dark:bg-dk-inset border border-[#E5DDD0] dark:border-dk-border text-[#141413] dark:text-dk-text placeholder:text-[#9A948A] dark:placeholder:text-dk-muted rounded-full text-sm focus:outline-none focus:bg-white dark:focus:bg-dk-surface focus:border-[#E85A1B] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading || quotaExceeded}
              className="bg-[#E85A1B] hover:bg-[#D14C12] disabled:bg-[#E5DDD0] dark:disabled:bg-dk-strong text-white p-2.5 rounded-full transition-colors shrink-0"
              aria-label="Send message"
            >
              <HiOutlinePaperAirplane className="w-4 h-4 rotate-90" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
