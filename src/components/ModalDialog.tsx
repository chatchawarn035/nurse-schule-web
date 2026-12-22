import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  titleId?: string;
  variant?: 'sheet' | 'modal';
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
  statusMessage?: string;
  closeLabel?: string;
}

function isPointOutsideRect(clientX: number, clientY: number, rect: DOMRect): boolean {
  return (
    clientY < rect.top ||
    clientY > rect.bottom ||
    clientX < rect.left ||
    clientX > rect.right
  );
}

export function ModalDialog({
  open,
  onClose,
  title,
  titleId,
  variant = 'modal',
  headerExtra,
  children,
  statusMessage,
  closeLabel = 'Close',
}: ModalDialogProps) {
  const generatedId = useId();
  const resolvedTitleId = titleId ?? generatedId;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  const closingFromPropRef = useRef(false);
  const pointerDownOutsideRef = useRef(false);

  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.returnValue = '';
        dialog.showModal();
      }
    } else if (dialog.open) {
      closingFromPropRef.current = true;
      dialog.close();
      closingFromPropRef.current = false;
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      if (!closingFromPropRef.current) {
        onCloseRef.current();
      }
    };

    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // Safari fallback for declarative <dialog closedby="any"> light-dismiss.
  // Tracks both pointerdown and pointerup outside the dialog bounding rect so
  // dragging text selection out of the dialog never dismisses it accidentally.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
    if (supportsClosedBy) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target !== dialog) {
        pointerDownOutsideRef.current = false;
        return;
      }
      pointerDownOutsideRef.current = isPointOutsideRect(
        event.clientX,
        event.clientY,
        dialog.getBoundingClientRect(),
      );
    };

    const handlePointerUp = (event: PointerEvent) => {
      const startedOutside = pointerDownOutsideRef.current;
      pointerDownOutsideRef.current = false;

      if (!startedOutside || event.target !== dialog) return;
      if (isPointOutsideRect(event.clientX, event.clientY, dialog.getBoundingClientRect())) {
        dialog.close();
      }
    };

    const handlePointerCancel = () => {
      pointerDownOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    dialog.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
      dialog.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, []);

  const dialogVariantClass =
    variant === 'sheet' ? 'app-dialog app-dialog--sheet' : 'app-dialog app-dialog--modal';

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={resolvedTitleId}
      className={dialogVariantClass}
    >
      {variant === 'sheet' && (
        <div
          className="flex justify-center pt-2.5 pb-1 md:hidden"
          aria-hidden="true"
        >
          <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h2
            id={resolvedTitleId}
            className="truncate text-base font-semibold leading-snug text-[var(--text-primary)] sm:text-lg"
          >
            {title}
          </h2>
        </div>

        {headerExtra && <div className="flex shrink-0 items-center gap-1.5">{headerExtra}</div>}

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={closeLabel}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>

      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {statusMessage ?? ''}
      </div>
    </dialog>
  );
}
