# Notification Preferences Service

Сервис управления предпочтениями уведомлений на TypeScript, Node.js и PostgreSQL. Он служит единым источником правды для продуктовых модулей, которые отправляют пользователям email, SMS, сообщения в мессенджеры и push-уведомления.

## Что Умеет Сервис

- Хранит дефолтные предпочтения для новых пользователей.
- Хранит индивидуальные настройки пользователя по `notificationType` и `channel`.
- Хранит глобальные политики запрета по типу уведомления, каналу и региону.
- Проверяет, можно ли отправить уведомление, и возвращает решение `allow` / `deny` с краткой причиной.
- Учитывает quiet hours пользователя в IANA-таймзоне.
- Идемпотентно применяет изменения настроек через PostgreSQL upsert.

## Как Запустить Локально

Требования:

- Node.js 20+
- Docker, если PostgreSQL запускается через bundled `docker-compose.yml`

```bash
cp .env.example .env
docker compose up -d postgres
npm install
npm run db:migrate
npm run dev
```

По умолчанию сервис будет доступен на `http://localhost:3000`.

## Как Запустить Тесты

```bash
npm test
```

Тесты проверяют доменную логику через in-memory репозиторий, поэтому для них не нужен PostgreSQL.

## API

### Получить Предпочтения Пользователя

```bash
curl http://localhost:3000/users/user-1/preferences
```

### Изменить Предпочтения Пользователя

```bash
curl -X POST http://localhost:3000/users/user-1/preferences \
  -H "content-type: application/json" \
  -d '{
    "preferences": [
      {
        "notificationType": "marketing_email",
        "channel": "email",
        "enabled": false
      }
    ],
    "quietHours": {
      "enabled": true,
      "start": "22:00",
      "end": "08:00",
      "timezone": "Asia/Yekaterinburg"
    }
  }'
```

Также можно отправить одну настройку напрямую:

```bash
curl -X POST http://localhost:3000/users/user-1/preferences \
  -H "content-type: application/json" \
  -d '{
    "notificationType": "marketing_email",
    "channel": "email",
    "enabled": false
  }'
```

### Проверить Возможность Отправки

```bash
curl -X POST http://localhost:3000/evaluate \
  -H "content-type: application/json" \
  -d '{
    "userId": "user-1",
    "notificationType": "marketing_sms",
    "channel": "sms",
    "region": "EU",
    "datetime": "2026-05-21T21:30:00Z"
  }'
```

Пример ответа:

```json
{
  "decision": "deny",
  "reason": "blocked_by_global_policy",
  "details": "Marketing SMS is disabled in EU region by global policy."
}
```

## Архитектура

Проект разделён на доменный и инфраструктурный слои:

- `src/domain` содержит бизнес-типы, валидацию, расчёт quiet hours и правила принятия решений.
- `src/infrastructure/postgres` реализует контракт репозитория поверх PostgreSQL.
- `src/infrastructure/inMemoryPreferencesRepository.ts` используется в тестах.
- `src/api` предоставляет небольшой REST API на встроенном Node.js модуле `http`.
- `migrations/001_init.sql` создаёт таблицы, добавляет дефолтные предпочтения и пример глобальной политики, запрещающей `marketing_sms` в регионе `EU`.

Порядок оценки:

1. Глобальная deny-политика.
2. Quiet hours для нетранзакционных уведомлений.
3. Индивидуальная настройка пользователя.
4. Дефолтная настройка.

Новые пользователи обрабатываются лениво: если для пользователя ещё нет строк в `user_preferences`, его эффективные настройки собираются из `default_preferences`.

## Что Добавить Для Production

- Аутентификацию и авторизацию для пользовательских и админских endpoints.
- Админский API для управления глобальными политиками и версиями дефолтных предпочтений.
- Интеграционные тесты с реальным PostgreSQL-контейнером.
- Метрики по решениям evaluation, срабатываниям политик, блокировкам quiet hours и latency репозитория.
- Audit log или outbox для изменений пользовательских настроек.
- Более строгую продуктовую таксономию типов уведомлений и совместимости каналов.
