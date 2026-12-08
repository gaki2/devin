import { updateGroupSchema } from "@devin/contracts";
import { type FormEvent, useRef, useState } from "react";
import {
  api,
  type Dashboard,
  type Group,
  type LocalServer,
  serverName,
  shortAddress,
} from "../types";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

type Actions = {
  close: () => void;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
};

export function EditGroupDialog({
  group,
  data,
  close,
  refresh,
  notify,
  returnFocusTo,
}: Actions & {
  group: Group;
  data: Dashboard;
  returnFocusTo: HTMLElement;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [draftName, setName] = useState<string | null>(null);
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [chosenPrimary, setChosenPrimary] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const currentGroup = data.groups.find((item) => item.id === group.id) ?? group;
  const name = draftName ?? currentGroup.name;
  const available = data.servers.filter(
    (s) => s.status === "running" && (!s.groupId || s.groupId === group.id),
  );
  const selected = available.filter((s) => changes[s.id] ?? s.groupId === group.id);
  const web = selected.filter((s) => s.web && s.url);
  const hiddenPrimary =
    currentGroup.primaryId && !available.some((s) => s.id === currentGroup.primaryId);
  const primaryId =
    web.find((s) => s.id === chosenPrimary)?.id ??
    web.find((s) => s.id === currentGroup.primaryId)?.id ??
    (hiddenPrimary ? "" : (web[0]?.id ?? ""));

  function change(server: LocalServer, checked: boolean) {
    setChanges((previous) => {
      const next = { ...previous };
      if (checked === (server.groupId === group.id)) delete next[server.id];
      else next[server.id] = checked;
      return next;
    });
    if (!checked && chosenPrimary === server.id) setChosenPrimary("");
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !name.trim()) return;
    setPending(true);
    setError("");
    try {
      const edits = available.filter(
        (s) => changes[s.id] !== undefined && changes[s.id] !== (s.groupId === group.id),
      );
      // Apply edits to the latest group membership, including members hidden from the form.
      const memberIds = new Set(
        data.servers.filter((s) => s.groupId === group.id).map((s) => s.id),
      );
      for (const server of edits) {
        if (changes[server.id]) memberIds.add(server.id);
        else memberIds.delete(server.id);
      }
      const replacedPrimary = edits.some((s) => s.id === currentGroup.primaryId && !changes[s.id]);
      await api(`/api/groups/${encodeURIComponent(group.id)}`, {
        method: "PATCH",
        body: JSON.stringify(
          updateGroupSchema.parse({
            name: name.trim() !== currentGroup.name ? name.trim() : undefined,
            serverIds: edits.length ? [...memberIds] : undefined,
            primaryId:
              primaryId &&
              primaryId !== currentGroup.primaryId &&
              (primaryId === chosenPrimary || replacedPrimary)
                ? primaryId
                : undefined,
          }),
        ),
      });
      await refresh();
      notify("그룹을 수정했어요.");
      close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "저장에 실패했어요.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      title="작업 그룹 편집"
      onClose={close}
      busy={pending}
      returnFocusTo={returnFocusTo}
      initialFocusRef={nameRef}
    >
      <form onSubmit={save} className="dialog-form" aria-busy={pending}>
        <label className="field-label">
          그룹 이름
          <input
            ref={nameRef}
            required
            maxLength={160}
            pattern={".*\\S.*"}
            title="공백 이외의 글자를 한 자 이상 입력해 주세요."
            readOnly={pending}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="예: 문서 저장"
          />
        </label>
        <fieldset className="field-group" disabled={pending}>
          <legend>
            포함할 서버 <span>{selected.length}개 선택</span>
          </legend>
          <div className="choice-list">
            {available.map((s) => (
              <label className="choice-row" key={s.id}>
                <input
                  type="checkbox"
                  checked={changes[s.id] ?? s.groupId === group.id}
                  onChange={(e) => change(s, e.target.checked)}
                />
                <span>
                  <strong>{serverName(s)}</strong>
                  <small>
                    {s.name !== serverName(s) ? `${s.name} · ` : ""}
                    {shortAddress(s)}
                  </small>
                </span>
              </label>
            ))}
            {!available.length && (
              <p className="choice-empty">
                추가할 서버가 없어요. 서버를 실행한 뒤 그룹에 담을 수 있어요.
              </p>
            )}
          </div>
        </fieldset>
        {web.length > 0 && (
          <label className="field-label">
            대표 화면
            <select
              disabled={pending}
              value={primaryId}
              onChange={(e) => setChosenPrimary(e.target.value)}
            >
              {hiddenPrimary && <option value="">기존 설정 유지</option>}
              {web.map((s) => (
                <option key={s.id} value={s.id}>
                  {serverName(s)} · {s.name} · {shortAddress(s)}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button variant="outline" onClick={close} disabled={pending}>
            취소
          </Button>
          <Button type="submit" aria-disabled={pending}>
            {pending ? "저장 중…" : "변경 저장"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
