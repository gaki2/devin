import { stateSchema } from "@devin/contracts";
import { RefreshCw, Search, Server, Settings, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import { EditGroupDialog } from "./components/forms";
import { ServerSection } from "./components/server-list";
import { FeedbackLayer, SettingsDialog, useAgentation } from "./components/settings";
import { Button } from "./components/ui/button";
import { api, type Dashboard, type Group, shortAddress } from "./types";
import { useStopServers } from "./use-stop-servers";

type OpenDialog =
  | { type: "settings"; trigger: HTMLElement }
  | { type: "group"; group: Group; trigger: HTMLElement };

export function App() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [settingsContainer, setSettingsContainer] = useState<HTMLElement | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const feedback = useAgentation();
  const [query, setQuery] = useState("");
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const [resultFold, setResultFold] = useState<Record<string, boolean>>({});
  const generation = useRef(0);
  const requestsInFlight = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    requestsInFlight.current++;
    try {
      const state = stateSchema.parse(await api<unknown>("/api/state"));
      if (generation.current === id) {
        setData(state);
        setError("");
      }
    } catch (reason) {
      if (generation.current === id)
        setError(reason instanceof Error ? reason.message : "서버 목록을 가져올 수 없어요.");
    } finally {
      requestsInFlight.current--;
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden && !requestsInFlight.current) void refresh();
    }, 3000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      generation.current++;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);
  const { pending, stop } = useStopServers(refresh);
  const notify = toast.message;
  const servers = data?.servers.filter((server) => server.status === "running") ?? [];
  const groups = data?.groups ?? [];
  const term = query.trim().toLowerCase();
  const buckets = [...groups, undefined].flatMap((group) => {
    const members = servers.filter((s) => s.groupId === (group?.id ?? null));
    const matchGroup = !term || group?.name.toLowerCase().includes(term);
    const visible = matchGroup
      ? members
      : members.filter((s) =>
          [s.name, s.project, s.chatName, s.cwd, s.port, shortAddress(s)]
            .join(" ")
            .toLowerCase()
            .includes(term),
        );
    return visible.length ? [{ group, members, visible }] : [];
  });
  const visibleCount = buckets.reduce((sum, bucket) => sum + bucket.visible.length, 0);
  const expandedGroups = term ? resultFold : fold;
  const setExpandedGroups = term ? setResultFold : setFold;
  function updateQuery(value: string) {
    setQuery(value);
    setResultFold({});
  }
  const empty = !servers.length;
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <span className="wordmark">Devin</span>
          <Button
            variant="ghost"
            size="icon"
            className="settings-button"
            aria-label="설정"
            title="설정"
            aria-haspopup="dialog"
            data-feedback-toolbar={feedback.enabled ? "" : undefined}
            onClick={(event) => setDialog({ type: "settings", trigger: event.currentTarget })}
          >
            <Settings size={18} aria-hidden="true" />
          </Button>
        </div>
      </header>
      <main className="dashboard" tabIndex={-1} aria-labelledby="dashboard-title">
        <div className="page-heading">
          <div className="page-title">
            <h1 id="dashboard-title">실행 중인 서버</h1>
            {data && <span className="server-count">{servers.length}개</span>}
          </div>
          <div className="search-field">
            <Search size={15} aria-hidden="true" />
            <input
              ref={search}
              type="text"
              aria-label="서버 검색"
              aria-controls="server-results"
              placeholder="서버 검색"
              value={query}
              onChange={(e) => updateQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="검색 지우기"
                onClick={() => {
                  updateQuery("");
                  search.current?.focus();
                }}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <section className="server-area" aria-labelledby="servers-title">
          <h2 id="servers-title" className="sr-only">
            서버 목록
          </h2>
          <span className="sr-only" role="status" aria-atomic="true">
            {data ? `표시된 서버 ${visibleCount}개` : ""}
          </span>
          {error && (
            <div className="connection-error" role="alert">
              <span>로컬 서비스 연결을 확인해 주세요. {error}</span>
              <Button size="sm" variant="outline" onClick={refresh}>
                <RefreshCw size={13} aria-hidden="true" />
                다시 연결
              </Button>
            </div>
          )}
          <div id="server-results">
            {!data && !error && (
              <div className="empty-state" role="status">
                <RefreshCw size={22} className="spinner" aria-hidden="true" />
                <h3>서버 목록을 불러오는 중이에요</h3>
              </div>
            )}
            {data &&
              (!buckets.length ? (
                <div className="empty-state">
                  <span className="empty-icon" aria-hidden="true">
                    {empty ? <Server size={23} strokeWidth={1.4} /> : <Search size={23} />}
                  </span>
                  <h3>{empty ? "실행 중인 서버가 없어요" : "검색 결과가 없어요"}</h3>
                  {!empty && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        updateQuery("");
                        search.current?.focus();
                      }}
                    >
                      검색 초기화
                    </Button>
                  )}
                </div>
              ) : (
                <div className="group-list">
                  {buckets.map(({ group, members, visible }, index) => {
                    const key = group?.id ?? "__ungrouped";
                    const expanded = expandedGroups[key] ?? (!!term || index === 0);
                    return (
                      <ServerSection
                        key={key}
                        group={group}
                        members={members}
                        visible={visible}
                        expanded={expanded}
                        toggle={() => setExpandedGroups((prev) => ({ ...prev, [key]: !expanded }))}
                        notify={notify}
                        edit={
                          group
                            ? (trigger) => setDialog({ type: "group", group, trigger })
                            : undefined
                        }
                        stop={stop}
                        pending={pending}
                      />
                    );
                  })}
                </div>
              ))}
          </div>
        </section>
      </main>
      {dialog?.type === "settings" && (
        <SettingsDialog
          enabled={feedback.enabled}
          change={feedback.change}
          close={() => setDialog(null)}
          trigger={dialog.trigger}
          onFeedbackContainer={setSettingsContainer}
        />
      )}
      {dialog?.type === "group" && data && (
        <EditGroupDialog
          data={data}
          group={dialog.group}
          returnFocusTo={dialog.trigger}
          close={() => setDialog(null)}
          refresh={refresh}
          notify={notify}
        />
      )}
      {feedback.enabled && feedback.Toolbar && (
        <FeedbackLayer
          Toolbar={feedback.Toolbar}
          settingsContainer={settingsContainer}
          paused={dialog?.type === "group"}
        />
      )}
      <Toaster
        position="top-center"
        closeButton
        theme="light"
        containerAriaLabel="알림"
        toastOptions={{ closeButtonAriaLabel: "알림 닫기" }}
      />
    </div>
  );
}
