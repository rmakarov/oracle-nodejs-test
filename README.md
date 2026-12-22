# 🐳 Oracle ➔ MySQL Migration + Node.js + Docker + CI/CD

Учебный fullstack-проект, демонстрирующий современный подход к разработке и **безопасной миграции баз данных** большого объема.

- **Oracle Database** (источник) в Docker-контейнере с автоматической инициализацией
- **MySQL 8.0** (приемник) для демонстрации гетерогенной миграции
- **Node.js + Express** бэкенд с REST API
- **Production-ready миграционный движок**: потоковое чтение (Streaming), пакетная запись (Batch Upsert), разделение на схему и данные
  sequence-converter
- **Jest** тесты с интеграцией с реальной БД
- **GitHub Actions** CI/CD пайплайн

## 🎯 Возможности

- ✅ Поднятие всего стека (Oracle + MySQL + Backend) одной командой `docker compose up`
- ✅ Автоматическая инициализация Oracle из SQL-скриптов при первом старте
- ✅ **Миграция данных без переполнения памяти**: чтение из Oracle курсорами (ResultSet), запись в MySQL батчами (ON DUPLICATE KEY UPDATE)
- ✅ **Автоматический перенос VIEW, PROCEDURE, TRIGGER и SEQUENCE** из метаданных Oracle (USER_VIEWS / USER_SOURCE / USER_TRIGGERS / USER_SEQUENCES) с best-effort конвертацией и явными предупреждениями для ручной проверки
- ✅ Гибкий запуск миграции: полная (`full`), только схема (`schema`), только данные (`data`)
- ✅ Автоматические тесты на Jest + Supertest
- ✅ CI/CD пайплайн в GitHub Actions

## 🛠️ Стек технологий

| Технология              | Назначение                                 |
| ----------------------- | ------------------------------------------ |
| Oracle XE 21c           | Исходная реляционная база данных           |
| MySQL 8.0               | Целевая реляционная база данных            |
| Docker + Docker Compose | Контейнеризация и оркестрация              |
| Node.js 22 + Express    | REST API и скрипты миграции                |
| `oracledb` (Thin mode)  | Драйвер БД Oracle (без Oracle Client)      |
| `mysql2`                | Драйвер БД MySQL с поддержкой Promise      |
| Jest + Supertest        | Интеграционное тестирование                |
| GitHub Actions          | CI/CD                                      |
| DBeaver                 | Визуальный клиент для управления обеими БД |

## 📁 Структура проекта

```text
oracle-nodejs-test/
├── .github/
│   └── workflows/
│       └── ci.yml                      # GitHub Actions пайплайн
├── backend/
│   ├── migration/                      # 🚀 Движок миграции БД
│   │   ├── schema/                     # Скрипты создания структуры (DDL)
│   │   │   ├── create-tables.js        # Создание таблиц в MySQL
│   │   │   ├── create-sequences.js     # Эмуляция SEQUENCE
│   │   │   ├── create-triggers.js      # Перенос триггеров
│   │   │   └── create-views.js         # Перенос представлений (VIEW)
│   │   ├── data/                       # Скрипты переноса данных по таблицам
│   │   │   ├── migrate-departments.js
│   │   │   ├── migrate-employees.js
│   │   │   ├── migrate-salaries.js
│   │   │   └── migrate-payouts.js
│   │   ├── tools/                      # 🛠️ Конвертеры Oracle → MySQL
│   │   │   ├── converters/             # Модульные конвертеры
│   │   │   │   ├── oracle-functions.js # NVL, SYSDATE, TO_CHAR, DECODE...
│   │   │   │   ├── trigger-converter.js# Триггеры
│   │   │   │   ├── view-converter.js   # Представления (VIEW)
│   │   │   │   ├── sequence-converter.js
│   │   │   │   └── ... (string/numeric/datetime/binary/special/partition-types.js)
│   │   │   ├── oracle-to-mysql-converter.js # CLI-конвертер DDL-файлов
│   │   │   ├── convert-all.ps1         # PowerShell-скрипт массовой конвертации
│   │   │   └── test-metadata.js        # Проверка USER_VIEWS / USER_TABLES
│   │   ├── utils/                      # Утилиты миграции
│   │   │   ├── oracle-metadata.js      # Извлечение метаданных Oracle (TABLES/VIEWS/SEQUENCES/TRIGGERS)
│   │   │   ├── regex-helpers.js        # Regex-утилиты для DDL (|| → CONCAT, очистка схемы)
│   │   │   ├── stream-reader.js        # Потоковое чтение из Oracle (ResultSet)
│   │   │   ├── batch-writer.js         # Пакетная запись в MySQL (ON DUPLICATE KEY)
│   │   │   ├── reset-auto-increment.js
│   │   │   └── logger.js               # Логирование
│   │   └── migrate.js                  # Главный оркестратор (режимы: full / schema / data)
│   ├── test/
│   │   ├── unit/                       # Unit-тесты конвертеров (БЕЗ БД)
│   │   │   ├── view-converter.test.js
│   │   │   ├── trigger-converter.test.js
│   │   │   ├── oracle-functions.test.js
│   │   │   └── ... (string/numeric/datetime/binary/special/partition-types.test.js)
│   │   ├── api.test.js                 # Интеграционные REST-тесты
│   │   ├── migration-employees.test.js
│   │   ├── migration-salaries.test.js
│   │   ├── db-config.js                # Конфигурация подключения для тестов
│   │   └── global-setup.js             # Глобальная настройка Jest
│   ├── server.js                       # Express-приложение (работает с Oracle)
│   ├── jest.config.js                  # Конфигурация Jest (проекты unit + integration)
│   ├── Dockerfile                      # Образ для Node.js
│   └── package.json
├── db-scripts/
│   └── 01-init.sql                     # SQL-скрипт инициализации Oracle
│                                         (TABLES + SEQUENCES + TRIGGERS + VIEW v_emp_summary)
├── docker-compose.yml                  # Оркестрация контейнеров (Oracle + MySQL)
└── README.md
```

