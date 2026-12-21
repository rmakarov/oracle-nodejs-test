const mysql = require("mysql2/promise");
const { extractSequences } = require("../utils/oracle-metadata");
const logger = require("../utils/logger");

const mysqlConfig = {
	host: "localhost",
	user: "testuser",
	password: "testpass",
	database: "target_db",
	charset: "utf8mb4",
	allowPublicKeyRetrieval: true,
	ssl: false,
	multipleStatements: false,
};

async function createSequences() {
	const seqs = await extractSequences();
	if (!seqs.length) {
		logger.warn("⚠️ SEQUENCE в Oracle не найдены — этап пропущен");
		return;
	}

	const conn = await mysql.createConnection(mysqlConfig);
	try {
		// 1. Таблица-состояние (DECIMAL(38,0) для совместимости с Oracle NUMBER)
		await conn.query(`CREATE TABLE IF NOT EXISTS seq_state (
			name VARCHAR(64) PRIMARY KEY,
			next_value DECIMAL(38,0) NOT NULL,
			increment_by DECIMAL(38,0) NOT NULL,
			min_value DECIMAL(38,0) NOT NULL,
			max_value DECIMAL(38,0) NOT NULL,
			cycle_flag TINYINT NOT NULL
		) ENGINE=InnoDB`);

		// 2. Функция nextval()
		await conn.query(`DROP FUNCTION IF EXISTS nextval`);
		await conn.query(`CREATE FUNCTION nextval(sname VARCHAR(64)) RETURNS BIGINT
			DETERMINISTIC
			BEGIN
				DECLARE v DECIMAL(38,0);
				UPDATE seq_state
				SET next_value = LAST_INSERT_ID(
					CASE
						WHEN next_value + increment_by > max_value AND cycle_flag = 1 THEN min_value
						ELSE next_value + increment_by
					END
				)
				WHERE name = sname;
				SET v = LAST_INSERT_ID();
				RETURN CAST(v AS SIGNED);
			END`);

		// 3. Вставляем/обновляем секвенции
		for (const s of seqs) {
			await conn.query(
				`INSERT INTO seq_state (name, next_value, increment_by, min_value, max_value, cycle_flag)
				VALUES (?, ?, ?, ?, ?, ?)
				ON DUPLICATE KEY UPDATE
					increment_by = VALUES(increment_by),
					min_value = VALUES(min_value),
					max_value = VALUES(max_value),
					cycle_flag = VALUES(cycle_flag)`,
				[s.name, s.min - s.increment, s.increment, s.min, s.max, s.cycle ? 1 : 0],
			);
			logger.success(`✅ SEQUENCE ${s.name} эмулирована`);
		}
	} finally {
		await conn.end();
	}
}

module.exports = { createSequences };
