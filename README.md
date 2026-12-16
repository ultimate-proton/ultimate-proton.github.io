# Ultimate Proton

[Открыть сайт](https://ultimate-proton.github.io/)

1. Выберите [конфиг Ultimate](https://github.com/codelabhq/clash-warp-config/tree/main/config) для Computer, Mobile или Router.
2. Загрузите файл Proton VPN с одним Peer или вставьте его текст. Поддерживаются WireGuard и AmneziaWG 1.0, 1.5, 2.0, 3.0 и 3.1.
3. Скачайте или скопируйте YAML. В клиенте Mihomo выберите **Proton VPN** в группе **AI**.

В шаблонах Ultimate список серверов AI фиксируется на момент сборки, чтобы Proton VPN был последним. При обновлении исходного списка серверов соберите конфиг заново.

Тип определяется по содержимому. Для AWG показывается версия по найденным параметрам: например, DisableCookies или RandomTrailers указывают на 3.1. Для AWG 3.x требуется ядро Mihomo с поддержкой `amnezia-wg-option.version: 3`.

Обработка выполняется в браузере. Сайт не отправляет конфиги на сервер и не записывает их в локальное хранилище. Готовый YAML содержит приватный ключ.

Локальный запуск: `python -m http.server 8000 --bind 127.0.0.1`, затем http://127.0.0.1:8000/.

В репозитории размещены [yaml 2.9.1](LICENSE-yaml.txt) и шрифт [Manrope](LICENSE-Manrope.txt).
