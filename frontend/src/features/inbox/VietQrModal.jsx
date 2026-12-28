import { useEffect, useMemo, useState } from 'react';
import {
  HiOutlineQrcode,
  HiOutlineX,
  HiOutlineCog,
  HiOutlineClipboardCopy,
  HiOutlinePaperAirplane,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import chatbotApi from '../chatbot/services/chatbotApi.service';
import productApiService from '../products/services/productApi.service';

const VN_BANKS = [
  { bin: '970436', short: 'VCB', name: 'Vietcombank' },
  { bin: '970407', short: 'TCB', name: 'Techcombank' },
  { bin: '970422', short: 'MB', name: 'MB Bank' },
  { bin: '970416', short: 'ACB', name: 'ACB' },
  { bin: '970418', short: 'BIDV', name: 'BIDV' },
  { bin: '970415', short: 'ICB', name: 'VietinBank' },
  { bin: '970432', short: 'VPB', name: 'VPBank' },
  { bin: '970423', short: 'TPB', name: 'TPBank' },
  { bin: '970403', short: 'STB', name: 'Sacombank' },
  { bin: '970405', short: 'VBA', name: 'Agribank' },
  { bin: '970441', short: 'VIB', name: 'VIB' },
  { bin: '970437', short: 'HDB', name: 'HDBank' },
];

const fmtMoney = (v) => Number(v || 0).toLocaleString('vi-VN');

/**
 * Modal tạo mã VietQR chuyển khoản nhanh ngay trong Hộp thư:
 * - Cài 1 lần STK ngân hàng của shop (lưu Postgres qua /inbox/bank-account)
 * - Chọn nhanh Sản phẩm có sẵn hoặc nhập số tiền + nội dung CK
 * - Sinh ảnh VietQR chuẩn img.vietqr.io và chèn thông tin chuyển khoản vào ô chat trong 1 bấm
 */
export default function VietQrModal({ open, onClose, visitorName = '', onInsertMessage, onMarkWaitingPayment }) {
  const [bankConfig, setBankConfig] = useState(null);
  const [loadingBank, setLoadingBank] = useState(false);
  const [editingBank, setEditingBank] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [bankForm, setBankForm] = useState({
    bankBin: '970422',
    bankName: 'MB Bank',
    accountNo: '',
    accountName: '',
  });

  const [products, setProducts] = useState([]);
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [autoMarkWaiting, setAutoMarkWaiting] = useState(true);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoadingBank(true);
    setMemo(visitorName ? `Thanh toan ${visitorName}`.slice(0, 60) : 'Thanh toan don hang');

    Promise.allSettled([
      typeof chatbotApi.getInboxBankAccount === 'function' ? chatbotApi.getInboxBankAccount() : Promise.resolve(null),
      productApiService.getProducts?.({ limit: 30, status: 'active' }) || Promise.resolve(null),
    ]).then(([bankRes, prodRes]) => {
      if (!alive) return;
      const cfg = bankRes.status === 'fulfilled' ? bankRes.value?.data || null : null;
      setBankConfig(cfg);
      if (cfg) {
        setBankForm({
          bankBin: cfg.bankBin,
          bankName: cfg.bankName,
          accountNo: cfg.accountNo,
          accountName: cfg.accountName,
        });
        setEditingBank(false);
      } else {
        setEditingBank(true);
      }

      const rawProds =
        prodRes.status === 'fulfilled'
          ? prodRes.value?.data?.data?.products || prodRes.value?.data?.products || prodRes.value?.data?.data || []
          : [];
      setProducts(Array.isArray(rawProds) ? rawProds.slice(0, 20) : []);
      setLoadingBank(false);
    });

    return () => {
      alive = false;
    };
  }, [open, visitorName]);

  const numericAmount = useMemo(() => {
    const digits = String(amount || '').replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
  }, [amount]);

  const qrUrl = useMemo(() => {
    if (!bankConfig?.bankBin || !bankConfig?.accountNo) return '';
    const params = new URLSearchParams();
    if (numericAmount > 0) params.set('amount', String(numericAmount));
    if (memo.trim()) params.set('addInfo', memo.trim());
    if (bankConfig.accountName) params.set('accountName', bankConfig.accountName);
    return `https://img.vietqr.io/image/${encodeURIComponent(bankConfig.bankBin)}-${encodeURIComponent(
      bankConfig.accountNo
    )}-compact2.png?${params.toString()}`;
  }, [bankConfig, numericAmount, memo]);

  if (!open) return null;

  const handleSaveBank = async (e) => {
    e.preventDefault();
    if (!bankForm.accountNo.trim() || !bankForm.accountName.trim()) {
      toast.error('Vui lòng nhập Số tài khoản và Tên chủ tài khoản');
      return;
    }
    setSavingBank(true);
    try {
      const selectedBank = VN_BANKS.find((b) => b.bin === bankForm.bankBin);
      const res = await chatbotApi.saveInboxBankAccount({
        bankBin: bankForm.bankBin,
        bankName: selectedBank?.name || bankForm.bankName || bankForm.bankBin,
        accountNo: bankForm.accountNo.trim(),
        accountName: bankForm.accountName.trim().toUpperCase(),
      });
      if (res?.success && res.data) {
        setBankConfig(res.data);
        setEditingBank(false);
        toast.success('Đã lưu thông tin ngân hàng của shop');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể lưu thông tin ngân hàng');
    } finally {
      setSavingBank(false);
    }
  };

  const handleInsertToChat = () => {
    if (!bankConfig) return;
    const lines = [
      'Dạ em gửi anh/chị thông tin chuyển khoản ạ:',
      `- Ngân hàng: ${bankConfig.bankName}`,
      `- Số tài khoản: ${bankConfig.accountNo}`,
      `- Chủ tài khoản: ${bankConfig.accountName}`,
    ];
    if (numericAmount > 0) {
      lines.push(`- Số tiền: ${fmtMoney(numericAmount)}đ`);
    }
    if (memo.trim()) {
      lines.push(`- Nội dung CK: ${memo.trim()}`);
    }
    if (qrUrl) {
      lines.push(`Mã QR chuyển nhanh: ${qrUrl}`);
    }
    lines.push('Chuyển xong anh/chị chụp màn hình gửi em xác nhận đơn ngay nhé ạ!');
    onInsertMessage?.(lines.join('\n'));
    if (autoMarkWaiting && typeof onMarkWaitingPayment === 'function') {
      const noteLine = `[VietQR] ${numericAmount > 0 ? `${fmtMoney(numericAmount)}đ · ` : ''}${memo.trim() || 'Chờ thanh toán'}`;
      onMarkWaitingPayment(noteLine);
    }
    onClose?.();
  };

  const handleCopyLink = () => {
    if (!qrUrl) return;
    navigator.clipboard?.writeText(qrUrl);
    toast.success('Đã sao chép đường dẫn ảnh QR');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#E85A1B] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#E85A1B] flex items-center justify-center">
              <HiOutlineQrcode className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="font-editorial text-base font-semibold leading-tight">
                Gửi mã VietQR thanh toán
              </h3>
              <p className="text-[11px] text-stone-400">
                Tạo nhanh thông tin chuyển khoản chuẩn xác 100%
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {bankConfig && !editingBank && (
              <button
                type="button"
                onClick={() => setEditingBank(true)}
                className="p-1.5 rounded-full text-stone-400 hover:text-white hover:bg-white/10"
                title="Đổi tài khoản ngân hàng"
              >
                <HiOutlineCog className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-stone-400 hover:text-white hover:bg-white/10"
              aria-label="Đóng"
            >
              <HiOutlineX className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 max-h-[75vh] overflow-y-auto space-y-4">
          {loadingBank ? (
            <div className="py-10 text-center text-xs text-[#78726A] dark:text-dk-muted">
              Đang tải thông tin ngân hàng...
            </div>
          ) : editingBank ? (
            <form onSubmit={handleSaveBank} className="space-y-3.5">
              <p className="text-xs text-[#66625B] dark:text-dk-text2 leading-relaxed">
                Cài đặt 1 lần tài khoản nhận tiền của shop — lần sau chỉ cần chọn sản phẩm hoặc nhập số tiền là gửi ngay.
              </p>
              <div>
                <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text mb-1">
                  Ngân hàng
                </label>
                <select
                  value={bankForm.bankBin}
                  onChange={(e) => {
                    const b = VN_BANKS.find((x) => x.bin === e.target.value);
                    setBankForm((p) => ({
                      ...p,
                      bankBin: e.target.value,
                      bankName: b?.name || e.target.value,
                    }));
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-sm text-[#2C2825] dark:text-dk-text"
                >
                  {VN_BANKS.map((b) => (
                    <option key={b.bin} value={b.bin}>
                      {b.name} ({b.short})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text mb-1">
                  Số tài khoản
                </label>
                <input
                  type="text"
                  required
                  value={bankForm.accountNo}
                  onChange={(e) => setBankForm((p) => ({ ...p, accountNo: e.target.value }))}
                  placeholder="VD: 0901234567 hoặc 1903..."
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-sm text-[#2C2825] dark:text-dk-text"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text mb-1">
                  Tên chủ tài khoản (không dấu)
                </label>
                <input
                  type="text"
                  required
                  value={bankForm.accountName}
                  onChange={(e) => setBankForm((p) => ({ ...p, accountName: e.target.value }))}
                  placeholder="VD: NGUYEN VAN A"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-sm text-[#2C2825] dark:text-dk-text uppercase"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                {bankConfig && (
                  <button
                    type="button"
                    onClick={() => setEditingBank(false)}
                    className="px-4 py-2 rounded-full border border-[#E5DDD0] dark:border-dk-border text-xs font-semibold text-[#524E47] dark:text-dk-text2"
                  >
                    Huỷ
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingBank}
                  className="px-5 py-2.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingBank ? 'Đang lưu...' : 'Lưu tài khoản ngân hàng'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Quick pick product */}
              {products.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text mb-1.5">
                    Chọn nhanh từ Sản phẩm (tuỳ chọn)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const p = products.find((item) => String(item.id) === e.target.value);
                      if (!p) return;
                      const priceNum = Number(p.priceAmount || p.price_amount || String(p.price || '').replace(/[^\d]/g, '') || 0);
                      if (priceNum > 0) setAmount(String(priceNum));
                      setMemo(`TT ${p.productName || p.product_name || 'Don hang'}`.slice(0, 60));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-xs text-[#2C2825] dark:text-dk-text"
                  >
                    <option value="">— Chọn sản phẩm để tự điền giá —</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.productName || p.product_name} {p.price ? `(${p.price})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text mb-1">
                    Số tiền (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="VD: 299000"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-sm font-mono text-[#2C2825] dark:text-dk-text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text mb-1">
                    Nội dung chuyển khoản
                  </label>
                  <input
                    type="text"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    placeholder="Thanh toan don hang"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-sm text-[#2C2825] dark:text-dk-text"
                  />
                </div>
              </div>

              {/* QR Preview Card */}
              <div className="rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border p-4 text-center">
                {qrUrl && (
                  <img
                    src={qrUrl}
                    alt="Mã VietQR chuyển khoản"
                    className="w-52 h-auto mx-auto rounded-xl border border-[#ECE6DC] bg-white p-1.5"
                  />
                )}
                <div className="mt-2.5 text-xs text-[#524E47] dark:text-dk-text2 space-y-0.5">
                  <p className="font-semibold text-[#2C2825] dark:text-dk-text">
                    {bankConfig.bankName} · {bankConfig.accountNo}
                  </p>
                  <p className="font-mono text-[11px]">{bankConfig.accountName}</p>
                  {numericAmount > 0 && (
                    <p className="font-semibold text-[#E85A1B] dark:text-orange-400">
                      {fmtMoney(numericAmount)}đ
                    </p>
                  )}
                </div>
              </div>

              {typeof onMarkWaitingPayment === 'function' && (
                <label className="flex items-center gap-2 text-xs text-[#524E47] dark:text-dk-text2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoMarkWaiting}
                    onChange={(e) => setAutoMarkWaiting(e.target.checked)}
                    className="h-4 w-4 rounded border-[#D9CFC0] text-[#E85A1B] focus:ring-[#E85A1B]"
                  />
                  <span>Tự gắn nhãn <strong>Chờ thanh toán</strong> &amp; lưu ghi chú đơn vào CRM Mini</span>
                </label>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-raised text-xs font-semibold text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]"
                >
                  <HiOutlineClipboardCopy className="w-4 h-4" />
                  Copy link QR
                </button>
                <button
                  type="button"
                  onClick={handleInsertToChat}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold transition-colors"
                >
                  <HiOutlinePaperAirplane className="w-4 h-4 rotate-90" />
                  Chèn vào ô tin nhắn
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
