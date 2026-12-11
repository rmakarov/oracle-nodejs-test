const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const logger = require("../utils/logger");

// Подключение БЕЗ database (для создания базы и выдачи прав)
const mysqlConfigWithoutDb = {
	host: "localhost",
	user: "root",
	password: "rootpass",
	allowPublicKeyRetrieval: true,
	ssl: false,
};

// Подключение С database + multipleStatements (для выполнения DDL из файлов)
const mysqlConfig = {
	host: "localhost",
	user: "testuser",
	password: "testpass",
	database: "target_db",
	charset: "utf8mb4",
	allowPublicKeyRetrieval: true,
	ssl: false,
	multipleStatements: true, // ← ключевой флаг: позволяет выполнить весь .sql файл одним запросом
};

// Папка со сконвертированными MySQL DDL
const SCHEMA_DIR = path.join(__dirname, "mysql");

// Явный порядок файлов! Важно из-за Foreign Keys:
// сначала родительские таблицы, потом дочерние.
const TABLE_ORDER = [
	"departments.sql", // без FK
	"employees.sql", // FK → departments
	"salaries.sql", // FK → employees
	"payouts.sql", // FK → employees
	"04_drop_procedure.sql", //хранимая  процедура -удаление
	"05_create_procedure.sql", //хранимая  процедура (для примера)
];

// Порядок удаления — ОБРАТНЫЙ FK (сначала дочерние, потом родительские)
const DROP_ORDER = ["payouts", "salaries", "employees", "departments"];

/**
 * Читает SQL-файл и вырезает комментарии (-- ...), чтобы mysql2 не спотыкался
 */
function readSqlFile(fileName) {
	const filePath = path.join(SCHEMA_DIR, fileName);
	if (!fs.existsSync(filePath)) {
		throw new Error(`Файл схемы не найден: ${filePath}`);
	}
	const raw = fs.readFileSync(filePath, "utf8");

	// Убираем однострочные комментарии (-- ...), но не трогаем строки внутри кавычек
	const cleaned = raw
		.split("\n")
		.filter((line) => !line.trim().startsWith("--"))
		.join("\n")
		.trim();

	return cleaned;
}

async function createTables() {
	let connection;

	try {
		// ==================== 1. База данных и права ====================
		logger.info("📦 Проверка существования базы target_db...");
		connection = await mysql.createConnection(mysqlConfigWithoutDb);

		await connection.query(`
			CREATE DATABASE IF NOT EXISTS target_db
			CHARACTER SET utf8mb4
			COLLATE utf8mb4_unicode_ci
		`);
		await connection.query(`
			GRANT ALL PRIVILEGES ON target_db.* TO 'testuser'@'%'
		`);
		await connection.query("FLUSH PRIVILEGES");

		await connection.end();
		logger.success("✅ База target_db готова");

		// ==================== 2. Подключение к базе ====================
		connection = await mysql.createConnection(mysqlConfig);

		// ==================== 3. Идемпотентность: удаляем старые таблицы ====================
		// В DDL-файлах нет IF NOT EXISTS, поэтому при повторном запуске
		// MySQL выдал бы ошибку. Дропаем в обратном порядке FK.
		logger.info("🧹 Очистка существующих таблиц (если есть)...");
		for (const table of DROP_ORDER) {
			await connection.query(`DROP TABLE IF EXISTS ${table}`);
		}

		// ==================== 4. Создание таблиц из файлов ====================
		for (const fileName of TABLE_ORDER) {
			logger.info(`📋 Создание таблицы из ${fileName}...`);

			const sql = readSqlFile(fileName);

			// ХАК ДЛЯ ХРАНИМЫХ ПРОЦЕДУР В NODE.JS:
			// Если это файл процедуры, создаем отдельное подключение БЕЗ multipleStatements.
			// Это предотвращает попытку драйвера разбить тело процедуры по внутренним точкам с запятой.
			if (fileName.toLowerCase().includes("procedure")) {
				const procConnection = await mysql.createConnection({
					...mysqlConfig,
					multipleStatements: false, // Критически важно для CREATE PROCEDURE
				});

				try {
					await procConnection.query(sql);
					logger.success(`✅ ${fileName} (процедура) выполнена`);
				} finally {
					await procConnection.end();
				}
			} else {
				// Обычные таблицы создаем как раньше (с multipleStatements: true, если он у вас там настроен)
				await connection.query(sql);
				logger.success(`✅ ${fileName} выполнена`);
			}
		}

		logger.success("✅ Схема создана успешно");
	} catch (error) {
		logger.error("Ошибка создания схемы:", error);
		throw error;
	} finally {
		if (connection) await connection.end();
	}
}

async function checkSchemaExists() {
	let connection;
	try {
		connection = await mysql.createConnection(mysqlConfig);
		// Проверяем наличие самой первой таблицы из вашего порядка создания
		const firstTable = TABLE_ORDER[0].replace(".sql", ""); // убираем расширение, если оно есть в имени

		const [rows] = await connection.query(
			`SELECT TABLE_NAME FROM information_schema.TABLES 
			WHERE TABLE_SCHEMA = 'target_db' AND TABLE_NAME = ?`,
			[firstTable],
		);

		return rows.length > 0;
	} catch (error) {
		// Если даже подключиться не удалось или базы нет
		return false;
	} finally {
		if (connection) await connection.end();
	}
}

module.exports = { createTables, checkSchemaExists };
