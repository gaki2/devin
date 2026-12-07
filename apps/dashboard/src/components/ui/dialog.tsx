import * as Primitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "./button";

export function Dialog({
  title,
  description,
  returnFocusTo,
  initialFocusRef,
  feedbackControls,
  onClose,
  busy,
  children,
}: {
  title: string;
  description?: string;
  returnFocusTo: HTMLElement;
  initialFocusRef?: RefObject<HTMLElement | null>;
  feedbackControls?: boolean;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <Primitive.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Primitive.Portal>
        <Primitive.Overlay className="dialog-overlay" />
        <Primitive.Content
          className="dialog-panel"
          data-feedback-toolbar={feedbackControls ? "" : undefined}
          aria-modal="true"
          onOpenAutoFocus={(event) => {
            if (initialFocusRef?.current) {
              event.preventDefault();
              initialFocusRef.current.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = returnFocusTo.isConnected
              ? returnFocusTo
              : document.querySelector("main");
            target?.focus();
          }}
        >
          <div className="dialog-heading">
            <div>
              <Primitive.Title>{title}</Primitive.Title>
              {description && <Primitive.Description>{description}</Primitive.Description>}
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} disabled={busy} aria-label="닫기">
              <X aria-hidden="true" size={17} />
            </Button>
          </div>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
