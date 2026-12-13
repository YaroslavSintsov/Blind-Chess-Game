"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import MenuBtn from "@/src/components/menu-btn";
import Modal from "@/src/components/modal";
import OnlineGame from "./online-game";
import styles from "./online-game.module.css";

export default function Game() {
  const [hideBoard, setHideBoard] = useState(false);

  // Состояния для модальных окон
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  return (
    <>
      <div className={`menu-container ${styles.page}`}>
        <aside className="menu-left">
          <div className="menu-wrapper">
            <div className="menu-top">
              <div className="menu-after">
                <p className="project-name">Blind chess master</p>
                <div className="account">
                  <p className="account-title">Аккаунт</p>
                  <div className="logo">
                    <Image
                      src="/user-icon.png"
                      width={100}
                      height={100}
                      alt="User Icon"
                    />
                    <div className="info-group">
                      <p>User123</p>
                      <p>____ elo</p>
                    </div>
                  </div>
                </div>
              </div>
              <hr />
              <div className="menu-before">
                <MenuBtn></MenuBtn>
              </div>
            </div>
            <div className="menu-bottom">
              {/* Кнопки вызова модальных окон */}
              <button
                className="menu-href modal-btn"
                onClick={() => setIsSettingsOpen(true)}
              >
                Настройки
              </button>
              <button
                className="menu-href modal-btn"
                onClick={() => setIsHelpOpen(true)}
              >
                Помощь
              </button>
            </div>
          </div>
        </aside>
        <Suspense fallback={<p role="status">Загрузка игры…</p>}>
          <OnlineGame hideBoard={hideBoard} />
        </Suspense>
      </div>
      <Modal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        title="Настройки игры"
      >
        <div className="setting-item">
          <label htmlFor="sound">Звуковые эффекты:</label>
          <input type="checkbox" id="sound" defaultChecked />
        </div>
        <div className="setting-item">
          <label htmlFor="blind-mode">Скрыть пустую доску:</label>
          <input
            type="checkbox"
            id="blind-mode"
            checked={hideBoard}
            onChange={(event) => setHideBoard(event.target.checked)}
          />
        </div>
        <div className="setting-item">
          <label htmlFor="theme">Тема доски:</label>
          <select id="theme">
            <option value="classic">Классическая</option>
            <option value="dark">Темная</option>
          </select>
        </div>
      </Modal>

      {/* Модальное окно Помощи */}
      <Modal
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
        title="Помощь и правила"
      >
        <p>
          <strong>Blind Chess Master</strong> — это сервис для игры в шахматы
          «вслепую».
        </p>
        <p>
          <strong>Основные возможности:</strong>
        </p>
        <ul
          style={{
            paddingLeft: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <li>Вводить ходы с клавиатуры (например, e2e4, Nf3 или O-O).</li>
          <li>Тренировать визуализацию доски в режиме «Тактика».</li>
          <li>Соревноваться с друзьями в реальном времени.</li>
        </ul>
        <p>
          При возникновении проблем пишите в поддержку:{" "}
          <code>support@blindchess.com</code>
        </p>
      </Modal>
    </>
  );
}
