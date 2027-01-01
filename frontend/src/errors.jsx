const messages = {
  "Генерация временно недоступна. Попробуйте позже.": "Generation is temporarily unavailable. Try again later.",
  "Нет предложений. Укажите таблицу, поле и желаемое изменение.": "No changes suggested. Specify the table, field and desired change.",
  "Проверьте зависимые изменения.": "Check dependencies between the selected changes.",
  "Версия изменилась. Сохраните копию через меню Файл.": "The version has changed. Save a copy from File.",
  "Проверьте название и размер схемы (до 256 КБ).": "Check the title and schema size (up to 256 KB).",
  "Отправка почты отключена.": "Email delivery is disabled.",
  "Вставьте JSON из результата SQL-запроса": "Paste the JSON returned by the SQL query.",
  "Ожидается от 1 до 1000 колонок": "Expected 1 to 1,000 columns.",
  "Для каждой колонки нужны schema, table, column, type": "Each column needs schema, table, column and type.",
  "Целевая таблица внешнего ключа отсутствует в выбранной схеме": "Foreign key target is missing from this schema.",
  "Слишком много попыток. Повторите через минуту.": "Too many attempts. Try again in a minute.",
  "Проверьте кодировку текста UTF-8": "Check the UTF-8 encoding.",
  "Слишком большой запрос": "Request too large.",
  "Регистрация временно закрыта": "Registration is currently closed.",
  "Укажите почту": "Enter your email.",
  "Слишком много попыток входа.": "Too many sign-in attempts.",
  "Решите пример для продолжения входа.": "Solve the challenge to continue.",
  "Сервис временно недоступен. Повторите позже.": "Service temporarily unavailable. Try again later.",
  "Требуется вход в систему": "Please sign in.",
  "Имя пользователя уже занято": "This username is already taken.",
  "Неверный или просроченный код.": "Invalid or expired code.",
  "Лимит отправки писем. Попробуйте позже.": "Email limit reached. Try again later.",
  "Не удалось отправить письмо. Повторите позже.": "Unable to send email. Try again later.",
  "Обновите страницу для подтверждения сессии.": "Refresh the page to renew your session.",
  "Схема уже содержит эти изменения.": "These changes are already present.",
  "Не удалось создать схему. Уточните описание таблиц и связей.": "Could not create the schema. Describe the tables and relationships more precisely.",
  "Не удалось получить допустимые изменения. Уточните запрос и проверьте лимиты.": "No valid changes were returned. Clarify the request and check the limits.",
  "До 5 запросов в минуту. Попробуйте позже.": "Up to 5 requests per minute. Try again later.",
  "Генерация уже выполняется или все места заняты.": "Generation is in progress or all slots are busy.",
  "Лимит токенов исчерпан. Обратитесь к администратору.": "Token limit reached. Contact an administrator.",
  "Недостаточно токенов для запроса. Обратитесь к администратору.": "Not enough tokens. Contact an administrator.",
  "Не задан DEEPSEEK_API_KEY": "The AI provider is not configured.",
  "Слишком большой запрос": "Request too large.",
  "У вас уже есть активное задание.": "You already have an active job.",
};

export function localError(message, language, status) {
  if (status >= 500 || /serve\.py|\bRedis\b|DEEPSEEK_API_KEY|\.deepseek-key/i.test(message)) {
    return language === "en" ? "Service temporarily unavailable. Try again later." : "Сервис временно недоступен. Повторите позже.";
  }
  if (language !== "en" || !message) return message;
  if (messages[message]) return messages[message];
  const translated = message
    .replace("проверьте имена полей и таблиц в запросе.", "check the field and table names in your request.")
    .replace(/^За запуск разрешено до (\d+) таблиц, (\d+) строк и (\d+) ячеек$/, "Per run: up to $1 tables, $2 rows and $3 cells.")
    .replace(/максимум (\d+) строк и (\d+) столбцов/, "up to $1 rows and $2 columns")
    .replace(/Опишите задачу текстом до (\d+) символов/, "Use up to $1 characters.")
    .replace(/Нужен непустой YAML до (\d+) КБ/, "Provide nonempty YAML up to $1 KB.")
    .replace(/Строка (\d+), столбец (\d+)/, "Line $1, column $2")
    .replace("ожидается положительное целое число","expected a positive integer")
    .replace("ожидается непустой объект","expected a nonempty object")
    .replace("отсутствует обязательное поле","required field missing")
    .replace("неизвестный параметр","unknown parameter")
    .replace("ожидается непустой список","expected a nonempty list")
    .replace("ожидается объект","expected an object")
    .replace("ожидается строка","expected a string")
    .replace("недопустимое ограничение для","unsupported constraint for")
    .replace("превышает","exceeds")
    .replace("неизвестная категория","unknown category")
    .replace("ожидается целое число","expected an integer")
    .replace("последовательность выходит за границы","sequence exceeds bounds")
    .replace("последовательность выходит за allowed_values","sequence exceeds allowed_values")
    .replace("неподдерживаемая стратегия для","unsupported strategy for")
    .replace("ожидается true или false","expected true or false")
    .replace("требуется уникальный непустой ключ","expected a unique non-null key")
    .replace("нужны имена таблицы и колонки без собственной generation","specify table and column without generation")
    .replace("ожидается число от 0 до 100","expected a number from 0 to 100")
    .replace("нельзя менять первичный или внешний ключ","primary and foreign keys cannot contain errors")
    .replace("недостаточно допустимых значений","not enough valid values")
    .replace("целевая колонка не существует","target column does not exist")
    .replace("нельзя вносить ошибки в цель ссылки","referenced columns cannot contain errors")
    .replace("требуется уникальная непустая колонка того же типа","expected a unique non-null column of the same type")
    .replace("недостаточно строк в целевой таблице","not enough rows in the referenced table")
    .replace("цикл ссылок","circular reference")
    .replace("диапазоны не пересекаются","ranges do not overlap")
    .replace("поддерживается только число 1","only version 1 is supported")
    .replace("допускается один первичный ключ","only one primary key is allowed")
    .replace("неподдерживаемый тип","unsupported type")
    .replace("составные ключи пока не поддерживаются","composite keys are not supported")
    .replace("неверная ссылка","invalid reference")
    .replace("повтор ключа","duplicate key")
    .replace("неизвестный тип","unknown type")
    .replace("значение нарушает тип или ограничения","invalid type or constraints");
  if (translated !== message || !/[а-яё]/i.test(message)) return translated;
  if (status === 429) return "Request limit reached. Please try again later.";
  if (status >= 500) return "Service unavailable. Try again later.";
  return "Check the input and try again. " + message;
}
