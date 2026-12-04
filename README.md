# 🐳 Oracle + Node.js + Docker + CI/CD

Учебный fullstack-проект, демонстрирующий современный подход к разработке:

- **Oracle Database** в Docker-контейнере с автоматической инициализацией
- **Node.js + Express** бэкенд с REST API
- **Jest** тесты с интеграцией с реальной БД
- **GitHub Actions** CI/CD пайплайн, который автоматически поднимает БД и прогоняет тесты

## 🎯 Возможности

- ✅ Поднятие всего стека одной командой `docker compose up`
- ✅ Автоматическая инициализация БД из SQL-скриптов при первом старте
- ✅ Реляционная БД с внешними ключами (Foreign Keys)
- ✅ Автоматические тесты на Jest + Supertest
- ✅ CI/CD пайплайн в GitHub Actions

## 🛠️ Стек технологий

| Технология              | Назначение                     |
| ----------------------- | ------------------------------ |
| Oracle XE 21c           | Реляционная база данных        |
| Docker + Docker Compose | Контейнеризация                |
| Node.js 22 + Express    | REST API                       |
| oracledb (Thin mode)    | Драйвер БД (без Oracle Client) |
| Jest + Supertest        | Тестирование                   |
| GitHub Actions          | CI/CD                          |
| DBeaver                 | Визуальный клиент БД           |

## 📁 Структура проекта

```
oracle-nodejs-test/
├── .github/
│   └── workflows/
│       └── ci.yml              # GitHub Actions пайплайн
├── backend/
│   ├── test/
│   │   └── api.test.js         # Интеграционные тесты
│   ├── server.js               # Express-приложение
│   ├── Dockerfile              # Образ для Node.js
│   └── package.json
├── db-scripts/
│   └── 01-init.sql             # SQL-скрипт инициализации БД
├── docker-compose.yml          # Оркестрация контейнеров
└── README.md
```

## 🚀 Быстрый старт

### 1. Клонировать репозиторий

```bash
git clone https://github.com/rmakarov/oracle-nodejs-test.git
cd oracle-nodejs-test
```

### 2. Запустить весь стек (БД + Backend)

```bash
docker compose up -d --build
```

### 3. Проверить работу API

Открой в браузере: http://localhost:3000/employees

Ожидаемый ответ:

```json
[
  {
    "ID": 1,
    "NAME": "Иван",
    "ROLE": "Backend Developer",
    "DEPARTMENT_NAME": "Backend Development",
    "DEPARTMENT_LOCATION": "Москва"
  },
  ...
]
```

### 4. Посмотреть логи

```bash
docker compose logs -f
```

### 5. Остановить проект

```bash
docker compose down
```

### 6. Остановить и удалить все данные (чистый лист)

```bash
docker compose down -v
```

## 🗄️ Архитектура базы данных

### ER-диаграмма

```
┌─────────────────┐       ┌──────────────────────────┐
│  DEPARTMENTS    │       │       EMPLOYEES          │
├─────────────────┤       ├──────────────────────────┤
│ id (PK)         │◄──────┤ department_id (FK)       │
│ name            │       │ id (PK)                  │
│ location        │       │ name                     │
└─────────────────┘       │ role                     │
                          └──────────────────────────┘
```

Связь: **один-ко-многим** (One-to-Many)

- Один отдел может иметь много сотрудников
- Каждый сотрудник работает ровно в одном отделе

### Подключение через DBeaver

| Параметр    | Значение    |
| ----------- | ----------- |
| Тип БД      | Oracle      |
| Host        | `localhost` |
| Port        | `1521`      |
| Service/SID | `XEPDB1`    |
| Username    | `testuser`  |
| Password    | `testpass`  |

## 💻 Локальная разработка (без Docker)

Если хочешь запускать Node.js напрямую (для отладки):

```bash
# 1. Запусти только БД
docker compose up -d oracle-db

# 2. Дождись строки "DATABASE IS READY TO USE!" в логах
docker compose logs -f oracle-db

# 3. Установи зависимости Node.js
cd backend
npm install

# 4. Запусти сервер
npm start

# 5. В другом терминале запусти тесты
npm test
```

## 🧪 Тестирование

### Локально

```bash
cd backend
npm test
```

### В CI/CD

Тесты автоматически запускаются при каждом `push` в ветки `main` или `master`.
Смотри вкладку **Actions** в GitHub-репозитории.

## 🔧 Полезные команды Docker

```bash
# Посмотреть список запущенных контейнеров
docker compose ps

# Перезапустить только backend
docker compose restart backend

# Перезапустить только БД
docker compose restart oracle-db

# Зайти внутрь контейнера с БД (sqlplus)
docker exec -it oracle-node-test-db sqlplus testuser/testpass@XEPDB1

# Посмотреть размер образов
docker images

# Удалить все неиспользуемые образы (осторожно!)
docker system prune -a
```

## 🔄 CI/CD Pipeline (GitHub Actions)

Пайплайн `.github/workflows/ci.yml` выполняет следующие шаги:

1. Скачивает код репозитория
2. Устанавливает Node.js 22
3. Устанавливает зависимости (`npm ci`)
4. Поднимает Oracle в Docker через `docker compose`
5. Ждёт готовности БД (проверка порта 1521)
6. Запускает тесты Jest
7. Очищает ресурсы после завершения

## ⚠️ Решение частых проблем

### ORA-00942: table or view does not exist

**Причина:** Таблица создана не в той схеме.
**Решение:** Пересоздай контейнер с чистыми данными:

```bash
docker compose down -v
docker compose up -d --build
```

### ECONNREFUSED при подключении Node.js к БД

**Причина:** БД ещё не готова принимать соединения.
**Решение:** Подожди 30-60 секунд после `docker compose up`. Oracle — тяжёлая система.

### Порт 1521 уже занят

**Причина:** На компьютере уже запущена Oracle или другой сервис.
**Решение:** В `docker-compose.yml` поменяй проброс порта:

```yaml
ports:
  - "1522:1521" # Теперь на хосте будет 1522
```

## 📚 Что дальше?

Возможные улучшения проекта:

- [ ] Добавить миграции БД (например, через `node-oracledb` миграции)
- [ ] Добавить эндпоинты CRUD для управления отделами и сотрудниками
- [ ] Подключить Vue.js фронтенд
- [ ] Добавить линтеры (ESLint, Prettier)
- [ ] Настроить multi-stage сборку Docker для уменьшения размера образа

## 📄 Лицензия

MIT
