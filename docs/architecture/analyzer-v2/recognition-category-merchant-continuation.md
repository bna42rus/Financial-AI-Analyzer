# Category report → merchant grouping, isolated Recognition HTTP

An explicit dimension change can now start from one authenticated standalone
category report, in addition to the pre-existing scalar total. The immediately
active report must have one verified visible read of income or expenses, one
closed period, the account-wide source scope and no earlier contextual
dependency. The signed grouping must be a complete partition of the observed
population (not a truncated top list), with matching metric, period, owner
basis, revision, execution provenance and signed dependencies. Partial
statement evidence remains partial; the new path does not infer a zero.

«А теперь по магазинам?» and an explicit whole-report target change only the
registered grouping. «Покажи эту сумму по магазинам» is ambiguous after a
multi-amount category report, even though a single scalar can support an
explicit total reference. An excluded category, time-of-day condition,
different period or other dimension must not be inferred. A full new
unambiguous question is evaluated independently, not against this witness.

The continuation recomputes from the current authorized ledger using the
already registered merchant partition. C10 checks the same authenticated
parent, data revision, closed period, metric, aggregate/count witness and
transaction/statement lineages. The parent contributes no monetary operand,
category IDs, labels, filters or stored values to the new calculation. Saved
replay and reload reopen its predecessor; revocation never falls back to a
saved amount. No legacy row controls, policy of exposing raw rows, generic
reordering or new ambient permission is introduced.

The local HTTP test covers a partial standard expense report and a separate
certified, explicitly dated synthetic income report. It also checks a
standalone new question, no parent, ambiguous reference, unsupported
exclusion/clock, stale revision, foreign owner and revoked statement.
This is the existing opt-in Recognition HTTP test route: no ordinary
runtime activation, wire/schema, financial write, model or paid request.

The unchanged B086/B087 archive does not supply this exact category→merchant
sequence. B086 merchant chains still begin with an ambiguous unqualified
output request; the category-growth chain asks for a distinct two-period
comparison. This proof replaces no fixture or assertion, and confers no
formal 10A/T8 or 10B acceptance.
