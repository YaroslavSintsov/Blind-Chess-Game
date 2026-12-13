"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
} from "react";
import { io, Socket } from "socket.io-client";
import type {
  ClientMessage,
  ServerMessage,
} from "../../server/webSocketServer";

interface WebSocketContextValue {
  socket: Socket | null;
  isConnected: boolean;
  send: (message: any) => void;
}

const WebSocketContext = createContext<WebSocketContextValue>({
  socket: null,
  isConnected: false,
  send: () => {},
});

export function useWebSocket(): WebSocketContextValue {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error("useWebSocket must be used within ClientWebSocketProvider");
  }
  return context;
}

export interface ClientWebSocketServerProps {
  url?: string; // URL WebSocket сервера (ws://localhost:3001)
  children: React.ReactNode;
}

/**
 * WebSocket Server для клиента — инкапсулирует логику подключения и отправки сообщений.
 * Использует socket.io-client для надёжного соединения с Node.js WebSocket сервером.
 */
export function ClientWebSocketServer({
  url,
  children,
}: ClientWebSocketServerProps) {
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    // Создаем соединение с WebSocket сервером
    const socketUrl =
      url || process.env.NEXT_PUBLIC_WEBSOCKET_URL || "ws://localhost:3001";

    socketRef.current = io(socketUrl, {
      transports: ["websocket"],
      forceNew: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    // Обработчик подключения
    socketRef.current.on("connect", () => {
      console.log("[WebSocket Client] Connected to server");
      setIsConnected(true);

      // Сообщаем сервер о новом подключении (если это новая страница)
      // Можно отправить event:ping или другой идентификатор
    });

    // Обработчик отключения
    socketRef.current.on("disconnect", (reason: string) => {
      console.log("[WebSocket Client] Disconnected:", reason);
      setIsConnected(false);
    });

    // Обработка ошибок соединения
    socketRef.current.on("connect_error", (error: any) => {
      console.error("[WebSocket Client] Connection error:", error.message);

      if (error.type === "unauthorized") {
        console.error("WebSocket connection unauthorized");
      }
    });

    // Подписка на все события сервера через event:any
    const unsubscribe = socketRef.current?.onAny(
      "*",
      (event: string, data: any) => {
        if (!data || !data.type) return;

        console.log(`[WebSocket] ${event}:`, data);

        // Обработка разных типов событий для шахматной игры
        switch (data.type) {
          case "gameJoined":
            console.log("[Game] Joined game", data);
            break;
          case "moveMade":
            console.log("[Game] Move made:", data);
            break;
          case "getFenResponse":
            console.log("[Game] FEN:", data);
            break;
          case "gameEnded":
            console.log("[Game] Game ended", data);
            break;
          case "playerJoined":
            console.log("[Game] Player joined:", data);
            break;
          case "playerLeft":
            console.log("[Game] Player left");
            break;
          case "error":
            console.error("[WebSocket] Error:", data.message);
            break;
        }
      },
      { includeData: true },
    );

    return () => {
      if (unsubscribe) unsubscribe();
      socketRef.current?.disconnect();
    };
  }, [url]);

  // Отправка сообщения на сервер
  const send = async (message: any): Promise<any> => {
    if (!socketRef.current || !isConnected) {
      throw new Error("WebSocket not connected");
    }

    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error("No response from server within 5 seconds"));
      }, 5000);

      socketRef.current.once("*", (event: string, data: any) => {
        clearTimeout(timeoutId);

        if (!data || !data.type) return;

        if (data.type === message.type) {
          resolve(data);
        } else {
          reject(new Error(`Expected ${message.type}, got ${data.type}`));
        }
      });

      socketRef.current.emit(event, JSON.stringify(message));
    });
  };

  return (
    <WebSocketContext.Provider
      value={{ socket: socketRef.current, isConnected, send }}
    >
      {children}
    </WebSocketContext.Provider>
  );
}
