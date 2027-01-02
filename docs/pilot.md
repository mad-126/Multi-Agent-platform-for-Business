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
