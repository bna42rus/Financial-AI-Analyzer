# A fixed deposit with unspecified capitalization frequency

The simple `deposit_projection` calculator uses the registered
`deposit.capitalization` boolean: true represents **monthly** capitalization,
false no capitalization. An affirmative phrase such as «с капитализацией» or
a named field «капитализация: да» establishes that interest is capitalized,
but does not state when. The simple calculator must not interpret that
phrase as true, even at a zero annual rate. Daily and other explicit
frequencies are not monthly; separately registered contract calculators
have their own required typed inputs and are not inferred here.

The deterministic recognition path reuses its whole-source calculator
binding to recognize an otherwise complete hypothetical fixed deposit with
one missing frequency. It checks the independently declared RUB principal,
annual-rate cadence and term (and a separately typed optional contribution).
It then asks how often the interest is capitalized and asks the person to
repeat those terms with explicit monthly or no capitalization where
applicable. There is no model request, project selection from prior facts,
monetary output, Plan, reservation, or new financial effect.

The question is not a durable C06 pending slot. Current
`cashneuro-recognition-scalar-gap/1` admits only `deposit.annualRate` and
`deposit.months`; the registered native boolean does not represent an
unknown frequency. Existing persisted C06 decoders and approved wire
contracts are unchanged. A future short-answer flow needs an approved typed
frequency clarification target with exact source spans, admitted monthly/none
literal choices and explicit unavailable alternatives, and separate C10
binding/revocation on the immediate signed parent. Until then, a short
«ежемесячно» does not recover terms. A complete new request is bound from its
own source and uses the existing native calculator without the prior amounts.

The four unchanged public `deposit-explain-immutable-*` openings still
cannot yield the calculation required by their old oracles. The local
authenticated test verifies that each receives a factual question instead,
has no persisted numeric target and no executed Plan, that unsupported or
short replies cannot execute, and that both explicitly restated supported
modes compute independently. This is diagnostic evidence, not 10A or 10B
acceptance, and does not change ordinary runtime activation.
