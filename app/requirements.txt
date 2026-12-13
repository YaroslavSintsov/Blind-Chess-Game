# Сервер шахмат. Браузеры обмениваются с ним текстовыми сообщениями в формате JSON.
import argparse  # Читает параметры командной строки, например --port 8765.
import asyncio  # Позволяет серверу обслуживать несколько подключений одновременно.
import json  # Превращает словари Python в строки JSON и обратно.
import secrets  # Генерирует случайные коды комнат и ключи игроков.
from dataclasses import dataclass, field  # Создаёт классы для хранения данных с готовым конструктором.
from time import monotonic  # Измеряет интервалы независимо от перевода часов на компьютере.

import chess  # Библиотека python-chess хранит позицию и применяет правила шахмат.
from websockets.asyncio.server import ServerConnection, broadcast, serve  # Открывает сокеты и рассылает сообщения.
from websockets.exceptions import ConnectionClosed  # Сообщает, что соединение уже закрылось.

EMPTY_ROOM_SECONDS = 10 * 60  # Пустую комнату можно восстановить в течение десяти минут.
MAX_ROOMS = 200  # Ограничиваем число партий, которые один процесс держит в памяти.


@dataclass  # Python сам создаст конструктор, который заполняет поля ниже.
class Player:  # Одно место за шахматной доской.
    token: str  # Личный ключ возвращает игроку его цвет после обрыва связи.
    socket: ServerConnection | None  # None означает, что игрок сейчас отключён.


@dataclass  # У каждой комнаты свои данные партии.
class Room:  # Партия и два места для игроков.
    code: str  # Код из ссылки-приглашения.
    board: chess.Board = field(default_factory=chess.Board)  # Новая позиция для каждой комнаты.
    moves: list[str] = field(default_factory=list)  # Отдельный список ходов в нотации SAN.
    players: dict[str, Player] = field(default_factory=dict)  # Словарь, где ключом служит цвет игрока.
    empty_since: float | None = None  # Время отключения последнего игрока, если комната пуста.


rooms: dict[str, Room] = {}  # Все комнаты этого процесса, доступные по их коду.


def encode(message):  # Готовит одно текстовое WebSocket-сообщение из словаря.
    return json.dumps(message, ensure_ascii=False)  # Оставляем русский текст читаемым в JSON.


def publish_state(room):  # Отправляет обоим игрокам одинаковое состояние партии.
    sockets = [player.socket for player in room.players.values() if player.socket is not None]  # Собираем активные соединения.
    outcome = room.board.outcome()  # Получаем итог партии, если она уже завершена по правилам.
    state = {  # Вслепую достаточно истории ходов и статуса, поэтому позицию фигур не отправляем.
        "type": "state",  # По этому полю браузер распознаёт обновление партии.
        "online": len(sockets),  # Сколько игроков сейчас подключено.
        "turn": "white" if room.board.turn == chess.WHITE else "black",  # Чей сейчас ход.
        "moves": room.moves,  # Все принятые ходы по порядку.
        "check": room.board.is_check(),  # Находится ли король стороны, которая ходит, под шахом.
        "result": outcome.result() if outcome else None,  # Итог в виде 1-0, 0-1 или 1/2-1/2.
        "reason": outcome.termination.name.lower() if outcome else None,  # Причина завершения, например checkmate.
    }  # Закрываем словарь общего состояния.
    broadcast(sockets, encode(state))  # Ставим сообщение на отправку всем сейчас, без паузы между ходами.


