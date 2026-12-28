import { useEffect, useRef, useState } from 'react';
import { HiOutlineMicrophone } from 'react-icons/hi';
import toast from 'react-hot-toast';

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Nút nhập bằng giọng nói tiếng Việt (Web Speech API, 0 chi phí).
 * Tự ẩn gọn nếu trình duyệt không hỗ trợ (vd: một số trình duyệt cũ hoặc môi trường test JSDOM).
 */
export default function VoiceDictationButton({ onTranscript, disabled = false, compact = false }) {
  const Ctor = getSpeechRecognitionCtor();
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
  }, []);

  if (!Ctor) return null;

  const toggleVoice = () => {
    if (disabled) return;
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'vi-VN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => setListening(true);
      recognition.onend = () => setListening(false);
      recognition.onerror = (event) => {
        setListening(false);
        if (event?.error === 'not-allowed') {
          toast.error('Trình duyệt chưa cấp quyền micro. Hãy bật quyền micro để nói tiếng Việt.');
        }
      };
      recognition.onresult = (event) => {
        const transcript = event?.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          onTranscript?.(transcript);
        }
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggleVoice}
      disabled={disabled}
      title={listening ? 'Đang nghe... bấm để dừng' : 'Nói bằng giọng nói tiếng Việt'}
      aria-label={listening ? 'Dừng ghi giọng nói' : 'Nhập bằng giọng nói tiếng Việt'}
      data-testid="ai-voice-input-btn"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-xl transition-colors disabled:opacity-50 ${
        listening
          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 font-semibold'
          : 'text-slate-500 dark:text-dk-muted hover:text-[#E85A1B] dark:hover:text-orange-400 hover:bg-[#FEF3C7]/40 dark:hover:bg-orange-950/40'
      }`}
    >
      <HiOutlineMicrophone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {!compact && <span>{listening ? 'Đang nghe...' : 'Nói'}</span>}
    </button>
  );
}
