const { convertConcatOperator, removeSchemaPrefix, cleanWhitespace } = require("../../utils/regex-helpers");
const functionsConverter = require("./oracle-functions");

/**
 * Конвертер Oracle VIEW → MySQL.
 * Возвращает { statements: string[], warnings: string[] } — тот же контракт, что у trigger-converter.
 * Логика: нормализуем заголовок DDL, а тело прогоняем через единый конвертер функций.
 */
function convertViewDDL(oracleDDL) {
	const warnings = [];
	let ddl = oracleDDL;

	// 1. Убираем ALTER VIEW ... ENABLE (если есть в конце DDL от DBMS_METADATA)
	ddl = ddl.replace(/ALTER\s+VIEW\s+"?\w+"?\s+COMPILE\s*;?\s*$/i, "");

	// 2. Убираем EDITIONABLE / NONEDITIONABLE
	ddl = ddl.replace(/\bEDITIONABLE\b/gi, "");
	ddl = ddl.replace(/\bNONEDITIONABLE\b/gi, "");

	// 3. Убираем FORCE / NOFORCE (MySQL не поддерживает)
	ddl = ddl.replace(/\bFORCE\b/gi, "");
	ddl = ddl.replace(/\bNOFORCE\b/gi, "");

	// 4. Снимаем префикс схемы и кавычки
	ddl = removeSchemaPrefix(ddl);

	// 5. Нормализуем заголовок: CREATE [OR REPLACE] VIEW → CREATE OR REPLACE VIEW
	ddl = ddl.replace(/CREATE\s+(?:OR\s+REPLACE\s+)?VIEW/gi, "CREATE OR REPLACE VIEW");

	// 6. Имя вьюхи — в нижний регистр (в MySQL таблицы у нас lowercase)
	ddl = ddl.replace(/(CREATE\s+OR\s+REPLACE\s+VIEW\s+)([A-Za-z0-9_]+)/, (m, p1, p2) => p1 + p2.toLowerCase());

	// 7. Проверяем непереносимые конструкции — явные warnings для ручной проверки
	if (/\bCONNECT\s+BY\b/i.test(ddl)) {
		warnings.push("CONNECT BY: в MySQL 8 нужен рекурсивный CTE — проверьте вручную");
	}
	if (/\bROWNUM\b/i.test(ddl)) {
		warnings.push("ROWNUM: замените на LIMIT / ROW_NUMBER() — проверьте вручную");
	}
	if (/\bMINUS\b/i.test(ddl)) {
		warnings.push("MINUS: в MySQL 8.0.31+ используйте EXCEPT");
	}
	if (/\bDATE\s+\w+\s*[+-]\s*\d+/i.test(ddl)) {
		warnings.push("Арифметика дат (SYSDATE - N): в MySQL нужен INTERVAL — проверьте вручную");
	}
	if (/\bSTART\s+WITH\b/i.test(ddl)) {
		warnings.push("START WITH (иерархический запрос): в MySQL 8 нужен рекурсивный CTE — проверьте вручную");
	}

	// 8. Убираем WITH READ ONLY (MySQL не поддерживает)
	ddl = ddl.replace(/\bWITH\s+READ\s+ONLY\b/gi, "");

	// 9. Тело: || → CONCAT
	ddl = convertConcatOperator(ddl);

	// 10. Oracle-функции (NVL → COALESCE, SYSDATE → NOW(), TO_CHAR → DATE_FORMAT...)
	ddl = functionsConverter.convertAll(ddl);

	// 11. Форматирование
	ddl = cleanWhitespace(ddl);

	// 12. Финальная проверка
	if (!/CREATE\s+OR\s+REPLACE\s+VIEW/i.test(ddl)) {
		warnings.push("Не удалось распознать заголовок CREATE VIEW — проверьте DDL вручную");
	}

	return { statements: [ddl], warnings };
}

module.exports = { convertViewDDL };
