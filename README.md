# Синхронизация темы Noctalia для DeepSeek Harness

[English](#english)

Плагин автоматически переносит активную цветовую палитру Noctalia в
интерфейс DeepSeek Harness.

## Что он делает

- Читает активную палитру Noctalia через её локальный CLI: обои, встроенную
  палитру, палитру сообщества из кеша или пользовательский JSON.
- Сопоставляет роли Noctalia с 140 alias-токенами DSH (поверхности, текст,
  границы, акцент, состояния, кнопки, код, меню, подсказки, сайдбар,
  графики и JSON-дерево).
- Если цвет из палитры слишком близок к поверхности DSH и подпись на нём
  становится нечитаемой, плагин слегка сдвигает его к контрастному тексту.
  Цвета, которые уже проходят по контрасту (включая текущую палитру с
  M3-схемой), остаются без изменений.
- Импортирует оба варианта палитры, тёмный и светлый. Оформление DSH
  (`Тёмная`, `Светлая`, `Система`) выбирает подходящий вариант.
- Следит за изменениями `settings.toml` и других `*.toml` в каталоге
  конфигурации Noctalia, файлом обоев и файлом активной палитры. Дополнительно
  раз в 30 секунд полностью перепроверяет состояние.
- Применяет изменения без перезагрузки страницы: пока вкладка активна,
  браузерная часть опрашивает состояние раз в 2 секунды; при возврате на
  вкладку состояние обновляется сразу. Начальный снимок попадает в загрузочный
  HTML, поэтому браузерной части не нужно ждать HTTP-запрос перед применением
  темы.
- Не использует сеть. Все данные читаются локально через CLI и файлы
  Noctalia.

## Требования

- DeepSeek Harness `0.3.0-rc.2` (проверяется через `engines.dsh`).
- Запущенная сессия Noctalia 5.x. Команда `noctalia` должна быть в `PATH`;
  другой путь можно указать переменной окружения `NOCTALIA_BIN` для процесса
  DSH.
- Веб-интерфейс DSH.

## Установка и включение

Добавьте каталог плагина через **Плагины → Добавить плагин → Установите
сторонний плагин**, укажите путь к каталогу и нажмите **Установить**. После
установки строка **«Синхронизация темы Noctalia»** появляется в списке плагинов
и работает, пока она включена. Отдельных кнопок или настроек в интерфейсе нет.
Если страница была открыта во время установки, обновите её.

На странице плагина рядом с названием показывается состояние синхронизации:
**«Синхронизировано»**, **«Синхронизация…»**, **«Ожидание Noctalia»** или
**«Ошибка синхронизации»**. Подсказка при наведении объясняет причину, если
она известна.

Чтобы DSH следовал за переключением дня и ночи в Noctalia, включите в Noctalia
**«Синхронизовать цветовую схему приложения»** (по умолчанию включено) и
выберите в DSH оформление **«Система»**. Сам плагин настройку оформления DSH не
меняет.

## Как это устроено

Host-часть выполняет `noctalia msg color-scheme-get`, при необходимости
`noctalia msg wallpaper-get` и `noctalia msg config-get`, затем разворачивает
палитру командой `noctalia theme … --both` (или `--theme-json` для готовых
файлов палитр). Полученные цвета преобразуются в слой переопределений и
отдаются браузеру по защищённому локальному маршруту
`/noctalia-theme/state`. Client-часть применяет слой через
`ctx.theme.overrideTokens`.

При отключении или удалении плагина его слой переопределений и опрос
состояния удаляются, интерфейс возвращается к стандартной теме DSH.

## Если тема не применилась

- Откройте страницу плагина в разделе **Плагины** и посмотрите его статус:
  «Ожидание Noctalia» означает, что палитра ещё не получена, а «Ошибка
  синхронизации» — что не удалось прочитать состояние темы.
- Убедитесь, что сессия Noctalia запущена и команда `noctalia` доступна в
  `PATH` процесса DSH (или задайте `NOCTALIA_BIN` абсолютным путём).
- Проверьте, что выбранный источник палитры поддерживается и его файл на месте:
  пользовательская палитра лежит в каталоге `palettes/` конфигурации Noctalia,
  а палитра сообщества — в кеше `community-palettes/`.
- Поищите предупреждения с префиксом `noctalia-theme` в выводе процесса DSH и
  в консоли браузера.
- Если Noctalia запускается позже DSH, перезапуск не нужен: плагин повторяет
  попытку каждые 10 секунд и применит тему, когда она станет доступна.

## Ограничения

- Последняя удачная палитра хранится в памяти до перезапуска DSH или
  выключения плагина. Если при запуске DSH Noctalia недоступна, тема останется
  стандартной до первого успешного чтения палитры.
- Переносится alias-слой темы. Статические цветовые шкалы, подсветка
  синтаксиса Shiki, маски, полупрозрачные медиа-панели и macOS-вибрианси
  остаются хостовыми и могут сохранять исходные цвета.
- Встроенные палитры поставляются из Noctalia `v5.6.0` (Ayu, Catppuccin,
  Dracula, Eldritch, Gruvbox, Kanagawa, Noctalia, Nord, Rosé Pine,
  Tokyo-Night). Для неизвестного встроенного имени используется палитра
  Noctalia по умолчанию, как и в самой Noctalia.
- Плагин не изменяет настройки Noctalia и не поддерживает Desktop-клиент DSH.
- Пользовательские палитры и палитры сообщества должны уже присутствовать в
  локальных файлах Noctalia; плагин не скачивает их из сети.

## Проверка

Тесты модулей запускаются без внешних зависимостей:

```sh
node --test tests/*.test.js
```

Тесты, проверяющие развёртывание встроенных палитр через CLI, пропускаются,
если команда `noctalia` недоступна.

## English

Noctalia theme sync automatically imports the active Noctalia color theme into
DeepSeek Harness and follows later palette changes.

### What it does

- Reads the active Noctalia palette through its local CLI: wallpaper,
  built-in, cached community, or custom JSON palettes.
- Maps Noctalia roles to 140 DeepSeek Harness alias tokens covering surfaces,
  text, borders, accents, states, buttons, code, menus, tooltips, the
  sidebar, charts, and the JSON tree.
- Nudges a palette color toward readable ink when the original value is too
  close to a DSH surface. Colors that already meet the contrast targets,
  including the current M3 wallpaper palette, are left unchanged.
- Imports both the dark and light variants. DSH's appearance setting
  (`Dark`, `Light`, `System`) selects the matching variant.
- Watches `settings.toml` and other `*.toml` files in Noctalia's config
  directory, the active wallpaper, and the active palette file. It also
  rechecks everything every 30 seconds.
- Applies changes without a page reload: the browser side polls the state
  every 2 seconds while the tab is visible and refreshes immediately when the
  tab becomes visible again. The initial snapshot is embedded in the boot
  payload so the browser half does not need an extra request before applying
  it.
- Uses no network. Everything is read locally through the Noctalia CLI and
  local files.

### Requirements

- DeepSeek Harness `0.3.0-rc.2` (declared through `engines.dsh`).
- A running Noctalia 5.x session. The `noctalia` command must be in `PATH`;
  point `NOCTALIA_BIN` to another executable for the DSH process if needed.
- The DSH web interface.

### Installation and use

Add the plugin directory through **Plugins → Add plugin → Install a
third-party plugin**, enter the local directory path, and press **Install**.
The row **Noctalia theme sync** then appears in the plugin list and works while
it is enabled. There are no additional buttons or settings. Refresh the page if
it was already open during installation.

The plugin page shows a sync status beside the title: **Synced**,
**Syncing…**, **Waiting for Noctalia**, or **Sync error**. Hovering it explains
the cause when one is known.

To follow Noctalia's day/night switching, enable **Sync App Color Scheme** in
Noctalia (on by default) and choose **System** in DSH's appearance setting.
The plugin itself does not change DSH's appearance preference.

### How it works

The Host half runs `noctalia msg color-scheme-get`, `noctalia msg
wallpaper-get`, and `noctalia msg config-get` as needed, then expands the
palette with `noctalia theme … --both` (or `--theme-json` for palette files).
It turns the colors into an override layer and serves it through the
authenticated local route `/noctalia-theme/state`. The Client half applies the
layer through `ctx.theme.overrideTokens`. Disabling or removing the plugin
removes both the override layer and the polling, restoring the standard DSH
theme.

### If the theme does not apply

- Open the plugin page in **Plugins** and check its status: **Waiting for
  Noctalia** means the palette has not been obtained yet, while **Sync error**
  means the theme state could not be read.
- Check that a Noctalia session is running and that `noctalia` is in the DSH
  process's `PATH` (or set `NOCTALIA_BIN` to an absolute path).
- Check that the selected palette source is supported and its file exists: a
  custom palette lives in Noctalia's config `palettes/` directory, and a
  community palette lives in its `community-palettes/` cache.
- Look for warnings prefixed with `noctalia-theme` in the DSH process output
  and in the browser console.
- No DSH restart is needed if Noctalia starts later: the plugin retries every
  10 seconds and applies the theme once it becomes available.

### Limitations

- The last successful palette is kept in memory until DSH or the plugin
  restarts. If Noctalia is unavailable when DSH starts, the theme stays
  standard until the first successful palette read.
- Only the alias layer is replaced. Static color ramps, Shiki syntax colors,
  masks, translucent media panels, and macOS vibrancy keep their host values.
- Built-in palettes are bundled from Noctalia `v5.6.0` (Ayu, Catppuccin,
  Dracula, Eldritch, Gruvbox, Kanagawa, Noctalia, Nord, Rosé Pine,
  Tokyo-Night). An unknown built-in name falls back to the Noctalia palette,
  matching Noctalia's own behavior.
- The plugin does not change Noctalia settings and does not support the DSH
  Desktop client.
- Custom and community palettes must already be present in local Noctalia
  files; the plugin does not download them.

### Verification

Run the module tests without external dependencies:

```sh
node --test tests/*.test.js
```

Tests that expand built-in palettes through the CLI are skipped when the
`noctalia` command is unavailable.
