# D64: verification bundle for the local synthetic pilot

This is **not an installer, staging or production build, or runnable
analyzer**. It is an offline verification artifact for the exact
[measured browser rehearsal](recognition-archive-browser-pilot-d63.md).
It grants no right to run that rehearsal or to deploy it. Formal application,
operator, statement, restoration, model and acceptance gates are unchanged.

The measured checkout remains `5e35afed8a03982897c0da0c0678ae5eb82c1d19`
with tree `88b8820150e344c7d30b4aee00d8fa3236ea1925`. It is not replaced
by a working branch ref, a same-feature revision, or files extracted from this
verification ZIP. A separate exact Git delta was successfully restored into
a fresh repository containing the known corrected prerequisite
`cce44a73572e04ec67b580ff701f1890205699f2`. The final measured commit, tree
and clean worktree were checked after restore. The Git delta is not part of
the verification ZIP; neither artifact contains an enrolled session or a
database.

The offline builder emitted the same 25,333-byte ZIP in two independent
runs under differing locale/timezone settings, SHA-256
`d019f88f555d5df1feb0e889bd9865481dc76daa8e13d44d3e80dec36cd0e3ab`.
It has six fixed regular files: a recipe, format validator, read-only
checkout verifier, canonical manifest and exact copies of the two measured
pilot assets. The validator uses captured verified bytes and does not
evaluate source from the target checkout. The checkout CLI historically named
`launch.mjs` only accepts the explicit read-only check, with no start mode.
The already-tested source launcher remains an entirely separate operation
for a trusted operator in the exact verified local environment.

Independent verification compared payload assets byte for byte with Git,
rechecked all 590 source entries in the incumbent runtime fingerprint, and
rejected modified or stale payloads, wrong/dirty/missing checkout, linked
or edited artifacts, overwrite and launch attempts. An altered helper was
rejected before execution. The ordinary Staging extractor rejected this ZIP
before writing files. No API, browser, model, payment or deployment was
started by this package exercise. Independent evidence log SHA-256:
`f8c6bc61da1d481d9b3afe00e982c6f7336d04ca45eed4b022b5d78acb907c96`.

The exact browser pilot remains limited to the approved disposable SQL
archive scope, actual local owner/session and explicit reconciled category
comparison. A hosted pilot needs a distinct operating environment and
reviewed authorization, lifecycle and rollback; ordinary startup still
does not select this pilot.
