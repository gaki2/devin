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
  const [name, setName] = useState(group.name);
  const [ids, setIds] = useState(() =>
    data.servers.filter((s) => s.groupId === group.id).map((s) => s.id),
  );
  const [primaryId, setPrimaryId] = useState(group.primaryId ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const available = data.servers.filter((s) => !s.groupId || s.groupId === group.id);
  const web = available.filter((s) => ids.includes(s.id) && s.web && s.url);
  function change(server: LocalServer, checked: boolean) {
    setIds((prev) => (checked ? [...prev, server.id] : prev.filter((id) => id !== server.id)));
    if (!checked && primaryId === server.id) setPrimaryId("");
    else if (checked && server.web && server.url && !primaryId && web.length === 0)
      setPrimaryId(server.id);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !name.trim()) return;
    setPending(true);
    setError("");
    try {
      await api(`/api/groups/${encodeURIComponent(group.id)}`, {
        method: "PATCH",
        body: JSON.stringify(
          updateGroupSchema.parse({
            name: name.trim(),
            serverIds: ids,
            primaryId: primaryId || web[0]?.id || null,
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
            포함할 서버 <span>{ids.length}개 선택</span>
          </legend>
          <div className="choice-list">
            {available.map((s) => (
              <label className="choice-row" key={s.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(s.id)}
                  onChange={(e) => change(s, e.target.checked)}
                />
                <span>
                  <strong>{serverName(s)}</strong>
                  <small>
                    {s.name !== serverName(s) ? `${s.name} · ` : ""}
                    {shortAddress(s)}
                  </small>
                </span>
                <span className={s.status === "running" ? "server-state running" : "server-state"}>
                  <span
                    aria-hidden="true"
                    className={s.status === "running" ? "status-dot live" : "status-dot"}
                  />
                  {s.status === "running" ? "실행 중" : "종료됨"}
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
              value={primaryId || web[0]?.id || ""}
              onChange={(e) => setPrimaryId(e.target.value)}
            >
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
