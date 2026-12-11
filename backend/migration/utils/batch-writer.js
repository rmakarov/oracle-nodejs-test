const mysql = require("mysql2/promise");
const logger = require("./logger");

// Конфигурация MySQL (можно вынести в .env)
const mysqlConfig = {
	host: "localhost",
	user: "testuser",
	password: "testpass",
	database: "target_db",
	allowPublicKeyRetrieval: true,
	ssl: false,
};

/**
 * Пакетная вставка данных в MySQL
 * @param {string} tableName - имя таблицы
 * @param {Array<string>} columns - массив имен колонок
 * @param {Array<Object>} rows - массив объектов с данными
 */
async function batchInsert(tableName, columns, rows) {
	if (!rows || rows.length === 0) {
		logger.info(`⚠️  Нет данных для вставки в ${tableName}`);
		return;
	}

	let connection;

	try {
		connection = await mysql.createConnection(mysqlConfig);

		// 🔍 ОТЛАДОЧНЫЙ ЛОГ: смотрим, что именно пришло из Oracle
		if (rows.length > 0) {
			const sampleRow = rows[0];
			logger.info(`🔍 ОТЛАДКА ${tableName}:`);
			logger.info(`   Ключи в объекте из Oracle: [${Object.keys(sampleRow).join(", ")}]`);
			logger.info(`   Ожидаемые колонки: [${columns.join(", ")}]`);

			const mappedFirstRow = columns.map((col) => {
				const val = sampleRow[col.toUpperCase()] ?? sampleRow[col];
				return val === undefined ? "UNDEFINED!" : val;
			});
			logger.info(`   Результат маппинга для 1-й строки (порядок важен!): [${mappedFirstRow.join(", ")}]`);

			if (mappedFirstRow[0] === "UNDEFINED!") {
				logger.error("❌ КРИТИЧЕСКАЯ ОШИБКА: ID не найден в данных из Oracle! Проверьте регистр ключей.");
			}
		}

		// Создаем плейсхолдеры для VALUES (?, ?, ?), (?, ?, ?), ...
		const placeholders = rows.map(() => `(${columns.map(() => "?").join(", ")})`).join(", ");

		const sql = `INSERT INTO ${tableName} (${columns.join(", ")}) VALUES ${placeholders}`;

		// Преобразуем массив объектов в плоский массив значений
		// Поддерживаем как объекты {ID: 1, NAME: 'Test'}, так и массивы [1, 'Test']
		const values = rows.flatMap((row) => {
			if (Array.isArray(row)) {
				return row;
			}
			// Для объектов из Oracle (OUT_FORMAT_OBJECT)
			return columns.map((col) => {
				const value = row[col.toUpperCase()] ?? row[col];
				// Обработка Date объектов
				if (value instanceof Date) {
					return value.toISOString().slice(0, 19).replace("T", " ");
				}
				return value;
			});
		});

		await connection.execute(sql, values);
		logger.info(`✅ Вставлено ${rows.length} записей в ${tableName}`);
	} catch (error) {
		logger.error(`Ошибка вставки в ${tableName}:`, error);
		throw error;
	} finally {
		if (connection) {
			await connection.end();
		}
	}
}

/**
 * Пакетное обновление (upsert) — вставка или обновление при конфликте
 */
async function batchUpsert(tableName, columns, rows, conflictColumns = ["id"]) {
	if (!rows || rows.length === 0) return;

	let connection;

	try {
		connection = await mysql.createConnection(mysqlConfig);

		const placeholders = rows.map(() => `(${columns.map(() => "?").join(", ")})`).join(", ");

		// ON DUPLICATE KEY UPDATE для обновления при конфликте
		const updateClause = columns
			.filter((col) => !conflictColumns.includes(col))
			.map((col) => `${col} = VALUES(${col})`)
			.join(", ");

		const sql = `
            INSERT INTO ${tableName} (${columns.join(", ")}) 
            VALUES ${placeholders}
            ON DUPLICATE KEY UPDATE ${updateClause}
        `;

		const values = rows.flatMap((row) => {
			if (Array.isArray(row)) return row;
			return columns.map((col) => {
				const value = row[col.toUpperCase()] ?? row[col];
				if (value instanceof Date) {
					return value.toISOString().slice(0, 19).replace("T", " ");
				}
				return value;
			});
		});

		await connection.execute(sql, values);
		logger.info(`✅ Upsert ${rows.length} записей в ${tableName}`);
	} catch (error) {
		logger.error(`Ошибка upsert в ${tableName}:`, error);
		throw error;
	} finally {
		if (connection) await connection.end();
	}
}

module.exports = { batchInsert, batchUpsert };
