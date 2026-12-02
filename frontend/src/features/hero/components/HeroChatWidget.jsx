import { useState, useRef, useEffect } from 'react';
import { HiOutlineX, HiOutlineSparkles } from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import { escapeHtml } from '../../../utils/miniMarkdownToHtml';

// Custom SVG Icons
const BotAvatarIcon = ({ className = "w-5 h-5" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C9.79 2 8 3.79 8 6V7H7C5.34 7 4 8.34 4 10V18C4 19.66 5.34 21 7 21H17C18.66 21 20 19.66 20 18V10C20 8.34 18.66 7 17 7H16V6C16 3.79 14.21 2 12 2Z" fill="white" fillOpacity="0.95"/>
    <circle cx="9" cy="13" r="1.5" fill="#ea580c"/>
    <circle cx="15" cy="13" r="1.5" fill="#ea580c"/>
    <path d="M9 17H15" stroke="#ea580c" strokeWidth="1.5" strokeLinecap="round"/>
    <rect x="6" y="4" width="2" height="3" rx="1" fill="white" fillOpacity="0.95"/>
    <rect x="16" y="4" width="2" height="3" rx="1" fill="white" fillOpacity="0.95"/>
  </svg>
);

const ChatBubbleIcon = ({ className = "w-6 h-6" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 3C6.48 3 2 6.94 2 11.8c0 2.42 1.16 4.6 3.06 6.16L2 21l3.32-1.49C6.74 20.15 9.3 20.6 12 20.6c5.52 0 10-3.94 10-8.8S17.52 3 12 3z" fill="currentColor"/>
    <circle cx="8" cy="11.5" r="1.2" fill="white"/>
    <circle cx="12" cy="11.5" r="1.2" fill="white"/>
    <circle cx="16" cy="11.5" r="1.2" fill="white"/>
  </svg>
);

const SendIcon = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2.01 21L23 12L2.01 3L2 10L17 12L2 14L2.01 21Z" fill="currentColor"/>
  </svg>
);

const CheckIcon = ({ className = "w-6 h-6" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="10" fill="currentColor" fillOpacity="0.2"/>
    <path d="M9 12L11 14L15 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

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
  // Vì sao form liên hệ đang mở: 'quota' = khách hết lượt miễn phí; 'busy' = trần ngân sách ngày của trợ lý (BE trả code BUSY).
  const [contactReason, setContactReason] = useState('quota');
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [contactForm, setContactForm] = useState(null);
  const [contactData, setContactData] = useState({ name: '', email: '', phone: '', message: '' });
  const [isMinimized, setIsMinimized] = useState(true);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const i18nKey = (key) => t(`heroPage.${key}`);
  
  // Get quick replies from i18n for multi-language support
  const quickReplies = i18nKey('heroConsultation.quickReplies') || [];
  
  const welcomeMessage = i18nKey('heroConsultation.welcomeMessage') || 'Chào bạn! 👋 Tôi có thể giúp bạn tìm hiểu về Landing Page, Email Marketing, Zalo Automation và CRM. Bạn cần hỗ trợ về vấn đề gì?';
  const widgetTitle = i18nKey('heroConsultation.title') || 'Trợ lý Tư vấn';
  const freeChatsText = i18nKey('heroConsultation.freeChats') || 'Tư vấn miễn phí';
  const quotaTitle = i18nKey('heroConsultation.quotaTitle') || 'Hết lượt tư vấn';
  const quotaExceededText = i18nKey('heroConsultation.quotaExceeded') || 'Bạn đã hết lượt tư vấn miễn phí. Điền form bên dưới, đội ngũ tư vấn sẽ gọi lại cho bạn trong 24 giờ!';
  const busyTitle = i18nKey('heroConsultation.busyTitle');
  const busyText = i18nKey('heroConsultation.busyMessage');
  const placeholderText = i18nKey('heroConsultation.placeholder') || 'Nhập câu hỏi...';
  const openChatText = i18nKey('heroConsultation.openChat') || 'Chat tư vấn';
  const _closeText = i18nKey('heroConsultation.close') || 'Đóng';
  const suggestionsTitle = i18nKey('heroConsultation.suggestionsTitle') || 'Gợi ý:';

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
    setTimeout(() => inputRef.current?.focus(), 300);
  };

  const _handleClose = () => {
    setIsMinimized(true);
    setTimeout(() => setIsOpen(false), 200);
  };

  const handleMinimize = () => {
    setIsMinimized(true);
    setTimeout(() => setIsOpen(false), 200);
  };

  const handleQuickReply = (reply) => {
    // Chip CÓ `response` ghi sẵn (chỉ còn chip minh hoạ chiến dịch `campaign_demo`): hiện ngay, không gọi AI.
    if (typeof reply.response === 'string' && reply.response) {
      // Show user's question
      setMessages(prev => [...prev, { role: 'user', content: reply.text }]);

      // Show pre-written response immediately (no AI call)
      setTimeout(() => {
        setMessages(prev => [...prev, { role: 'assistant', content: reply.response }]);
      }, 300);

      // Handle special action: open campaign flow modal
      if (reply.isAction === 'open_campaign_demo') {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('open-campaign-flow', { detail: { flowKey: 'email' } }));
        }, 400);
      }
      return;
    }

    // Chip hỏi SỰ KIỆN (giá, gói, dùng thử, tính năng, hỗ trợ…): KHÔNG có câu trả lời ghi cứng — bản cũ ghi cứng giá/gói/tính năng
    // sai so với production (3 gói "990K/2.490K", "dùng thử 7 ngày", "A/B testing", "CRM"...). Bấm chip = gửi đúng câu hỏi đó
    // qua đường gửi tin AI của widget (BE dùng prompt đã kiểm + giá/hạn mức đọc từ bảng plans) — cùng đường, cùng giới hạn lượt.
    sendMessage(reply.text);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    return sendMessage(input);
  };

  // Đường gửi tin DUY NHẤT tới AI: ô nhập (handleSubmit) và chip câu hỏi (handleQuickReply) đều đi qua đây.
  const sendMessage = async (rawText) => {
    const userMessage = String(rawText || '').trim();
    if (!userMessage || isLoading || quotaExceeded) return;

    setInput('');
    setIsLoading(true);
    setShowSuggestions(false);

    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);

    try {
      const visitorId = getVisitorId();

      const response = await fetch('/api/public/hero/consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId, message: userMessage })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        if (data.code === 'QUOTA_EXCEEDED') {
          setContactReason('quota');
          setQuotaExceeded(true);
          setMessages(prev => [...prev, { role: 'assistant', content: quotaExceededText }]);
        } else if (data.code === 'BUSY') {
          // Trần ngân sách ngày (HERO_CONSULTATION_DAILY_CAP): BE trả 200 + success=false + code BUSY. Hiện câu tiếng Việt (i18n,
          // theo ngôn ngữ trang) và MỞ form để lại thông tin — dùng lại đúng form của QUOTA_EXCEEDED (đã có tên/email/SĐT/nội dung).
          // Bản cũ rơi vào nhánh lỗi chung: chỉ hiện câu "để lại số điện thoại hoặc email" mà không có chỗ nào để lại.
          setContactReason('busy');
          setQuotaExceeded(true);
          setMessages(prev => [...prev, { role: 'assistant', content: busyText }]);
        } else {
          setMessages(prev => [...prev, { 
            role: 'assistant', 
            content: data.message || 'Xin lỗi, đã xảy ra lỗi. Vui lòng thử lại.' 
          }]);
        }
        return;
      }

      setMessages(prev => [...prev, { role: 'assistant', content: data.reply }]);

    } catch (error) {
      console.error('Consultation error:', error);
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: 'Xin lỗi, đã xảy ra lỗi kết nối. Vui lòng thử lại.' 
      }]);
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
        body: JSON.stringify(contactData)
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

  const handleInputChange = (e) => {
    setInput(e.target.value);
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const form = document.getElementById('hero-chat-form');
      if (form) form.dispatchEvent(new Event('submit', { bubbles: true }));
    }
  };

  // Nội dung gồm chữ người dùng gõ và câu trả lời AI → escape HTML TRƯỚC, sau đó mới dựng đúng
  // hai thẻ cố định (<strong>, <br/>). Không bao giờ để HTML thô trong tin nhắn lọt vào DOM.
  const formatMarkdown = (text) => {
    return escapeHtml(text)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br/>');
  };

  if (!isOpen) {
    return (
      <button
        onClick={handleOpen}
        data-help-shot-hide
        className="fixed bottom-6 right-6 z-50 flex items-center gap-3 pl-3 pr-4 py-2.5 rounded-full bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white shadow-xl shadow-orange-500/25 hover:shadow-2xl hover:shadow-orange-500/35 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 border border-white/15 group"
        aria-label="Open chat"
      >
        <span className="relative flex items-center justify-center w-9 h-9 rounded-full bg-white/15 shrink-0">
          <ChatBubbleIcon className="w-5 h-5" />
          <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 ring-2 ring-orange-500" />
          </span>
        </span>
        <span className="flex flex-col items-start text-left">
          <span className="font-semibold text-sm leading-tight">{openChatText}</span>
          <span className="text-[11px] font-medium text-orange-100 leading-tight mt-0.5">{freeChatsText}</span>
        </span>
      </button>
    );
  }

  return (
    // data-help-shot-hide: bộ chụp ảnh minh hoạ (e2e/screenshots) ẩn widget này đi,
    // nếu không nó nổi ở góc phải mọi ảnh chụp trang công khai.
    <div data-help-shot-hide className={`fixed bottom-6 right-6 z-50 w-[380px] max-w-[calc(100vw-48px)] transition-all duration-300 ${isMinimized ? 'h-0 opacity-0 overflow-hidden' : 'h-[520px] opacity-100'}`}>
      <div className="bg-white dark:bg-dk-surface rounded-2xl shadow-2xl border border-gray-100 dark:border-dk-border h-full flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="bg-white/20 p-1.5 rounded-lg">
              <BotAvatarIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-white font-bold text-sm">{widgetTitle}</h3>
              <p className="text-orange-100 text-xs">{freeChatsText}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleMinimize}
              className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Minimize"
            >
              <HiOutlineX className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50/50 dark:bg-dk-inset/50">
          {messages.map((msg, idx) => (
            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                msg.role === 'user' 
                  ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-br-md' 
                  : 'bg-white dark:bg-dk-surface text-gray-800 dark:text-dk-text rounded-bl-md shadow-sm border border-gray-100 dark:border-dk-border'
              }`}>
                {msg.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <BotAvatarIcon className="w-4 h-4" />
                    <span className="text-xs font-medium text-gray-500 dark:text-dk-muted">Foundy</span>
                  </div>
                )}
                <p
                  className={`text-sm leading-relaxed ${msg.role === 'user' ? '' : 'text-gray-700 dark:text-dk-text2'}`}
                  dangerouslySetInnerHTML={{ __html: formatMarkdown(msg.content) }}
                />
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-white dark:bg-dk-surface rounded-2xl rounded-bl-md shadow-sm border border-gray-100 dark:border-dk-border px-4 py-3">
                <div className="flex items-center gap-1.5">
                  <BotAvatarIcon className="w-4 h-4" />
                  <span className="text-xs text-gray-500 dark:text-dk-muted">Typing...</span>
                </div>
                <div className="flex gap-1 mt-2">
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          {quotaExceeded && !contactForm && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4">
              <p className="text-amber-800 dark:text-amber-300 text-sm font-medium mb-3">{contactReason === 'busy' ? busyTitle : quotaTitle}</p>
              <form onSubmit={handleContactSubmit} className="space-y-3">
                <input
                  type="text"
                  placeholder="Họ và tên"
                  value={contactData.name}
                  onChange={(e) => setContactData({...contactData, name: e.target.value})}
                  className="w-full px-3 py-2 text-sm border border-amber-200 dark:border-amber-800 bg-white dark:bg-dk-surface text-slate-800 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                  required
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={contactData.email}
                  onChange={(e) => setContactData({...contactData, email: e.target.value})}
                  className="w-full px-3 py-2 text-sm border border-amber-200 dark:border-amber-800 bg-white dark:bg-dk-surface text-slate-800 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                  required
                />
                <input
                  type="tel"
                  placeholder="Số điện thoại"
                  value={contactData.phone}
                  onChange={(e) => setContactData({...contactData, phone: e.target.value})}
                  className="w-full px-3 py-2 text-sm border border-amber-200 dark:border-amber-800 bg-white dark:bg-dk-surface text-slate-800 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                  required
                />
                <textarea
                  placeholder="Câu hỏi của bạn"
                  value={contactData.message}
                  onChange={(e) => setContactData({...contactData, message: e.target.value})}
                  className="w-full px-3 py-2 text-sm border border-amber-200 dark:border-amber-800 bg-white dark:bg-dk-surface text-slate-800 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
                  rows={2}
                />
                <button
                  type="submit"
                  className="w-full bg-amber-500 hover:bg-amber-600 text-white font-medium py-2 rounded-lg transition-colors"
                >
                  Gửi yêu cầu
                </button>
              </form>
            </div>
          )}

          {contactForm?.success && (
            <div className="bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded-xl p-4 text-center">
              <div className="text-green-500 mb-2">
                <CheckIcon className="w-8 h-8 mx-auto" />
              </div>
              <p className="text-green-800 dark:text-green-300 font-medium">Đã gửi thành công!</p>
              <p className="text-green-600 dark:text-green-400 text-sm mt-1">Đội ngũ tư vấn sẽ gọi lại cho bạn trong 24 giờ.</p>
            </div>
          )}

          {contactForm?.error && (
            <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3 text-center">
              <p className="text-red-600 dark:text-red-400 text-sm">{contactForm.error}</p>
            </div>
          )}

          {/* Quick Reply Suggestions */}
          {showSuggestions && messages.length <= 2 && quickReplies.length > 0 && (
            <div className="bg-gradient-to-t from-gray-50 dark:from-dk-inset pt-3 -mx-5 px-5">
              <p className="text-xs font-medium text-gray-500 dark:text-dk-muted mb-2 flex items-center gap-1.5">
                <HiOutlineSparkles className="w-3 h-3 text-orange-500" />
                {suggestionsTitle}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {quickReplies.map((reply) => (
                  <button
                    key={reply.id}
                    onClick={() => handleQuickReply(reply)}
                    className="px-3 py-1.5 bg-white dark:bg-dk-surface border border-gray-200 dark:border-dk-border hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/30 text-gray-600 dark:text-dk-text2 hover:text-orange-700 dark:hover:text-orange-300 rounded-full text-xs font-medium transition-all duration-150 shadow-sm hover:shadow"
                  >
                    {reply.text}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <form id="hero-chat-form" onSubmit={handleSubmit} className="border-t border-gray-100 dark:border-dk-border p-4 bg-white dark:bg-dk-surface">
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={handleInputChange}
              onKeyPress={handleKeyPress}
              placeholder={placeholderText}
              disabled={isLoading || quotaExceeded}
              className="flex-1 px-4 py-2.5 bg-gray-100 dark:bg-dk-raised border-0 text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading || quotaExceeded}
              className="bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 disabled:from-gray-300 dark:disabled:from-dk-strong disabled:to-gray-300 dark:disabled:to-dk-strong text-white p-2.5 rounded-full transition-all shadow-md hover:shadow-lg disabled:shadow-none"
              aria-label="Send message"
            >
              <SendIcon className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
