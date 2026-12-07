import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderOpen,
  Layers2,
  MessageSquare,
  Pencil,
  Trash2,
  Unplug,
} from "lucide-react";
import { useId, useState } from "react";
import {
  chatAddress,
  type Group,
  type LocalServer,
  serverName,
  shortAddress,
  webAddress,
} from "../types";
import { Button, buttonVariants } from "./ui/button";

export function ServerRow({
  server,
  stopping,
  stop,
  notify,
}: {
  server: LocalServer;
  stopping: boolean;
  stop: () => void;
  notify: (value: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const running = server.status === "running";
  const url = webAddress(server);
  const chat = chatAddress(server.threadId);
  const name = serverName(server);
  const address = shortAddress(server);
  const roleName = server.name && server.name !== name ? ` ${server.name}` : "";
  const identity = `${name}${roleName} (포트 ${server.port})`;
  return (
    <li className="server-row-wrap">
      <div className="server-row">
        <button
          type="button"
          className="row-name"
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={() => setExpanded(!expanded)}
          title="작업 폴더 보기"
        >
          <span className="server-folder" aria-hidden="true">
            <Folder aria-hidden="true" size={17} strokeWidth={1.65} />
          </span>
          <span className="server-identity">
            <strong>{name}</strong>{" "}
            <small>
              {server.name && server.name !== name ? server.name : `포트 ${server.port}`}
            </small>
          </span>
          <span className="sr-only">{roleName ? ` · 포트 ${server.port}` : ""} · 작업 폴더</span>
        </button>
        <span className={`server-state ${running ? "running" : ""}`}>
          <span className={`status-dot ${running ? "live" : ""}`} aria-hidden="true" />
          {running ? "실행 중" : "종료됨"}
        </span>
        {url ? (
          <a
            className="endpoint"
            href={url}
            target="_blank"
            rel="noreferrer"
            aria-label={`${address} · ${identity} 브라우저에서 열기`}
            title={server.url || address}
          >
            {address}
          </a>
        ) : (
          <span className="endpoint" title={server.url || address}>
            <span className="sr-only">접속 주소 </span>
            {address}
          </span>
        )}
        {chat ? (
          <a
            className="chat-link"
            href={chat}
            target="_blank"
            rel="noreferrer"
            aria-label={`${server.chatName || "Codex 채팅"} · ${identity} 실행 채팅을 Codex에서 열기`}
            title="Codex에서 실행한 채팅 열기"
          >
            <MessageSquare aria-hidden="true" size={13} />
            <span>{server.chatName || "Codex 채팅"}</span>
            <ArrowUpRight aria-hidden="true" size={12} />
          </a>
        ) : (
          <span className="chat-unknown">채팅 미확인</span>
        )}
        <div className="row-actions">
          {!url && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`${identity} 주소 복사`}
              title="주소 복사"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(server.url || address);
                  notify("주소를 복사했어요.");
                } catch {
                  notify(`복사할 주소: ${server.url || address}`);
                }
              }}
            >
              <Copy aria-hidden="true" size={14} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="stop-button"
            disabled={!running || stopping}
            aria-busy={stopping}
            aria-label={`${identity} 서버 종료`}
            title={stopping ? "종료 중" : `${server.name || name} (:${server.port}) 종료`}
            onClick={stop}
          >
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        </div>
      </div>
      <div id={detailId} hidden={!expanded}>
        <div className="row-detail">
          <FolderOpen aria-hidden="true" size={14} />
          <span>작업 폴더</span>
          <code>{server.cwd || "확인할 수 없음"}</code>
        </div>
      </div>
    </li>
  );
}

export function ServerSection({
  group,
  pending,
  members,
  visible,
  expanded,
  toggle,
  edit,
  stop,
  notify,
}: {
  group?: Group;
  pending: ReadonlySet<string>;
  members: LocalServer[];
  visible: LocalServer[];
  expanded: boolean;
  toggle: () => void;
  edit?: (trigger: HTMLButtonElement) => void;
  stop: (targets: LocalServer[], groupName?: string) => void;
  notify: (value: string) => void;
}) {
  const panelId = useId();
  const titleId = useId();
  const groupName = group?.name || "그룹 없음";
  const running = members.filter((server) => server.status === "running");
  const stopping = members.some((server) => pending.has(server.id));
  const primary = members.find((s) => s.id === group?.primaryId);
  const url = webAddress(primary);
  return (
    <section aria-labelledby={titleId} className="server-section">
      <div className="group-heading">
        <h3 className="group-heading-title">
          <button
            className="group-toggle"
            type="button"
            onClick={toggle}
            aria-expanded={expanded}
            aria-controls={panelId}
          >
            <span className={`group-icon ${group ? "" : "ungrouped"}`} aria-hidden="true">
              {group ? (
                <Layers2 aria-hidden="true" size={17} />
              ) : (
                <Unplug aria-hidden="true" size={17} />
              )}
            </span>
            <span id={titleId} className="group-title">
              {groupName}
            </span>
            <span className="group-progress" aria-hidden="true">
              {running.length}/{members.length} 실행 중
            </span>
            <span className="sr-only">
              서버 {members.length}개 중 {running.length}개 실행 중
            </span>
            {expanded ? (
              <ChevronDown aria-hidden="true" size={14} />
            ) : (
              <ChevronRight aria-hidden="true" size={14} />
            )}
          </button>
        </h3>
        {group && (
          <div className="group-actions">
            {url && (
              <a
                className={buttonVariants({ variant: "outline", size: "sm" })}
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                대표 화면<span className="sr-only"> · {groupName} 브라우저에서 열기</span>
                <ArrowUpRight aria-hidden="true" size={13} />
              </a>
            )}
            <Button
              variant="ghost"
              size="icon"
              title="그룹 편집"
              aria-label={`${group.name} 그룹 편집`}
              aria-haspopup="dialog"
              onClick={(event) => edit?.(event.currentTarget)}
            >
              <Pencil aria-hidden="true" size={14} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="stop-button"
              title={stopping ? "종료 중" : `실행 중인 서버 ${running.length}개 종료`}
              aria-label={`${group.name} 그룹 종료`}
              disabled={!running.length || stopping}
              aria-busy={stopping}
              onClick={() => stop(running, group.name)}
            >
              <Trash2 aria-hidden="true" size={15} />
            </Button>
          </div>
        )}
      </div>
      <div id={panelId} hidden={!expanded}>
        {expanded &&
          (visible.length > 0 ? (
            <div>
              <div className="row-columns" aria-hidden="true">
                <span>프로젝트 / 서버</span>
                <span>상태</span>
                <span>접속 주소</span>
                <span>실행한 채팅</span>
                <span />
              </div>
              {/* biome-ignore lint/a11y/noRedundantRoles: Keep unstyled lists exposed to VoiceOver in WebKit. */}
              <ul className="server-list" aria-label={`${groupName} 서버`} role="list">
                {visible.map((server) => (
                  <ServerRow
                    key={server.id}
                    server={server}
                    notify={notify}
                    stopping={pending.has(server.id)}
                    stop={() => stop([server])}
                  />
                ))}
              </ul>
            </div>
          ) : (
            <div className="empty-section">그룹 편집에서 서버를 추가해 주세요.</div>
          ))}
      </div>
    </section>
  );
}
