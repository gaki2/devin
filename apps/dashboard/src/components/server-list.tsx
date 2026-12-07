import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderOpen,
  MessageSquare,
  Pencil,
  Trash2,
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
  const title = server.name || name;
  const subtitle =
    server.project && server.project !== title ? server.project : `포트 ${server.port}`;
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
          <span className="server-identity">
            <strong>{title}</strong> <small>{subtitle}</small>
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
  const visibleIds = new Set(visible.map((server) => server.id));
  const showGroupStop = running.every((server) => visibleIds.has(server.id));
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const primary = members.find((s) => s.id === group?.primaryId);
  const url = webAddress(primary);
  return (
    <section
      aria-labelledby={titleId}
      className={group ? "server-section" : "server-section ungrouped-section"}
    >
      <div className="group-heading">
        <h3 className="group-heading-title">
          <button
            className="group-toggle"
            type="button"
            onClick={toggle}
            aria-expanded={expanded}
            aria-controls={panelId}
          >
            <Chevron className="group-chevron" aria-hidden="true" size={15} />
            <span id={titleId} className="group-title">
              {groupName}
            </span>
            <span className="group-progress" aria-hidden="true">
              {visible.length < members.length
                ? `${members.length}개 중 ${visible.length}개 표시`
                : `${running.length}/${members.length} 실행 중`}
            </span>
            <span className="sr-only">
              서버 {members.length}개 중 {running.length}개 실행 중
              {visible.length < members.length && ` · 조건에 맞는 서버 ${visible.length}개`}
            </span>
          </button>
        </h3>
        {group && (
          <div className="group-actions">
            {url && primary && (
              <a
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "group-primary",
                })}
                href={url}
                title={`${primary.name || serverName(primary)} 열기`}
                target="_blank"
                rel="noreferrer"
              >
                <span className="group-primary-label">{primary.name || serverName(primary)}</span>{" "}
                열기
                <span className="sr-only"> · {groupName} 대표 화면을 브라우저에서 열기</span>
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
            {showGroupStop && (
              <Button
                variant="ghost"
                size="sm"
                className="stop-button"
                title={stopping ? "종료 중" : `실행 중인 서버 ${running.length}개 종료`}
                aria-label={`${group.name} 그룹 종료 · 실행 중인 서버 ${running.length}개`}
                disabled={!running.length || stopping}
                aria-busy={stopping}
                onClick={() => stop(running, group.name)}
              >
                <Trash2 aria-hidden="true" size={15} />
                그룹 종료
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="group-members" id={panelId} hidden={!expanded}>
        {expanded &&
          (visible.length > 0 ? (
            <div>
              <div className="row-columns" aria-hidden="true">
                <span>서버 / 프로젝트</span>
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
