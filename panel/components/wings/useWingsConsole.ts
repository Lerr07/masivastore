"use client";

// Konsol Wings: satu WebSocket ke daemon, bukan polling.
// Protokolnya milik Wings (router/websocket): kirim {event,args}; terima
// "auth success" → "console output" | "stats" | "status" | "install output".
// JWT diminta ke /api/wings/console (10 menit) lalu dikirim sebagai event "auth".

import { useCallback, useEffect, useRef, useState } from "react";

export type WsStats = {
  memory_bytes: number;
  cpu_absolute: number;
  disk_bytes?: number;
  uptime?: number;
  state?: string;
  network?: { rx_bytes: number; tx_bytes: number };
};

type Msg = { event: string; args?: string[] };

export function useWingsConsole(uuid: string | null) {
  const [lines, setLines] = useState<string[]>([]);
  const [stats, setStats] = useState<WsStats | null>(null);
  const [state, setState] = useState<string>("offline");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const closed = useRef(false);

  const connect = useCallback(async () => {
    if (!uuid) return;
    setError(null);
    let ticket: { url: string; token: string };
    try {
      const res = await fetch(`/api/wings/console?uuid=${encodeURIComponent(uuid)}`);
      ticket = (await res.json()) as { url: string; token: string };
      if (!res.ok) throw new Error((ticket as unknown as { error?: string }).error ?? `HTTP ${res.status}`);
    } catch (e) {
      setError((e as Error).message);
      return;
    }

    const ws = new WebSocket(ticket.url);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ event: "auth", args: [ticket.token] }));
    };
    ws.onmessage = (ev) => {
      let m: Msg;
      try {
        m = JSON.parse(String(ev.data)) as Msg;
      } catch {
        return;
      }
      const arg = m.args?.[0] ?? "";
      switch (m.event) {
        case "auth success":
          setReady(true);
          ws.send(JSON.stringify({ event: "send logs" }));
          ws.send(JSON.stringify({ event: "send stats" }));
          break;
        case "console output":
        case "install output":
          setLines((prev) => [...prev.slice(-399), arg.replace(/\r/g, "")]);
          break;
        case "stats":
          try {
            setStats(JSON.parse(arg) as WsStats);
          } catch {
            /* abaikan frame rusak */
          }
          break;
        case "status":
          setState(arg.replace(/"/g, ""));
          break;
        case "token expiring":
        case "token expired":
          setReady(false);
          break;
        case "daemon error":
          setError(arg);
          break;
      }
    };
    ws.onclose = () => {
      setReady(false);
      if (!closed.current) setError((e) => e ?? "koneksi konsol terputus");
    };
  }, [uuid]);

  useEffect(() => {
    closed.current = false;
    void connect();
    return () => {
      closed.current = true;
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connect]);

  const send = useCallback((event: string, args: string[]) => {
    const ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ event, args }));
  }, []);

  const command = useCallback((cmd: string) => send("send command", [cmd]), [send]);
  const power = useCallback((action: "start" | "stop" | "restart" | "kill") => send("set state", [action]), [send]);

  return { lines, stats, state, ready, error, command, power, reconnect: connect };
}
