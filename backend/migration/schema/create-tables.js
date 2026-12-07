const mysql = require("mysql2/promise");
const logger = require("../utils/logger");

// Подключение БЕЗ указания database (чтобы создать её)
const mysqlConfigWithoutDb = {
	host: "localhost",
	user: "root", // Используем root для создания базы
	password: "rootpass",
	allowPublicKeyRetrieval: true,
	ssl: false,
};

// Подключение С указанием database (для создания таблиц)
const mysqlConfig = {
	host: "localhost",
	user: "testuser",
	password: "testpass",
	database: "target_db",
	charset: "utf8mb4",
	allowPublicKeyRetrieval: true,
	ssl: false,
};

async function createTables() {
	let connection;

	try {
		// 1. Создаем базу, если её нет
		logger.info("📦 Проверка существования базы target_db...");
		connection = await mysql.createConnection(mysqlConfigWithoutDb);

		await connection.query(`
            CREATE DATABASE IF NOT EXISTS target_db
            CHARACTER SET utf8mb4
            COLLATE utf8mb4_unicode_ci
        `);

		// 2. Выдаем права пользователю
		await connection.query(`
            GRANT ALL PRIVILEGES ON target_db.* TO 'testuser'@'%'
        `);
		await connection.query("FLUSH PRIVILEGES");

		await connection.end();
		logger.success("✅ База target_db готова");

		// 3. Подключаемся к базе и создаем таблицы
		connection = await mysql.createConnection(mysqlConfig);

		logger.info("📋 Создание таблицы departments...");
		await connection.query(`
            CREATE TABLE IF NOT EXISTS departments (
                id INT PRIMARY KEY,
                name VARCHAR(255),
                location VARCHAR(255)
            )
        `);

		logger.info("📋 Создание таблицы employees...");
		await connection.query(`
            CREATE TABLE IF NOT EXISTS employees (
                id INT PRIMARY KEY,
                name VARCHAR(255),
                role VARCHAR(255),
                department_id INT,
                FOREIGN KEY (department_id) REFERENCES departments(id)
            )
        `);

		logger.success("✅ Схема создана успешно");
	} catch (error) {
		logger.error("Ошибка создания схемы:", error);
		throw error;
	} finally {
		if (connection) await connection.end();
	}
}

module.exports = { createTables };
