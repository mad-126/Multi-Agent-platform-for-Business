# Business Pilot · experimental

Use synthetic data on an isolated test network. Keep the default Compose port on loopback. For a fresh pilot use one Python 3.13 process in a separate clean checkout with an empty data directory. Install requirements.txt. Supply these environment variables via your service manager before starting `python workspace.py`.

| Variable | Value |
|---|---|
| BIND | Private IP of the test host |
| YRVAL_HOST | Exact DNS name and port, e.g. pilot.example.org:8765 |
| YRVAL_CERT / YRVAL_TLS_KEY | PEM certificate chain trusted by clients and private key paths |
| YRVAL_DB_KEY_FILE | Path outside the checkout containing 64 random hex digits from secrets.token_hex(32) |
| YRVAL_SETUP_TOKEN | A separate random secret from secrets.token_urlsafe(32), entered on the last setup step |
| YRVAL_BACKUPS | Restricted backup directory outside the checkout |

Keep secrets outside Git. Store the database key separately from backups. Do not set YRVAL_LOOPBACK_CONTAINER for network deployments. Check the owner settings under Security. Enroll your authenticator and enable required 2FA. Administrators may enforce it, only the owner may relax it. Protect authenticator recovery material separately.

SQLCipher applies to a new database and its daily snapshots when the key file is configured. No automatic conversion of existing plaintext data. Verify recovery with the same key file and `python maintenance.py snapshot.sqlite restored.sqlite`. Sessions and pending invitations are excluded. Do not replace a live database. The deployment indicators show configuration only. Verify certificate trust, restore and isolation before considering any real data.

## Русский

Для тестового пилота используйте отдельную чистую установку с пустой папкой data, один процесс Python 3.13 и изолированную сеть. Установите requirements.txt. Задайте переменные из таблицы через диспетчер служб. Укажите частный IP, точное имя с портом, пути к доверенному сертификату и ключу TLS, файлу случайного ключа SQLCipher и папке копий. Секрет первичной настройки вводится на последнем шаге. Запустите `python workspace.py`. Оставьте стандартный Compose на локальном адресе. Для сетевого запуска не задавайте YRVAL_LOOPBACK_CONTAINER.

В разделе «Безопасность» подключите аутентификатор и включите обязательную 2FA. Администратор может включить требование, снять его может только владелец. Сохраните резервный доступ к аутентификатору.

Шифрование применяется к новой базе и её копиям при заданном файле ключа. Старая база автоматически не преобразуется. Ключ храните отдельно от копий и репозитория. С тем же ключом проверьте восстановление командой `python maintenance.py snapshot.sqlite restored.sqlite`. В копию не входят сеансы и приглашения. Не заменяйте работающую базу. Индикаторы показывают настройки. До проверки доверия к сертификату, восстановления и изоляции используйте только тестовые данные.

## Pilot workflow

1. Configure model names, provider rates and department policies in **AI Gateway**. Both the account and department must allow a model. Local Only further restricts processing to the built-in Ollama endpoint. Review named model permissions after changing providers. Department spending starts with new calls after upgrade and follows the initiating account at call time. A zero threshold pauses calls. An unpriced call or the final request can leave actual spending above the estimate.
2. In **Agent Hub**, pick a template, edit the instructions and choose a model. Issue a personal copy or edit a department agent. Copies are independent. Changing a template does not update existing copies.
3. For fallback in chat, choose two distinct models and enable fallback before confirming both destinations. This mode disables streaming. Both attempts may be billed. Local Only files cannot be sent to a cloud model through source selection. A local-only chat stays local. These controls do not inspect text pasted by a person.
4. Owners see company statistics. Department heads see a task status summary and metrics in their department. Reminders appear on refresh for returned tasks, tasks due tomorrow or earlier and manual nudges. A new task revision clears the manual nudge. Repeating a goal creates a draft. Check the recipients and enter a new deadline before confirming.
5. On a goal, choose **Check outcome** and a future measurement relative to the selected baseline. One checkpoint per goal. Import the same series for the exact date. The result uses the original target. Acceptance alone does not establish a business outcome.

### Reproduce the local exercise

In a test environment install requirements.txt and cryptography, then run `python tools/pilot_check.py`. For browser checks install the Python playwright package and Chrome and append `--browser`. The script starts a temporary HTTPS instance with an ephemeral key, synthetic accounts and no external model calls. Fifty employee accounts and twenty simultaneous clients on one host do not demonstrate capacity on an office network.

## Сценарий пилота

1. В AI Gateway задайте модели, тарифы и разрешения. Выбранная модель должна быть доступна и отделу, и сотруднику. Local Only дополнительно ограничивает выбор встроенным подключением Ollama. После смены провайдера проверьте разрешения. Учёт по отделам начинается с новых вызовов после обновления. Расход относится к отделу инициатора на момент вызова. Нулевой порог останавливает запросы. Последний вызов и неполные данные о цене могут привести к превышению оценки.
2. В каталоге выберите шаблон, отредактируйте инструкции и выберите модель. Владелец может выдать личную копию или настроить агента отдела. Копии независимы.
3. Для резерва выберите две разные модели в чате и включите резервный режим до подтверждения. Потоковый ответ отключается. Оплата возможна за обе попытки. Источник Local Only нельзя отправить в облако через выбор источников. Локальный чат остаётся локальным. Вставленный вручную текст не проверяется.
4. Владелец видит сводку компании, руководитель — статусы задач и показатели своего отдела. При обновлении видны напоминания о возврате, сроках до завтра включительно и напоминания владельца. Ручная отметка снимается при изменении версии задачи. Повтор цели создаёт черновик. Проверьте получателей и новый срок.
5. В карточке цели нажмите «Проверить эффект». Задайте один контрольный замер после исходного. Загрузите данные того же показателя за точную дату. Сравнение идёт с исходной целью. Приёмка поручения сама по себе не подтверждает результат для бизнеса.

Для повторения проверки установите в тестовом окружении requirements.txt и cryptography и запустите `python tools/pilot_check.py`. Для проверки в Chrome дополнительно установите Python-пакет playwright и Chrome, добавьте `--browser`. Проверка использует временную базу и тестовые учётные записи на одном компьютере без внешних запросов к моделям.