## 🚀 Быстрый старт

1. Клонировать репозиторий
   git clone https://github.com/rmakarov/oracle-nodejs-test.git
   cd oracle-nodejs-test

2. Запустить весь стек (Oracle + MySQL + Backend)
   docker compose up -d --build

(Ожидание: Oracle может загружаться 30-60 секунд. Дождитесь статуса healthy в выводе docker compose ps) 3. Проверить работу API
Откройте в браузере: http://localhost:3000/employees

### 4. 🔄 Запуск миграции данных (Oracle ➔ MySQL)

Перейдите в папку backend, установите зависимости и запустите оркестратор миграции:

```bash
cd backend
npm install

# Полная миграция: создание схемы + перенос данных
node migration/migrate.js full

# Или только создание схемы (идемпотентно, создаст БД, если её нет)
node migration/migrate.js schema

# Или только перенос данных (для инкрементального обновления)
node migration/migrate.js data
```

### Конвертация из схемы DDL:

node backend\migration\tools\oracle-to-mysql-converter.js backend\migration\schema\oracle\employees.sql backend\migration\schema\mysql\employees.sql

### Сгенерировать сразу все:

cd backend\migration\tools
.\convert-all.ps1

### 5. Остановить и удалить все данные (чистый лист)

docker compose down -v

### Подключение через DBeaver

| Параметр     | Oracle (Источник) | MySQL (Приемник) |
| :----------- | :---------------- | :--------------- |
| **Host**     | `localhost`       | `localhost`      |
| **Port**     | `1521`            | `3306`           |
| **DB/SID**   | `XEPDB1`          | `target_db`      |
| **Username** | `testuser`        | `testuser`       |
| **Password** | `testpass`        | `testpass`       |

💡 Для MySQL в настройках драйвера DBeaver может потребоваться включить allowPublicKeyRetrieval=true в Advanced settings, если возникнет ошибка аутентификации caching_sha2_password.

💻 Локальная разработка (без Docker для Node.js)
Если хотите запускать Node.js напрямую на хосте (для отладки):

#### 1. Запустите только базы данных

docker compose up -d oracle-db mysql-db

#### 2. Дождитесь готовности БД

docker compose logs -f oracle-db # Ищите строку "DATABASE IS READY TO USE!"

#### 3. Установите зависимости и запустите сервер

cd backend
npm install
npm start

#### 4. В другом терминале запустите тесты или миграцию

npm test

#### или

node migration/migrate.js full

### 🔧 Полезные команды Docker

#### Посмотреть статус контейнеров (должны быть healthy)

docker compose ps

#### Зайти внутрь Oracle (sqlplus)

docker exec -it oracle-node-test-db sqlplus testuser/testpass@XEPDB1

#### Зайти внутрь MySQL (mysql cli)

docker exec -it mysql-test-db mysql -utestuser -ptestpass target_db

#### Очистить систему от неиспользуемых образов (освобождает место)

docker system prune -a

### ⚠️ Решение частых проблем

ORA-00942: table or view does not exist (Oracle)
Причина: Таблица создана не в той схеме или контейнер не успел выполнить init-скрипты.
Решение: docker compose down -v и docker compose up -d --build
ECONNREFUSED при подключении Node.js к БД
Причина: БД ещё не готова принимать соединения.
Решение: Подождите 30-60 секунд. В docker-compose.yml настроен healthcheck, но при первом запуске Oracle инициализируется долго.
PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED (MySQL)
Причина: MySQL 8 использует caching_sha2_password по умолчанию.
Решение: В коде миграции (mysqlConfig) уже добавлен параметр allowPublicKeyRetrieval: true. Если подключаетесь из DBeaver, добавьте этот параметр в Advanced settings драйвера.

### 📚 Что дальше? (План развития)

Добавить инкрементальную синхронизацию (CDC) по полю updated_at с сохранением состояния в таблицу sync_log
Интегрировать шаг node migration/migrate.js schema в GitHub Actions для автоматического обновления staging-окружения
Добавить эндпоинты CRUD (POST, PUT, DELETE) для управления отделами и сотрудниками
Подключить Vue.js фронтенд для визуализации данных
Настроить multi-stage сборку Docker для уменьшения размера образа Node.js

### 📄 Лицензия

MIT
