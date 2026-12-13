"use client";

import React, { useState, useCallback } from "react";
import {
  ClientWebSocketServer,
  useWebSocket,
} from "../../components/ClientWebSocketServer";
import type {
  ClientMessage,
  ServerMessage,
} from "../../../server/webSocketServer";

const initFen = () =>
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export default function WebSocketServerDemoPage() {
  const { socket, isConnected, send } = useWebSocket();

  const [currentFen, setCurrentFen] = useState(initFen());
  const [gameHistory, setGameHistory] = useState<string[]>([initFen()]);
  const [username, setUsername] = useState("");
  const [roomId, setRoomId] = useState("");
  const [color, setColor] = useState<"w" | "b">("w");
  const [gameStarted, setGameStarted] = useState(false);

  // Обработка событий сервера
  useWebSocket().onGameJoined?.((data: any) => {
    console.log("[Demo] Game joined:", data);
    if (data.type === "gameJoined") {
      setRoomId(data.gameId);
      setColor(data.color as "w" | "b");
      setGameStarted(true);
      setCurrentFen(data.fen || initFen());
      setGameHistory([currentFen]);
    }
  });

  useWebSocket().onMoveMade?.((data: any) => {
    console.log("[Demo] Move made:", data);
    if (data.type === "moveMade") {
      setCurrentFen(data.fen || initFen());
      setGameHistory([...gameHistory, data.fen]);
    }
  });

  useWebSocket().onGetFenResponse?.((data: any) => {
    console.log("[Demo] FEN response:", data);
    if (data.type === "getFenResponse") {
      setCurrentFen(data.fen || initFen());
    }
  });

  useWebSocket().onGameEnded?.((data: any) => {
    console.log("[Demo] Game ended:", data);
    if (data.type === "gameEnded") {
      alert(`Game ended! Winner: ${data.winner}`);
      setGameStarted(false);
      setCurrentFen(initFen());
      setGameHistory([initFen()]);
    }
  });

  // Отправка FEN запроса
  const handleGetFen = useCallback(async () => {
    if (isConnected) {
      try {
        await send({ type: "getFen" as const, gameId: roomId });
        setCurrentFen(initFen());
      } catch (error) {
        console.error("Error getting FEN:", error);
      }
    }
  }, [isConnected, roomId, send]);

  // Создание запроса на присоединение к игре
  const handleJoinGame = useCallback(async () => {
    if (!username || !roomId) return;

    try {
      await send({
        type: "joinGame" as const,
        roomId,
        username,
        color,
      } as ClientMessage);

      setRoomId(roomId);
      setGameStarted(true);
    } catch (error) {
      console.error("Error joining game:", error);
    }
  }, [username, roomId, color, isConnected, send]);

  // Хендлер на ход соперника (для отладки)
  const handleMoveMade = useCallback(
    (data: any) => {
      if (data.type === "moveMade") {
        setCurrentFen(data.fen);
        setGameHistory([...gameHistory, data.fen]);
      }
    },
    [gameHistory],
  );

  return (
    <div style={styles.container}>
      <h1>Next.js WebSocket Server Demo</h1>

      {!isConnected ? (
        <div style={styles.notConnected}>
          <p>WebSocket server not connected!</p>
          <p>
            Make sure the dev server is running with: npm run websocketserver
          </p>
        </div>
      ) : (
        <>
          <div style={styles.status}>
            <span data-status={isConnected ? "connected" : "disconnected"}>
              {isConnected ? "✅ Connected" : "❌ Disconnected"}
            </span>
          </div>

          {gameStarted ? (
            <div style={styles.gameContainer}>
              <h2>Game Room: {roomId}</h2>

              <div style={styles.playerInfo}>
                <p>
                  You are playing as:{" "}
                  <strong>{color === "w" ? "White" : "Black"}</strong>
                </p>
              </div>

              {/* Chess board placeholder */}
              <div style={styles.boardPlaceholder}>
                <p>Chess board would render here</p>
                <pre
                  style={{
                    fontFamily: "monospace",
                    whiteSpace: "pre-wrap",
                    fontSize: "12px",
                  }}
                >
                  {currentFen}
                </pre>
              </div>

              <div style={styles.controls}>
                <button onClick={handleGetFen} style={styles.button}>
                  Get FEN
                </button>

                {/* Placeholder buttons for move controls - would integrate with chessboard component */}
                <div style={styles.placeholderControls}>
                  <p>
                    Move controls (integrate with chessboard/react-chessboard)
                  </p>
                </div>
              </div>

              {/* Game history */}
              <div style={styles.history}>
                <h3>Game History</h3>
                <pre>{gameHistory.slice(-5).reverse().join("\n")}</pre>
              </div>
            </div>
          ) : (
            <div style={styles.loginContainer}>
              <h2>Join a Chess Game Room</h2>

              <div style={styles.form}>
                <label>
                  Username:
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    style={styles.input}
                  />
                </label>

                <div style={styles.colors}>
                  <span style={{ display: "block" }}>Choose your color:</span>
                  <button
                    onClick={() => setColor("w")}
                    style={{
                      ...styles.colorButton,
                      backgroundColor: "#ffffff",
                      border: "2px solid #333",
                    }}
                  >
                    White ♔
                  </button>
                  <button
                    onClick={() => setColor("b")}
                    style={{
                      ...styles.colorButton,
                      backgroundColor: "#333",
                      color: "#fff",
                    }}
                  >
                    Black ♕
                  </button>
                </div>

                <label style={styles.label}>
                  Room ID:
                  <input
                    type="text"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    placeholder="Enter room ID (e.g., game-1)"
                    style={{ ...styles.input, marginTop: "8px" }}
                  />
                </label>

                <button
                  onClick={handleJoinGame}
                  style={styles.button}
                  disabled={!username || !roomId}
                >
                  Join Room
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Styles
const styles: Record<string, React.CSSProperties> = {
  container: {
    fontFamily: "system-ui, -apple-system, sans-serif",
    padding: "20px",
    maxWidth: "1200px",
    margin: "0 auto",
  },
  notConnected: {
    textAlign: "center",
    padding: "40px",
    color: "#666",
    backgroundColor: "#f9f9f9",
    borderRadius: "8px",
  },
  status: {
    marginBottom: "20px",
    fontSize: "18px",
    fontWeight: "bold",
  } as const,
  gameContainer: {
    backgroundColor: "#fff",
    border: "1px solid #ddd",
    borderRadius: "8px",
    padding: "20px",
  },
  boardPlaceholder: {
    height: "400px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f0f0f0",
    borderRadius: "8px",
    marginBottom: "20px",
    border: "2px solid #ccc",
  },
  controls: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
  },
  history: {
    marginTop: "20px",
    padding: "15px",
    backgroundColor: "#f9f9f9",
    borderRadius: "8px",
  },
  loginContainer: {
    maxWidth: "400px",
    margin: "0 auto",
    backgroundColor: "#fff",
    border: "1px solid #ddd",
    borderRadius: "8px",
    padding: "20px",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "15px",
  },
  input: {
    width: "100%",
    padding: "10px",
    border: "1px solid #ddd",
    borderRadius: "4px",
    fontSize: "14px",
  },
  colors: {
    display: "flex",
    gap: "10px",
  },
  colorButton: {
    padding: "8px 16px",
    borderRadius: "4px",
    cursor: "pointer",
    fontWeight: "bold",
    border: "none",
    color: "#333",
  },
  button: {
    padding: "12px 24px",
    backgroundColor: "#0070f3",
    color: "white",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: "500",
  },
  placeholderControls: {
    padding: "20px",
    textAlign: "center",
    color: "#666",
    backgroundColor: "#f9f9f9",
    borderRadius: "4px",
  },
} as const;
