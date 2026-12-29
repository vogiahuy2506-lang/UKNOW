import { useState } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineLockClosed, HiOutlineEye, HiOutlineEyeOff, HiOutlineX } from 'react-icons/hi';
import { changePassword } from '../services/authApi.service';
import { useI18n } from '../../../i18n';
import { isValidPassword } from '../../../utils/passwordValidation';

/**
 * Modal đổi mật khẩu cho người dùng đang đăng nhập.
 * `forced` = bắt buộc đổi (không có đường thoát: ẩn nút X và Huỷ).
 */
const ChangePasswordModal = ({ isOpen, onClose, forced = false, onChanged }) => {
  const { t } = useI18n();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [showPasswords, setShowPasswords] = useState({ current: false, new: false, confirm: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  if (!isOpen) return null;

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    setError('');
    setSuccess('');
  };

  const toggleShow = (field) =>
    setShowPasswords((prev) => ({ ...prev, [field]: !prev[field] }));

  const handleClose = () => {
    if (forced) return;
    setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setError('');
    setSuccess('');
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.currentPassword || !form.newPassword || !form.confirmPassword) {
      setError(t('changePassword.validationRequired'));
      return;
    }
    if (!isValidPassword(form.newPassword)) {
      setError(t('changePassword.validationMinLength'));
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError(t('changePassword.validationMismatch'));
      return;
    }

    setLoading(true);
    try {
      const res = await changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      if (res.success) {
        setSuccess(t('changePassword.success'));
        setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        onChanged?.();
      } else {
        setError(res.message || t('changePassword.failed'));
      }
    } catch (err) {
      setError(err?.response?.data?.message || t('changePassword.errorOccurred'));
    } finally {
      setLoading(false);
    }
  };

  const fields = [
    { key: 'currentPassword', label: t('changePassword.currentPassword'), showKey: 'current' },
    { key: 'newPassword', label: t('changePassword.newPassword'), showKey: 'new' },
    { key: 'confirmPassword', label: t('changePassword.confirmNewPassword'), showKey: 'confirm' },
  ];

  return createPortal(
    <div className="modal-overlay p-4" onClick={handleClose}>
      <div
        className="modal-content modal-content-animate w-full max-w-md rounded-3xl overflow-hidden bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-[0_24px_64px_-20px_rgba(44,40,37,0.28)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#FBF8F3] dark:bg-dk-raised/60 border-b border-[#ECE6DC] dark:border-dk-border">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5D6C3] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center shrink-0">
              <HiOutlineLockClosed className="w-5 h-5" />
            </div>
            <h2 className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">
              {t('changePassword.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            hidden={forced}
            className="p-1.5 rounded-full text-[#78726A] dark:text-dk-muted hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-strong transition-colors"
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {fields.map(({ key, label, showKey }) => (
            <div key={key}>
              <label className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#524E47] dark:text-dk-text2 mb-1.5">
                {label}
              </label>
              <div className="relative">
                <input
                  type={showPasswords[showKey] ? 'text' : 'password'}
                  value={form[key]}
                  onChange={handleChange(key)}
                  className="w-full pr-10 px-4 py-2.5 border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3]/50 dark:bg-dk-inset text-[#2C2825] dark:text-dk-text placeholder:text-[#A39D94] dark:placeholder:text-dk-muted rounded-2xl text-sm focus:outline-none focus:bg-white dark:focus:bg-dk-inset focus:ring-4 focus:ring-[#E85A1B]/10 focus:border-[#E85A1B] transition-all"
                  placeholder={label}
                  autoComplete={key === 'currentPassword' ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  onClick={() => toggleShow(showKey)}
                  className="absolute inset-y-0 right-3 flex items-center text-[#8A847A] dark:text-dk-muted hover:text-[#E85A1B]"
                  tabIndex={-1}
                >
                  {showPasswords[showKey]
                    ? <HiOutlineEyeOff className="w-4 h-4" />
                    : <HiOutlineEye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ))}

          {error && (
            <p className="text-xs sm:text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-2xl px-3.5 py-2.5">
              {error}
            </p>
          )}
          {success && (
            <p className="text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl px-3.5 py-2.5">
              {success}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#F0EAE0] dark:border-dk-border">
            {!forced && (
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface text-xs sm:text-sm font-semibold text-[#524E47] dark:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors"
              >
                {t('changePassword.cancel')}
              </button>
            )}
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
              disabled={loading}
            >
              {loading ? t('changePassword.saving') : t('changePassword.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export default ChangePasswordModal;
