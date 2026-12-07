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

type Filter = "all" | "running" | "stopped";
type OpenDialog =
  | { type: "settings"; trigger: HTMLElement }
  | { type: "group"; group: Group; trigger: HTMLElement };
const filters: { id: Filter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "running", label: "실행 중" },
  { id: "stopped", label: "종료됨" },
];

export function App() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [settingsContainer, setSettingsContainer] = useState<HTMLElement | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const feedback = useAgentation();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [fold, setFold] = useState<Record<string, boolean>>({});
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
  const servers = data?.servers ?? [];
  const groups = data?.groups ?? [];
  const running = servers.filter((s) => s.status === "running").length;
  const term = query.trim().toLowerCase();
  const buckets = [...groups, undefined]
    .map((group) => {
      const members = servers.filter((s) => (s.groupId || null) === (group?.id || null));
      const matchGroup = term && group?.name.toLowerCase().includes(term);
      const visible = members.filter(
        (s) =>
          (filter === "all" || s.status === filter) &&
          (!term ||
            matchGroup ||
            [s.name, s.project, s.chatName, s.cwd, s.port, shortAddress(s)]
              .join(" ")
              .toLowerCase()
              .includes(term)),
      );
      const groupOnly = group && !members.length && filter === "all" && (!term || matchGroup);
      return { group, members, visible, show: !!(visible.length || groupOnly) };
    })
    .filter((b) => b.show);
  const visibleServers = buckets.reduce((sum, bucket) => sum + bucket.visible.length, 0);
  const empty = !groups.length && !servers.length;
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
          <h1 id="dashboard-title">서버 대시보드</h1>
          <dl className="metrics">
            {[
              { label: "실행 중", value: running },
              { label: "그룹", value: groups.length },
              { label: "종료됨", value: servers.length - running },
            ].map(({ label, value }) => (
              <div className="metric" key={label}>
                <dt className="metric-label">{label}</dt>
                <dd className="metric-value">{data ? value : "–"}</dd>
              </div>
            ))}
          </dl>
        </div>
        <section className="server-area" aria-labelledby="servers-title">
          <div className="list-controls">
            <h2 id="servers-title" className="sr-only">
              서버 목록
            </h2>
            <div className="list-tools">
              <fieldset className="filter-bar" aria-label="서버 상태 필터">
                {filters.map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    aria-pressed={filter === f.id}
                    aria-controls="server-results"
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </fieldset>
              <div className="search-field">
                <Search size={15} aria-hidden="true" />
                <input
                  ref={search}
                  type="text"
                  aria-label="서버 검색"
                  aria-controls="server-results"
                  placeholder="서버 검색"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    type="button"
                    aria-label="검색 지우기"
                    onClick={() => {
                      setQuery("");
                      search.current?.focus();
                    }}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
          <span className="sr-only" role="status" aria-atomic="true">
            {data ? `표시된 서버 ${visibleServers}개` : ""}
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
              (empty || !buckets.length ? (
                <div className="empty-state">
                  <span className="empty-icon" aria-hidden="true">
                    {empty ? <Server size={23} strokeWidth={1.4} /> : <Search size={23} />}
                  </span>
                  <h3>{empty ? "등록된 서버가 없어요" : "조건에 맞는 서버가 없어요"}</h3>
                  {!empty && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setQuery("");
                        setFilter("all");
                        search.current?.focus();
                      }}
                    >
                      필터 초기화
                    </Button>
                  )}
                </div>
              ) : (
                <div className="group-list">
                  {buckets.map(({ group, members, visible }) => {
                    const key = group?.id ?? "__ungrouped";
                    const expanded = fold[key] ?? (!group || !!term || filter !== "all");
                    return (
                      <ServerSection
                        key={key}
                        group={group}
                        members={members}
                        visible={visible}
                        expanded={expanded}
                        toggle={() => setFold((prev) => ({ ...prev, [key]: !expanded }))}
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
