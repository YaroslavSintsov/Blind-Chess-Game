import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Настройка для WebSocket сервера
  http2: false, // WebSocket требует HTTP/1.1
  allowedDevOrigins: ["192.168.0.204"],

  // Отключаем сжатие для WebSocket (socket.io не работает хорошо со сжатием)
  compress: false,

  // Передаем заголовок Origin для WebSocket
  async headers() {
    return [
      {
        source: "/",
        headers: [
          {
            key: "Access-Control-Allow-Origin",
            value: "*",
          },
          {
            key: "Access-Control-Allow-Credentials",
            value: "true",
          },
        ],
      },
    ];
  },

  // Настройка для production
  env: {
    WEBSOCKET_PORT: process.env.WEBSOCKET_PORT || "3001",
  },
};

export default nextConfig;
