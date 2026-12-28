import PropTypes from 'prop-types';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from './animate-ui/primitives/Dialog';

const SIZE_CLASSES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  full: 'max-w-full mx-4',
};

/**
 * Reusable Modal backed by Animate UI Dialog (Radix + Motion):
 *  - Portal rendering, ESC + overlay click close, Scroll lock
 *  - ARIA dialog semantics, Focus trap & restore focus on close
 *  - Spring scale/fade entrance & exit via AnimatePresence
 */
const Modal = ({ isOpen, onClose, title, children, size = 'md' }) => {
  const maxWidthClass = SIZE_CLASSES[size] || 'max-w-md';

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose?.(); }}>
      <DialogContent
        className={`modal-content w-full ${maxWidthClass} p-6 sm:p-7 m-4`}
        closeLabel="Close dialog"
      >
        {title && (
          <div className="flex items-center justify-between pb-4 mb-5 pr-9 border-b border-[#F0EAE0] dark:border-dk-border">
            <DialogTitle className="font-editorial text-xl font-semibold text-[#141413] dark:text-dk-text">
              {title}
            </DialogTitle>
          </div>
        )}
        <div className="max-h-[calc(90vh-8.5rem)] overflow-y-auto custom-scrollbar">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
};

Modal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string,
  children: PropTypes.node.isRequired,
  size: PropTypes.oneOf(['sm', 'md', 'lg', 'xl', '2xl', 'full']),
};

export default Modal;
