-- Этот скрипт выполнится автоматически от имени testuser в базе XEPDB1

CREATE TABLE employees (
    id NUMBER PRIMARY KEY,
    name VARCHAR2(50),
    role VARCHAR2(50)
);

INSERT INTO employees VALUES (1, 'Иван', 'Backend Developer');
INSERT INTO employees VALUES (2, 'Мария', 'QA Engineer');
INSERT INTO employees VALUES (3, 'Алексей', 'Frontend Developer');

COMMIT;