"use client";

import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import styles from "./online-game.module.css";

type Color = "white" | "black";
type Joined = { type: "joined"; room: string; color: Color; token: string };
type GameState = {
  type: "state";
  online: number;
  turn: Color;
  moves: string[];
  check: boolean;
  result: string | null;
  reason: string | null;
};
type ServerMessage = Joined | GameState | { type: "error"; message: string };

const files = "abcdefgh".split("");
const ranks = [8, 7, 6, 5, 4, 3, 2, 1];
const reasons: Record<string, string> = {
  checkmate: "Мат",
  stalemate: "Пат",
  insufficient_material: "Недостаточно материала",
  seventyfive_moves: "Правило 75 ходов",
  fivefold_repetition: "Пятикратное повторение позиции",
};

function socketUrl() {
  const { protocol, host, hostname } = window.location;
  return (
    process.env.NEXT_PUBLIC_CHESS_WS_URL ||
    (protocol === "https:" ? `wss://${host}/ws` : `ws://${hostname}:8765/ws`)
  );
}

function OnlineBoard() {
  return (
    <div className={styles.board} aria-hidden="true">
      {ranks.map((rank, row) =>
        files.map((file, column) => (
          <div
            key={file + rank}
            className={`${styles.square} ${(row + column) % 2 === 0 ? styles.light : styles.dark}`}
          >
            {column === 0 && <span className={styles.rank}>{rank}</span>}
            {row === 7 && <span className={styles.file}>{file}</span>}
          </div>
        )),
      )}
    </div>
  );
}

