import type { Agentation as AgentationToolbar } from "agentation";
import { Activity, useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "./ui/dialog";

const preferenceKey = "devin.agentation.enabled";

function readPreference() {
  try {
    return localStorage.getItem(preferenceKey) === "true";
  } catch {
    return false;
  }
}

export function useAgentation() {
  const [enabled, setEnabled] = useState(readPreference);
  const [Toolbar, setToolbar] = useState<typeof AgentationToolbar | null>(null);
  const change = useCallback((next: boolean) => {
    setEnabled(next);
    try {
      // An explicit enable also ends the SDK's "Hide Until Restart" for this window.
      if (next) sessionStorage.removeItem("agentation-session-toolbar-hidden");
      localStorage.setItem(preferenceKey, String(next));
    } catch {
      toast.message("이 창에서만 설정을 적용했어요.");
    }
  }, []);

  useEffect(() => {
    if (!enabled || Toolbar) return;
    let cancelled = false;
    import("agentation").then(
      (module) => {
        if (!cancelled) setToolbar(() => module.Agentation);
      },
      () => {
        if (cancelled) return;
        change(false);
        toast.error("Agentation을 불러오지 못했어요.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, Toolbar, change]);

  return { enabled, change, Toolbar };
}

export function FeedbackLayer({
  Toolbar,
  paused,
  settingsContainer,
}: {
  Toolbar: typeof AgentationToolbar;
  paused: boolean;
  settingsContainer: HTMLElement | null;
}) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  // The SDK moves its existing portal into settings so its controls share the dialog's focus scope.
  return (
    <aside
      className="agentation-feedback"
      ref={setContainer}
      lang="en"
      aria-label="Agentation feedback"
    >
      {container && (
        <Activity mode={paused ? "hidden" : "visible"}>
          <Toolbar appName="Devin" portalContainer={settingsContainer ?? container} />
        </Activity>
      )}
    </aside>
  );
}

export function SettingsDialog({
  enabled,
  change,
  close,
  trigger,
  onFeedbackContainer,
}: {
  enabled: boolean;
  change: (value: boolean) => void;
  close: () => void;
  trigger: HTMLElement;
  onFeedbackContainer: (element: HTMLElement | null) => void;
}) {
  const id = useId();
  const control = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      title="설정"
      onClose={close}
      returnFocusTo={trigger}
      initialFocusRef={control}
      feedbackControls={enabled}
    >
      {enabled && (
        <aside
          ref={onFeedbackContainer}
          className="agentation-feedback"
          lang="en"
          aria-label="Agentation feedback"
        />
      )}
      <label className="settings-toggle">
        <span className="settings-copy">
          <strong id={id}>Agentation</strong>
          <small id={`${id}-description`}>화면 요소를 선택해 피드백을 남길 수 있어요.</small>
        </span>
        <input
          className="settings-switch"
          ref={control}
          type="checkbox"
          role="switch"
          aria-labelledby={id}
          aria-describedby={`${id}-description`}
          checked={enabled}
          aria-checked={enabled}
          onChange={(event) => change(event.currentTarget.checked)}
        />
      </label>
    </Dialog>
  );
}