def find_seat(message, socket):  # Создаёт партию или находит место при входе.
    now = monotonic()  # Запоминаем текущее время для очистки пустых комнат.
    for code, room in list(rooms.items()):  # Идём по копии списка, чтобы можно было удалять комнаты.
        if room.empty_since is not None and now - room.empty_since >= EMPTY_ROOM_SECONDS:  # Проверяем срок.
            del rooms[code]  # Освобождаем память старой комнаты.

    if message["type"] == "create":  # Первый игрок просит создать новую партию.
        if len(rooms) >= MAX_ROOMS:  # Проверяем, есть ли место для ещё одной комнаты.
            raise ValueError("На сервере слишком много комнат. Попробуйте позже.")  # Текст увидит игрок.
        code = secrets.token_urlsafe(9)  # Получаем короткий код, удобный для ссылки.
        while code in rooms:  # При редком совпадении выбираем другой код.
            code = secrets.token_urlsafe(9)  # Генерируем новую случайную строку.
        room = Room(code)  # Создаём комнату с начальной расстановкой.
        rooms[code] = room  # Сохраняем комнату, чтобы соперник нашёл её по коду.
        color = "white"  # Белые ходят первыми.
    else:  # Второй игрок входит по коду, либо прежний игрок возвращается.
        code = message.get("room")  # Получаем код из JSON, если браузер его передал.
        room = rooms.get(code) if isinstance(code, str) else None  # Ищем комнату по строковому коду.
        if room is None:  # Такая ссылка ещё не создана или уже истекла.
            raise ValueError("Комната не найдена. Проверьте код или создайте новую.")  # Сообщаем, что делать.
        token = message.get("token")  # У нового гостя ключа пока нет.
        for color, player in room.players.items():  # Проверяем, возвращается ли один из игроков.
            if player.token == token:  # Совпадение ключа даёт право снова занять свой цвет.
                previous = player.socket  # Запоминаем старое соединение на случай, если оно ещё открыто.
                player.socket = socket  # Теперь приём ходов разрешён только с нового соединения.
                room.empty_since = None  # Комната снова занята.
                return room, color, previous  # Возвращаем восстановленное место.
        if "black" in room.players:  # За обеими сторонами уже закреплены игроки.
            raise ValueError("Оба места в комнате уже заняты.")  # Третий игрок не получает доступ к партии.
        color = "black"  # Первому гостю выдаём свободное место за чёрных.

    room.players[color] = Player(secrets.token_urlsafe(24), socket)  # Создаём личный ключ игрока.
    room.empty_since = None  # С этого момента хотя бы один игрок подключён.
    return room, color, None  # На новом месте нет предыдущего соединения.


def make_move(room, color, notation):  # Проверяет текст хода и обновляет общую позицию.
    if len(room.players) < 2 or any(player.socket is None for player in room.players.values()):  # Нужны оба игрока.
        raise ValueError("Дождитесь подключения соперника.")  # Ставим партию на паузу при обрыве связи.
    if room.board.is_game_over():  # Библиотека уже определила итог партии.
        raise ValueError("Партия уже завершилась.")  # После итога позиция больше не меняется.
    turn = "white" if room.board.turn == chess.WHITE else "black"  # Определяем, чья очередь.
    if color != turn:  # Проверяем цвет отправителя хода.
        raise ValueError("Сейчас ход соперника.")  # Запрос вне очереди не меняет позицию.
    if not isinstance(notation, str) or not 1 <= len(notation.strip()) <= 16:  # Отбрасываем пустой или слишком длинный ввод.
        raise ValueError("Введите ход, например e2e4 или Nf3.")  # Подсказываем, какой текст ждём.
    notation = notation.strip()  # Убираем пробелы по краям ввода.
    try:  # Сначала пробуем координатный формат UCI.
        move = room.board.parse_uci(notation)  # Пример e2e4 означает ход с e2 на e4.
    except ValueError:  # Введено что-то другое либо такой ход невозможен.
        try:  # Пробуем стандартную алгебраическую нотацию SAN.
            move = room.board.parse_san(notation)  # Например, Nf3 означает ход конём на f3.
        except ValueError as error:  # Библиотека сообщила о неверном, невозможном или неоднозначном ходе.
            raise ValueError("Недопустимый ход. Проверьте запись и позицию.") from error  # Отвечаем понятным текстом.
    if move not in room.board.legal_moves:  # Отдельно исключаем технический нулевой ход, который парсеры понимают.
        raise ValueError("Недопустимый ход.")  # Шахматист не может пропустить свой ход.
    san = room.board.san(move)  # Получаем единообразную запись из позиции до хода.
    room.board.push(move)  # Применяем проверенный ход к доске и передаём очередь сопернику.
    room.moves.append(san)  # Записываем ход в историю для обоих игроков.