export default function OnlineGame({ hideBoard }: { hideBoard: boolean }) {
  const search = useSearchParams();
  const socketRef = useRef<WebSocket | null>(null);
  const inviteRef = useRef<HTMLInputElement>(null);
  const pendingMove = useRef<number | null>(null);
  const [connection, setConnection] = useState<
    "idle" | "connecting" | "online" | "offline"
  >("idle");
  const [joined, setJoined] = useState<Joined | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [move, setMove] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [invite, setInvite] = useState("");

  useEffect(
    () => () => {
      const socket = socketRef.current;
      socketRef.current = null;
      socket?.close();
    },
    [],
  );

  function connect(room?: string) {
    const oldSocket = socketRef.current;
    socketRef.current = null;
    oldSocket?.close();
    setConnection("connecting");
    setGame(null);
    setMove("");
    pendingMove.current = null;
    setSending(false);
    setNotice("");
    setCopyStatus("");
    if (!room || room !== joined?.room) {
      setJoined(null);
      setInvite("");
    }

    let socket: WebSocket;
    try {
      socket = new WebSocket(socketUrl());
    } catch {
      setConnection("offline");
      setNotice("Проверьте адрес WebSocket-сервера.");
      return;
    }
    socketRef.current = socket;
    let entered = false;

    socket.onopen = () => {
      if (socketRef.current !== socket) return;
      let token = room === joined?.room ? joined?.token : undefined;
      if (room && !token) {
        try {
          token =
            window.sessionStorage.getItem(`blind-chess:${room}`) ?? undefined;
        } catch {
          // Хранилище вкладки может быть недоступно в браузере.
        }
      }
      socket.send(
        JSON.stringify(
          room ? { type: "join", room, token } : { type: "create" },
        ),
      );
    };

    socket.onmessage = ({ data }) => {
      if (socketRef.current !== socket) return;
      const message = JSON.parse(data) as ServerMessage;
      if (message.type === "joined") {
        entered = true;
        setJoined(message);
        setConnection("online");
        try {
          window.sessionStorage.setItem(
            `blind-chess:${message.room}`,
            message.token,
          );
        } catch {
          // До перезагрузки страницы ключ всё равно есть в joined.
        }
        const url = new URL(window.location.href);
        url.searchParams.set("room", message.room);
        window.history.replaceState(null, "", url.href);
        setInvite(url.href);
      } else if (message.type === "state") {
        setGame(message);
        if (
          pendingMove.current !== null &&
          message.moves.length > pendingMove.current
        ) {
          pendingMove.current = null;
          setMove("");
        }
        setSending(false);
      } else if (message.type === "error") {
        setNotice(message.message);
        pendingMove.current = null;
        setSending(false);
        if (!entered) {
          socketRef.current = null;
          socket.close();
          setConnection("offline");
        }
      }
    };

    socket.onclose = ({ code }) => {
      if (socketRef.current !== socket) return;
      socketRef.current = null;
      setConnection("offline");
      setSending(false);
      setNotice(
        code === 4000
          ? "Этот цвет открыт в другом подключении."
          : entered
            ? "Связь потеряна. Войдите в комнату снова."
            : "Сервер недоступен. Проверьте, запущен ли он.",
      );
    };
  }

  const canMove =
    connection === "online" &&
    game?.online === 2 &&
    !game.result &&
    game.turn === joined?.color;

  function sendMove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const socket = socketRef.current;
    const notation = move.trim();
    if (
      !canMove ||
      !game ||
      !notation ||
      sending ||
      socket?.readyState !== WebSocket.OPEN
    )
      return;
    pendingMove.current = game.moves.length;
    setSending(true);
    setNotice("");
    socket.send(JSON.stringify({ type: "move", move: notation }));
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      setCopyStatus("Ссылка скопирована.");
    } catch {
      inviteRef.current?.focus();
      inviteRef.current?.select();
      setCopyStatus("Ссылка выделена. Скопируйте её вручную.");
    }
  }

  let status = "Создайте комнату или войдите по коду.";
  if (connection === "connecting") status = "Подключение…";
  else if (connection === "offline") status = "Нет соединения";
  else if (game?.result)
    status = `${reasons[game.reason ?? ""] ?? "Партия завершена"}. ${game.result}`;
  else if (game && game.online < 2) {
    status = game.moves.length
      ? "Пауза. Ожидаем соперника."
      : "Ожидаем соперника.";
  } else if (game) {
    status = `${game.turn === joined?.color ? "Ваш ход" : "Ход соперника"}${game.check ? ". Шах!" : ""}`;
  }

  const connected = connection === "online";
  const lastMove = game?.moves.at(-1);

  return (
    <main className={styles.game}>
      <section className={styles.panel} aria-labelledby="online-title">
        <h1 id="online-title">Партия по сети</h1>
        <p role="status">{status}</p>
        {notice && (
          <p className={styles.notice} role="alert">
            {notice}
          </p>
        )}
        {joined && (
          <p>Ваш цвет — {joined.color === "white" ? "белые" : "чёрные"}.</p>
        )}

        {!connected && (
          <form
            className={styles.controls}
            onSubmit={(event) => {
              event.preventDefault();
              const code = String(
                new FormData(event.currentTarget).get("room") ?? "",
              ).trim();
              if (code) connect(code);
            }}
          >
            <label htmlFor="online-room">Код комнаты</label>
            <input
              id="online-room"
              name="room"
              defaultValue={joined?.room ?? search?.get("room") ?? ""}
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={32}
            />
            <button type="submit" disabled={connection === "connecting"}>
              Войти в комнату
            </button>
          </form>
        )}

        {invite && connected && (
          <div className={styles.controls}>
            <label htmlFor="online-invite">Ссылка для соперника</label>
            <input id="online-invite" ref={inviteRef} value={invite} readOnly />
            <button type="button" onClick={copyInvite}>
              Копировать ссылку
            </button>
            {copyStatus && <p role="status">{copyStatus}</p>}
          </div>
        )}

        <button
          type="button"
          onClick={() => connect()}
          disabled={connection === "connecting"}
        >
          {joined ? "Новая комната" : "Создать комнату"}
        </button>

        {joined && (
          <form className={styles.controls} onSubmit={sendMove}>
            <label htmlFor="online-move">Ваш ход</label>
            <input
              id="online-move"
              value={move}
              placeholder="e2e4 или Nf3"
              maxLength={16}
              onChange={(event) => setMove(event.target.value)}
              autoCapitalize="none"
              spellCheck={false}
              disabled={!canMove || sending}
            />
            <button
              type="submit"
              disabled={!canMove || !move.trim() || sending}
            >
              Отправить ход
            </button>
          </form>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="online-history">
        {!hideBoard && <OnlineBoard />}
        <h2 id="online-history">Ходы партии</h2>
        <p>{lastMove ? `Последний ход — ${lastMove}` : "Ходов пока нет."}</p>
        {game && game.moves.length > 0 && (
          <ol className={styles.history}>
            {game.moves.map((notation, index) => (
              <li key={index}>{notation}</li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
