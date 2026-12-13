import { useEffect, useRef, useState } from "react";
import type {
  ClientMessage,
  ServerMessage,
} from "../../server/webSocketServer";
import socketIoClient from "socket.io-client";

const SOCKET_URL =
  process.env.NEXT_PUBLIC_WEBSOCKET_URL ||
  `ws://${window.location.hostname}:3001`;

type UseWebSocketResult = {
  isConnected: boolean;
  sendMessage: (message: ClientMessage) => Promise<void>;
  send: (event: string, data: any) => void;
} & Partial<Record<keyof ServerMessage, any>>; // Добавляет типы для обработки ответов

export function useWebSocket(): UseWebSocketResult {
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<InstanceType<typeof socketIoClient> | null>(null);

  useEffect(() => {
    // Создаем WebSocket соединение через Socket.IO
    socketRef.current = socketIoClient(SOCKET_URL, {
      transports: ["websocket"],
      forceNew: true,
    });

    // Подключение
    socketRef.current.on("connect", () => {
      console.log("[WebSocket] Connected to server");
      setIsConnected(true);

      // Сообщаем сервер о подключении (если это новая страница)
      socketRef.current.emit("ping", "");
    });

    // Отключение
    socketRef.current.on("disconnect", (reason) => {
      console.log("[WebSocket] Disconnected:", reason);
      setIsConnected(false);
    });

    // Обработка ошибок соединения
    socketRef.current.on("connect_error", (error) => {
      console.error("[WebSocket] Connection error:", error.message);
    });

    // Подписка на события сервера
    const unsubscribe = socketRef.current?.onAny((event: string, data: any) => {
      if (data.type && data.type !== "ping") {
        // Обрабатываем событие как ServerMessage
        switch (data.type) {
          case "gameJoined":
            console.log("[WebSocket] Game joined", data);
            break;
          case "moveMade":
            console.log("[WebSocket] Move made", data);
            break;
          case "getFenResponse":
            console.log("[WebSocket] FEN response", data);
            break;
          case "gameEnded":
            console.log("[WebSocket] Game ended", data);
            break;
          case "playerJoined":
            console.log("[WebSocket] Player joined", data);
            break;
          case "playerLeft":
            console.log("[WebSocket] Player left");
            break;
          case "error":
            console.error("[WebSocket] Error:", data.message);
            break;
        }
      }
    });

    return () => {
      unsubscribe();
      socketRef.current?.disconnect();
    };
  }, []);

  // Отправка сообщения на сервер
  const sendMessage = async (message: ClientMessage) => {
    if (!socketRef.current || !isConnected) {
      throw new Error("WebSocket not connected");
    }

    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error("No response from server"));
      }, 5000); // Таймаут 5 секунд

      socketRef.current.onceAny(
        "*",
        (event: string, data: any) => {
          clearTimeout(timeoutId);

          if (data.type === message.type) {
            resolve(data);
          } else {
            reject(new Error(`Expected ${message.type}, got ${data.type}`));
          }
        },
        5000,
      ); // Таймаут на ответ

      socketRef.current.emit(event, JSON.stringify(message));
    });
  };

  // Простая отправка события без ожидания ответа
  const send = (event: string, data: any) => {
    if (socketRef.current && isConnected) {
      socketRef.current.emit(event, data);
    }
  };

  return {
    isConnected,
    sendMessage,
    send,

    // Удобные методы для ответов сервера
    onGameJoined: (callback: any) => socketRef.current?.onAny("*", callback),
    onMoveMade: (callback: any) => socketRef.current?.onAny("*", callback),
    onGetFenResponse: (callback: any) =>
      socketRef.current?.onAny("*", callback),
    onGameEnded: (callback: any) => socketRef.current?.onAny("*", callback),
    onPlayerJoined: (callback: any) => socketRef.current?.onAny("*", callback),
    onPlayerLeft: (callback: any) => socketRef.current?.onAny("*", callback),
    onError: (callback: any) => socketRef.current?.onAny("*", callback),
  };
}