async def handle(socket):  # Для каждого браузера библиотека запускает отдельный обработчик.
    room = None  # Перед первым сообщением браузер ещё не вошёл в комнату.
    color = None  # Пока у браузера нет цвета.
    try:  # Обрабатываем сообщения до закрытия сокета.
        async for raw in socket:  # Ждём следующее сообщение, пока другие подключения продолжают работать.
            try:  # Ошибку отдельной команды можно вернуть без разрыва соединения.
                if not isinstance(raw, str):  # Протокол игры принимает текстовые сообщения.
                    raise ValueError("Ожидается текстовое сообщение JSON.")  # Бинарное сообщение не обрабатываем.
                try:  # Проверяем синтаксис JSON отдельно от команды.
                    message = json.loads(raw)  # Получаем словарь Python из строки браузера.
                except (ValueError, RecursionError) as error:  # Неверный или слишком глубоко вложенный JSON.
                    raise ValueError("Не удалось прочитать JSON.") from error  # Возвращаем короткое описание.
                if not isinstance(message, dict):  # Вместо объекта могли передать список, число или строку.
                    raise ValueError("Ожидается объект JSON.")  # У команды должны быть именованные поля.
                action = message.get("type")  # Поле type говорит серверу, что делать.
                if action in ("create", "join") and room is None:  # Выбираем место только один раз на соединение.
                    room, color, previous = find_seat(message, socket)  # Закрепляем за сокетом комнату и цвет.
                    joined = {"type": "joined", "room": room.code, "color": color, "token": room.players[color].token}  # Личный ответ.
                    broadcast([socket], encode(joined))  # Ключ получает только владелец этого места.
                    publish_state(room)  # Оба игрока получают обновлённый статус и историю.
                    if previous is not None:  # При переподключении старый сокет мог остаться открытым.
                        await previous.close(code=4000, reason="Reconnected")  # Закрываем заменённое соединение.
                elif action == "move" and room is not None and room.players[color].socket is socket:  # Ходит текущий владелец места.
                    make_move(room, color, message.get("move"))  # Меняем позицию только после проверки.
                    publish_state(room)  # Сразу рассылаем принятый ход обоим игрокам.
                else:  # Неизвестная команда, повторный вход или ход до входа.
                    raise ValueError("Сначала войдите в комнату и отправьте ход.")  # Объясняем ожидаемый порядок.
            except ValueError as error:  # Сюда попадают ошибки формата и правил партии.
                await socket.send(encode({"type": "error", "message": str(error)}))  # Ошибку получает только отправитель.
    except ConnectionClosed:  # Связь может пропасть во время ожидания или отправки сообщения.
        pass  # Ниже освобождаем соединение так же, как при обычном выходе.
    finally:  # Этот блок выполняется и при нормальном выходе, и при обрыве.
        if room is not None and room.players[color].socket is socket:  # Старый сокет не может отключить уже вернувшегося игрока.
            room.players[color].socket = None  # Сохраняем цвет и ключ, чтобы игрок мог вернуться.
            if all(player.socket is None for player in room.players.values()):  # Если оба ушли, запускаем отсчёт.
                room.empty_since = monotonic()  # Запоминаем момент, после которого комната может истечь.
            publish_state(room)  # Соперник увидит паузу, если он ещё подключён.


async def main(host, port):  # Запускает сервер и держит его открытым.
    async with serve(handle, host, port, max_size=2048, close_timeout=2):  # Библиотека принимает подключения и небольшие команды.
        print(f"WebSocket-сервер запущен. Адрес: {host}, порт: {port}. Остановка через Ctrl+C.", flush=True)  # Пишем в терминал.
        await asyncio.Future()  # Ожидаем без тайм-аута, пока пользователь не остановит программу.


if __name__ == "__main__":  # Этот блок нужен при запуске python server/server.py.
    parser = argparse.ArgumentParser(description="Сервер для сетевой партии Blind Chess")  # Создаём справку запуска.
    parser.add_argument("--host", default="127.0.0.1", help="Адрес для прослушивания")  # По умолчанию доступен лишь этот компьютер.
    parser.add_argument("--port", type=int, default=8765, help="Порт сервера")  # Браузер по умолчанию использует этот порт.
    args = parser.parse_args()  # Читаем параметры из команды запуска.
    try:  # Запускаем цикл asyncio до обычной остановки с клавиатуры.
        asyncio.run(main(args.host, args.port))  # Создаём цикл и передаём управление функции main.
    except KeyboardInterrupt:  # Ctrl+C останавливает цикл и закрывает WebSocket-сервер.
        print("\nСервер остановлен.")  # Показываем короткое сообщение об остановке.
