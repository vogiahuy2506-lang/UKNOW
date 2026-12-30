import { useEffect, useState } from 'react';
import { HiOutlineX, HiOutlineTrash, HiOutlineSparkles } from 'react-icons/hi';
import { toast } from 'react-hot-toast';
import aiApi from '../../../services/aiApi';

const CATEGORY_META = {
  tone: { label: 'Giọng văn & xưng hô', cls: 'bg-[#FFF3EB] text-[#C84A12] dark:bg-orange-950/50 dark:text-orange-300' },
  schedule: { label: 'Lịch gửi', cls: 'bg-[#EEF6F0] text-[#1F7A4D] dark:bg-emerald-950/50 dark:text-emerald-300' },
  channel: { label: 'Kênh ưu tiên', cls: 'bg-[#F3EFE8] text-[#5C554C] dark:bg-dk-inset dark:text-dk-text2' },
  general: { label: 'Ghi nhớ chung', cls: 'bg-[#F3EFE8] text-[#5C554C] dark:bg-dk-inset dark:text-dk-text2' },
};

/**
 * Modal xem & xoá các thói quen shop mà Founder AI Copilot đã ghi nhớ (Workspace Memory).
 */
export default function CopilotMemoryModal({ isOpen, onClose }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState('tone');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    aiApi.getWorkspaceMemories()
      .then((res) => {
        if (active) setItems(Array.isArray(res?.data) ? res.data : []);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAdd = async (e) => {
    e.preventDefault();
    const content = newContent.trim();
    if (!content || saving) return;
    setSaving(true);
    try {
      const res = await aiApi.createWorkspaceMemory({ category: newCategory, content });
      if (res?.data) setItems((prev) => [res.data, ...prev]);
      setNewContent('');
      toast.success('Đã thêm ghi nhớ mới cho Trợ lý');
    } catch {
      toast.error('Không thể lưu ghi nhớ lúc này');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await aiApi.deleteWorkspaceMemory(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      toast.success('Đã xoá ghi nhớ');
    } catch {
      toast.error('Không thể xoá ghi nhớ lúc này');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2C2825]/35 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-3xl border border-[#E7DFD3] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-white dark:bg-dk-surface border-b border-[#ECE6DC] dark:border-dk-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[#FFF3EB] dark:bg-orange-950/50 text-[#E85A1B] flex items-center justify-center">
              <HiOutlineSparkles className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-[#2C2825] dark:text-dk-text">
                Trí nhớ của Trợ lý AI
              </h3>
              <p className="text-xs text-[#7A7369] dark:text-dk-muted">
                Những thói quen, giọng văn bạn đã dặn AI áp dụng
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[#7A7369] hover:bg-[#F3EDE3] dark:hover:bg-dk-raised transition-colors"
            aria-label="Đóng"
          >
            <HiOutlineX className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="px-5 pt-4 pb-3 bg-[#F7F2E9] dark:bg-dk-raised border-b border-[#ECE6DC] dark:border-dk-border space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset px-2.5 py-1.5 text-xs text-[#2C2825] dark:text-dk-text focus:outline-none focus:border-[#E85A1B]"
            >
              <option value="tone">Giọng văn &amp; xưng hô</option>
              <option value="schedule">Lịch gửi</option>
              <option value="channel">Kênh ưu tiên</option>
              <option value="general">Ghi nhớ chung</option>
            </select>
            <input
              type="text"
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Thêm quy tắc mới (vd: Xưng là bên em, ít emoji)…"
              className="flex-1 min-w-[180px] rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset px-3 py-1.5 text-xs text-[#2C2825] dark:text-dk-text placeholder-[#9A948A] focus:outline-none focus:border-[#E85A1B]"
            />
            <button
              type="submit"
              disabled={saving || !newContent.trim()}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] disabled:opacity-50 transition-colors shrink-0"
            >
              {saving ? 'Đang lưu…' : 'Thêm'}
            </button>
          </div>
        </form>

        <div className="p-5 max-h-[55vh] overflow-y-auto space-y-2.5">
          {loading ? (
            <p className="text-sm text-center text-[#7A7369] dark:text-dk-muted py-8">
              Đang tải trí nhớ…
            </p>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#DFD6C7] dark:border-dk-border bg-white/70 dark:bg-dk-inset p-6 text-center">
              <p className="text-sm font-medium text-[#2C2825] dark:text-dk-text">
                Trợ lý chưa ghi nhớ quy tắc riêng nào
              </p>
              <p className="text-xs text-[#7A7369] dark:text-dk-muted mt-1 leading-relaxed">
                Bạn chỉ cần nhắn trong khung chat, ví dụ: &ldquo;Từ giờ viết tin nhắn xưng là bên em, gọi khách là anh/chị và hạn chế emoji nhé&rdquo; — AI sẽ tự lưu lại ở đây.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const meta = CATEGORY_META[item.category] || CATEGORY_META.general;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-4 py-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${meta.cls}`}>
                      {meta.label}
                    </span>
                    <p className="text-sm text-[#2C2825] dark:text-dk-text mt-1.5 leading-relaxed">
                      {item.content}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-1.5 rounded-full text-[#8A847A] hover:text-red-600 hover:bg-red-50 dark:hover:bg-dk-inset transition-colors shrink-0"
                    title="Xoá ghi nhớ này"
                  >
                    <HiOutlineTrash className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
