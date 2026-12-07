import { stopResponseSchema, stopSchema } from "@devin/contracts";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { api, type LocalServer, serverName } from "./types";

function targetName(server: LocalServer) {
  const project = serverName(server);
  return server.name && server.name !== project ? `${project} · ${server.name}` : project;
}

export function useStopServers(refresh: () => Promise<void>) {
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  async function stop(targets: LocalServer[], groupName?: string) {
    if (!targets.length || targets.some((server) => inFlight.current.has(server.id))) return;
    const ids = targets.map((server) => server.id);
    for (const id of ids) inFlight.current.add(id);
    setPending(new Set(inFlight.current));
    const name = groupName ? `${groupName} · 서버 ${targets.length}개` : targetName(targets[0]);
    try {
      const { results } = stopResponseSchema.parse(
        await api<unknown>("/api/stop", {
          method: "POST",
          body: JSON.stringify(stopSchema.parse({ ids })),
        }),
      );
      const byId = new Map(results.map((result) => [result.id, result]));
      const outcomes = targets.map((server) => ({
        server,
        stopped: byId.get(server.id)?.stopped ?? false,
        message: byId.get(server.id)?.message ?? "종료 결과를 확인할 수 없어요.",
      }));
      const finished = outcomes.filter((outcome) => outcome.stopped).length;
      const sameMessage = outcomes.every((outcome) => outcome.message === outcomes[0].message);
      const description = sameMessage ? (
        outcomes[0].message
      ) : (
        <ul className="stop-outcomes">
          {outcomes.map(({ server, message }) => (
            <li key={server.id}>
              <strong>
                {targetName(server)} (:{server.port})
              </strong>{" "}
              · {message}
            </li>
          ))}
        </ul>
      );
      const options = { description, duration: finished === targets.length ? 4500 : 9000 };
      if (finished === targets.length) toast.success(name, options);
      else if (finished) toast.warning(`${name} · ${finished}개 종료 상태 확인`, options);
      else toast.error(name, options);
    } catch (reason) {
      toast.error(`${name} 종료 결과를 확인할 수 없어요.`, {
        description: reason instanceof Error ? reason.message : undefined,
      });
    } finally {
      await refresh();
      for (const id of ids) inFlight.current.delete(id);
      setPending(new Set(inFlight.current));
    }
  }

  return { pending, stop };
}
