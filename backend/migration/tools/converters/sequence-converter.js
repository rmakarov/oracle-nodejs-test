/**
 * Эмуляция Oracle SEQUENCE в MySQL.
 * MySQL не имеет CREATE SEQUENCE → используем таблицу seq_state + функцию nextval().
 */

/**
 * Генерирует DDL для таблицы seq_state, функции nextval() и seed-данных.
 * @param {Array} seqs - массив объектов { name, increment, min, max, cycle }
 * @returns {string[]} массив SQL-запросов
 */
function buildEmulationDDL(seqs) {
	const stmts = [
		`CREATE TABLE IF NOT EXISTS seq_state (
			name VARCHAR(64) PRIMARY KEY,
			next_value DECIMAL(38,0) NOT NULL,
			increment_by DECIMAL(38,0) NOT NULL,
			min_value DECIMAL(38,0) NOT NULL,
			max_value DECIMAL(38,0) NOT NULL,
			cycle_flag TINYINT NOT NULL
		) ENGINE=InnoDB`,
	];

	for (const s of seqs) {
		// seed = min - increment (чтобы первый nextval() вернул min)
		stmts.push(
			`INSERT INTO seq_state (name, next_value, increment_by, min_value, max_value, cycle_flag)
			 VALUES ('${s.name}', ${s.min - s.increment}, ${s.increment}, ${s.min}, ${s.max}, ${s.cycle ? 1 : 0})
			 ON DUPLICATE KEY UPDATE
				increment_by = VALUES(increment_by),
				min_value = VALUES(min_value),
				max_value = VALUES(max_value),
				cycle_flag = VALUES(cycle_flag)`,
		);
	}

	return stmts;
}

/**
 * Переписывает ссылки seq.NEXTVAL и seq.CURRVAL в любом DDL/теле триггера.
 * @param {string} text
 * @returns {string}
 */
function rewriteSeqRefs(text) {
	return text.replace(/\b(\w+)\.NEXTVAL\b/gi, "nextval('$1')").replace(/\b(\w+)\.CURRVAL\b/gi, "currval('$1')");
}

module.exports = { buildEmulationDDL, rewriteSeqRefs };
