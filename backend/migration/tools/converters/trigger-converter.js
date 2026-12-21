const { convertConcatOperator } = require("../../utils/regex-helpers");
const functionsConverter = require("./oracle-functions");

/**
 * Конвертер Oracle триггера → MySQL.
 * Возвращает { statements: string[], warnings: string[] }.
 * Один Oracle-триггер может разбиться на несколько MySQL (INSERT OR UPDATE → два триггера).
 */
function convertTriggerDDL(oracleDDL) {
	const warnings = [];
	let ddl = oracleDDL;

	// 1. Убираем ALTER TRIGGER ... ENABLE (в конце DDL от DBMS_METADATA)
	ddl = ddl.replace(/ALTER\s+TRIGGER\s+"?\w+"?\s+ENABLE\s*;?\s*$/i, "");

	// 2. Убираем EDITIONABLE / NONEDITIONABLE
	ddl = ddl.replace(/\bEDITIONABLE\b/gi, "");
	ddl = ddl.replace(/\bNONEDITIONABLE\b/gi, "");

	// 3. Убираем OR REPLACE (в MySQL CREATE TRIGGER без OR REPLACE)
	ddl = ddl.replace(/\bOR\s+REPLACE\b/gi, "");

	// 4. Убираем префикс схемы "TESTUSER".
	ddl = ddl.replace(/"TESTUSER"\./gi, "");
	ddl = ddl.replace(/"([^"]+)"/g, "$1"); // убираем кавычки

	// 5. Парсим заголовок
	const headerMatch = ddl.match(
		/CREATE\s+TRIGGER\s+(\w+)\s+(BEFORE|AFTER|INSTEAD\s+OF)\s+(INSERT|UPDATE|DELETE|INSERT\s+OR\s+UPDATE|INSERT\s+OR\s+DELETE|UPDATE\s+OR\s+DELETE|INSERT\s+OR\s+UPDATE\s+OR\s+DELETE)\s+ON\s+(\w+)(?:\s+FOR\s+EACH\s+ROW)?/i,
	);

	if (!headerMatch) {
		warnings.push("Не удалось распознать заголовок триггера — пропущен");
		return { statements: [], warnings };
	}

	const [, trigName, timing, eventRaw, tableName] = headerMatch;

	// 6. Проверяем FOR EACH ROW (в MySQL только row-level)
	if (!/FOR\s+EACH\s+ROW/i.test(ddl)) {
		warnings.push(`${trigName}: statement-level триггер (без FOR EACH ROW) — в MySQL нет аналога`);
		return { statements: [], warnings };
	}

	// 7. INSTEAD OF не поддерживается
	if (/INSTEAD\s+OF/i.test(timing)) {
		warnings.push(`${trigName}: INSTEAD OF триггер — в MySQL нет аналога`);
		return { statements: [], warnings };
	}

	// 8. Извлекаем WHEN условие (если есть)
	let whenCond = null;
	const whenMatch = ddl.match(/\bWHEN\s*\(([^)]+)\)/i);
	if (whenMatch) {
		whenCond = whenMatch[1];
	}

	// 9. Извлекаем тело между BEGIN и END
	const bodyMatch = ddl.match(/\bBEGIN\s+([\s\S]*?)\s*END\s*;?/i);
	if (!bodyMatch) {
		warnings.push(`${trigName}: не найдено тело триггера`);
		return { statements: [], warnings };
	}
	let body = bodyMatch[1];

	// 10. Конвертируем тело
	body = convertBody(body, warnings);

	// 11. Разбиваем комбинированные события (INSERT OR UPDATE → два триггера)
	const events = eventRaw.toUpperCase().split(/\s+OR\s+/);
	const statements = [];

	for (const event of events) {
		const suffix = event === "INSERT" ? "ins" : event === "UPDATE" ? "upd" : "del";
		const mysqlName = `${trigName.toLowerCase()}_${suffix}`.slice(0, 64);

		let finalBody = body;
		let finalWhen = whenCond ? convertBody(whenCond, warnings) : null;

		// UPDATE OF col1, col2 → оборачиваем в IF (MySQL не фильтрует по колонкам)
		const updateOfMatch = eventRaw.match(/UPDATE\s+OF\s+([\w,\s]+)/i);
		if (updateOfMatch && event === "UPDATE") {
			const cols = updateOfMatch[1].split(",").map((c) => c.trim().toLowerCase());
			const cond = cols.map((c) => `NEW.${c} <> OLD.${c}`).join(" OR ");
			finalBody = `IF ${cond} THEN\n${finalBody}\nEND IF;`;
			warnings.push(`${mysqlName}: UPDATE OF ${cols.join(",")} → обёрнуто в IF (MySQL не фильтрует по колонкам)`);
		}

		// Если есть WHEN — оборачиваем тело в IF
		let wrappedBody = finalBody;
		if (finalWhen) {
			wrappedBody = `IF ${finalWhen} THEN\n${finalBody}\nEND IF;`;
			warnings.push(`${mysqlName}: WHEN → обёрнуто в IF (MySQL не поддерживает WHEN в триггерах)`);
		}

		// ✅ ИСПРАВЛЕНО: используем event вместо e.event
		const stmt = [`CREATE TRIGGER ${mysqlName}`, `${timing.toUpperCase()} ${event} ON ${tableName.toLowerCase()}`, `FOR EACH ROW`, `BEGIN`, wrappedBody, `END`].filter(Boolean).join("\n");

		statements.push(stmt);
	}

	return { statements, warnings };
}

function convertBody(body, warnings) {
	let b = body;

	// Убираем COMMIT/ROLLBACK (запрещены в MySQL триггерах)
	if (/\bCOMMIT\b|\bROLLBACK\b/i.test(b)) {
		warnings.push("COMMIT/ROLLBACK запрещены в MySQL триггерах — вырезаны");
		b = b.replace(/\bCOMMIT\s*;/gi, "").replace(/\bROLLBACK\s*;/gi, "");
	}

	// Убираем DBMS_OUTPUT
	if (/\bDBMS_OUTPUT\b/i.test(b)) {
		warnings.push("DBMS_OUTPUT нет в MySQL — перенесите лог в приложение");
		b = b.replace(/DBMS_OUTPUT\s*\.\s*PUT_LINE\s*\([^)]*\)\s*;?/gi, "");
	}

	// seq.NEXTVAL → nextval('seq')
	b = b.replace(/\b(\w+)\.NEXTVAL\b/gi, "nextval('$1')");

	// :NEW → NEW, :OLD → OLD
	b = b.replace(/:NEW/gi, "NEW").replace(/:OLD/gi, "OLD");

	// := → SET
	b = b.replace(/(\w+(?:\.\w+)?)\s*:=\s*([^;]+);/gi, "SET $1 = $2;");

	// RAISE_APPLICATION_ERROR(-20001, 'msg') → SIGNAL SQLSTATE '45000'
	b = b.replace(/\bRAISE_APPLICATION_ERROR\s*\(\s*-?\d+\s*,\s*('(?:[^']|'')*'|[^)]+)\s*\)/gi, (m, msg) => `SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = ${msg}`);

	// ELSIF → ELSEIF
	b = b.replace(/\bELSIF\b/gi, "ELSEIF");

	// || → CONCAT
	b = convertConcatOperator(b);

	// Oracle-функции (NVL, SYSDATE, TO_CHAR...)
	b = functionsConverter.convertAll(b);

	// Убираем лишние пустые строки
	b = b.replace(/\n\s*\n/g, "\n").trim();

	return b;
}

module.exports = { convertTriggerDDL };
