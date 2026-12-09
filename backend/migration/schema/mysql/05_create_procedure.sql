-- Файл: 05_create_procedure.sql
-- ВАЖНО: Команда DELIMITER здесь намеренно опущена, так как она вызывает 
-- ошибку синтаксиса при выполнении через Node.js драйвер.

CREATE PROCEDURE register_bonus_payout(
    IN p_employee_id INT,
    IN p_bonus_amount DECIMAL(10, 2),
    OUT p_result_message VARCHAR(255)
)
BEGIN
    DECLARE v_employee_exists INT DEFAULT 0;

    -- Обработчик ошибок (аналог EXCEPTION WHEN OTHERS в Oracle)
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 @sqlstate = RETURNED_SQLSTATE, @errno = MYSQL_ERRNO, @text = MESSAGE_TEXT;
        SET p_result_message = CONCAT('ERROR: Произошла ошибка базы данных: ', @text);
        ROLLBACK;
    END;

    START TRANSACTION;

    -- Проверяем, существует ли сотрудник
    SELECT COUNT(*) INTO v_employee_exists 
    FROM employees 
    WHERE id = p_employee_id;

    IF v_employee_exists = 0 THEN
        SET p_result_message = CONCAT('ERROR: Сотрудник с ID ', p_employee_id, ' не найден.');
    ELSE
        -- Регистрируем выплату
        INSERT INTO payouts (employee_id, amount, payout_date, status)
        VALUES (p_employee_id, p_bonus_amount, NOW(), 'PENDING');

        SET p_result_message = CONCAT('SUCCESS: Выплата ', p_bonus_amount, ' успешно зарегистрирована для сотрудника ', p_employee_id);
        COMMIT;
    END IF;
END