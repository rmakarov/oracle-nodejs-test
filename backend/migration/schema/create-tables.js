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
	multipleStatements: true,
};

// Папка со сконвертированными MySQL DDL
const SCHEMA_DIR = path.join(__dirname, "mysql");

// Явный порядок файлов! Важно из-за Foreign Keys:
// сначала родительские таблицы, потом дочерние.
const TABLE_ORDER = ["departments.sql", "employees.sql", "salaries.sql", "payouts.sql", "audit_log.sql", "04_drop_procedure.sql", "05_create_procedure.sql"];

// Порядок удаления — ОБРАТНЫЙ FK (сначала дочерние, потом родительские)
const DROP_ORDER = ["payouts", "salaries", "employees", "departments"];

/**
 * Читает SQL-файл и вырезает однострочные комментарии (-- ...)
 */
function readSqlFile(fileName) {
	const filePath = path.join(SCHEMA_DIR, fileName);
	if (!fs.existsSync(filePath)) {
		throw new Error(`Файл схемы не найден: ${filePath}`);
	}
	const raw = fs.readFileSync(filePath, "utf8");

	// Убираем однострочные комментарии (-- ...)
	const cleaned = raw
		.split("\n")
		.filter((line) => !line.trim().startsWith("--"))
		.join("\n")
		.trim();

	return cleaned;
}

/**
 * Очищает SQL от блочных комментариев и ENGINE/CHARSET в ALTER TABLE
 * ⚠️ НЕ схлопывает пробелы — сохраняет форматирование!
 */
function cleanSQL(sql) {
	// 1. Удаляем блочные комментарии /* ... */ (включая многострочные)
	sql = sql.replace(/\/\*[\s\S]*?\*\//g, "");

	// 2. Удаляем ENGINE/CHARSET/COLLATE из ALTER TABLE ADD CONSTRAINT
	sql = sql.replace(/(ALTER\s+TABLE\s+\w+\s+ADD\s+CONSTRAINT\s+\w+\s+FOREIGN\s+KEY\s*\(\w+\)\s*REFERENCES\s+\w+\s*\(\w+\))[\s\S]*?(ENGINE\s*=\s*InnoDB[^;]*)/gi, "$1;");

	// 3. Удаляем пустые строки (но НЕ схлопываем все пробелы!)
	sql = sql
		.split("\n")
		.filter((line) => line.trim() !== "")
		.join("\n")
		.trim();

	return sql;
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

		// ==================== 2.5. Очистка триггеров и секвенций ====================
		logger.info("🧹 Очистка существующих триггеров и секвенций...");
		try {
			const [triggers] = await connection.query(`SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = 'target_db'`);
			for (const t of triggers) {
				await connection.query(`DROP TRIGGER IF EXISTS ${t.TRIGGER_NAME}`);
			}
			await connection.query(`DROP TABLE IF EXISTS seq_state`);
			await connection.query(`DROP FUNCTION IF EXISTS nextval`);
		} catch (err) {
			logger.warn(`⚠️ Очистка триггеров/секвенций: ${err.message}`);
		}

		// ==================== 3. Идемпотентность: удаляем старые таблицы ====================
		logger.info("🧹 Очистка существующих таблиц (если есть)...");
		for (const table of DROP_ORDER) {
			await connection.query(`DROP TABLE IF EXISTS ${table}`);
		}

		// ==================== 4. Создание таблиц из файлов ====================
		for (const fileName of TABLE_ORDER) {
			logger.info(`📋 Создание таблицы из ${fileName}...`);

			const rawSql = readSqlFile(fileName);
			const sql = cleanSQL(rawSql);

			// 🔧 Проверка: если SQL пустой — пропускаем файл с предупреждением
			if (!sql || sql.trim() === "") {
				logger.warn(`⚠️  ${fileName} пустой после очистки — пропущен`);
				continue;
			}

			// ХАК ДЛЯ ХРАНИМЫХ ПРОЦЕДУР
			if (fileName.toLowerCase().includes("procedure")) {
				const procConnection = await mysql.createConnection({
					...mysqlConfig,
					multipleStatements: false,
				});

				try {
					await procConnection.query(sql);
					logger.success(`✅ ${fileName} (процедура) выполнена`);
				} finally {
					await procConnection.end();
				}
			} else {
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
		const firstTable = TABLE_ORDER[0].replace(".sql", "");

		const [rows] = await connection.query(
			`SELECT TABLE_NAME FROM information_schema.TABLES 
			WHERE TABLE_SCHEMA = 'target_db' AND TABLE_NAME = ?`,
			[firstTable],
		);

		return rows.length > 0;
	} catch (error) {
		return false;
	} finally {
		if (connection) await connection.end();
	}
}

module.exports = { createTables, checkSchemaExists };
