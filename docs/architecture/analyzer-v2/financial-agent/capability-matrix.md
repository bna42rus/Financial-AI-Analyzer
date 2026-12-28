# Матрица интеграции финансового агента

Срез базового кода: `5c83b9e`. Имена в левом столбце — логические имена **будущего** agent/1, не зарегистрированные сетевые методы. Во время блока A старый путь не подменяется. «Вызван» означает отдельное доказательство, а не наличие импорта. Здесь «подключено» означает статически прослеживаемую цепочку в старом Next.

Обычный вход: `POST /finance/analyzer-task` в `apps/api/src/server.ts` → `executeNextRequest` → `runNextRequest/runNextStore`, общий claim и контекст → `executeNextTurn` → подготовка/исполнение через `next/tasks.ts` → `presentNextResult` → публикация в том же store. Recognition- и acceptance-инъекции не являются заменой этого входа.

| Возможность | Действующий путь | Что предстоит проверить/добавить |
|---|---|---|
| ledger.query | `registry.ts: readCapability.parse` → Query; Next engine `read` и `reportSnapshot` → `operationsDataset(db,userId)` → текущая выборка и агрегаты | Адаптер с теми же правами, EntityRef вместо произвольных внутренних ID, версии фильтра/покрытия |
| ledger.details | Next engine `readLedger` → проверка scope/generation/revision → `ledgerEvidence`; технические зависимости отделены от ответа | Только ограниченная детализация подтверждённого результата, не выгрузка операций модели |
| analytics.read | `readReport`, `readAnalyzerBudgets`, `catalogAnalysis`, `attachMonthlyCoverage`; агрегации в finance-core | Типизированные агрегаты и факты для агента. Полнота учитывается по периоду; неизвестные остатки/активы не вычислять из оборота |
| obligations.read | `executeNextRequest` → `obligationRegistrySnapshot/obligationDialog/registryDialogRead` → реестр владельца | Проверить дату, полноту и источники по обязательству; не выдавать план за остаток долга |
| calculator.describe | `packages/analyzer/src/calculators.ts: calculatorCapabilities` и схемы семейства уже используются при подготовке | Каталог точных схем по возможности, не все схемы в каждом запросе |
| calculator.run | `prepareTask/executeTask` → `parseCalculatorInput/calculateFinancial`, в т.ч. `goalPlan`; ответ/сохранение через стандартный вход | Для цели проверены локальный HTTP-обработчик, PG18, сохранённый результат и продолжения. Другие семейства отдельно |
| scenario.compose / scenario.compare | Подготовка графа, `executeTask`, `CompositionResult`, факты отчёта, связанные с родительским расчётом сценарии | Проверенные typed bindings, единицы, DAG, владелец, версия; не давать произвольное исполнение |
| history.read | Восстановление существующего `PrototypeSession`/checkpoint через Next store и текущую область чата | Компактные ссылки, недействительность после стирания/новой epoch; результат другого чата не является фактом |
| sources.reference | `executeNextRequest: source` → `reference-directory.ts: readReference` → разрешённые финансовые источники | Отдельный адаптер реестра с provenance/freshness, маркировать неопределённость |
| sources.search / sources.read | Общего разрешённого поиска произвольных официальных материалов нет: справочник не поисковик | Новый ограниченный интерфейс в E; пока не рекламировать в каталоге |
| proposal.prepare | `executeNextRequest: propose` → `prepareAssistantChange` → scoped preview/зависимости | Не выдавать агенту commit. Подтверждение и повторная проверка пользователя сохраняются |
| catalog.describe | Есть частные реестры read и calculator, нет общего доступного пользователю каталога agent/1 | Собрать из существующих адаптеров по реальной доступности в B |

**Хранение, стоимость, стирание.** `analyzer-next-store.ts` выполняет scoped claim и публикацию, `analyzer-next-checkpoint.ts` восстанавливает состояние. Миграция 0027 привязывает conversation к чату и run к task request через FK с каскадом, защищает итоговые квитанции и стирает зависимые данные. Нативные ограничения фиксированных assistant_0..2 в транспорте/SQL/бюджете не менялись в A. Новый протокол требует отдельной совместимой записи, cost identity и испытаний C; нельзя считать его работающим по этой таблице.

## После интеграции A–F

Обычный HTTPS/HTTP finance endpoint → `executeNextRequest` → существующий scoped store → `handOffToAgent` → `executeAgentTurn` → `assembleAgentTools`. У каждой выдаваемой возможности фактическая схема и право. Однозначный запрос не обращается к провайдеру. Перечень read/calculator/history/reference/proposal не означает, что весь каталог открыт каждому вопросу. `analytics.cashflow` доступен для персональной консультации, а не определения термина, и не расширяет фильтр одного счёта до всего хозяйства. `sources.search` и `sources.read` — только с одобренным внешним сервисом; `proposal.prepare` — только ранее определённая пользователем операция, которая повторно проверяется до публикации и не исполняется. Сохранённые source refs/линейность и фильтры проверяются перед новыми действиями.

Доказательства и пределы: [аудит](audit-v1.md), [проверки/rollback](release.md), [публичная матрица](acceptance-v1.json). Не заявлять, что все темы мира, реальные сайты, коммерческие условия и качество реальной модели проверены.
