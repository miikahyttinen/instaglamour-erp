# TASK-221: Juhannus and itsenäisyyspäivän aatto as hot offer dates

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Special hot offer dates: juhannus and itsenäisyyspäivän aatto (owner request 2026-12-09)"
- **depends on:** none (no API change)

## Acceptance criteria
- [ ] Pure helper `specialOfferDay(isoDate) → 'MIDSUMMER_FRIDAY' | 'MIDSUMMER_SATURDAY' | 'INDEPENDENCE_EVE' | null` (calendar date, no time zone issues). Unit tests: every year 2027–2076 (50 years) — exactly one Friday in 19–25 June and the next Saturday; 5.12 only when 6.12 is Mon–Fri; spot checks: 2027 → 25.6./26.6., 5.12. (6.12. ma); 2031 → 20.6./21.6., no 5.12.; 2037 → 19.6./20.6., no 5.12.; 2041 → 21.6./22.6., 5.12.; 2046 → 22.6./23.6., 5.12.
- [ ] New-offer form hot badge: shows "Juhannusperjantai 🔥🥂" / "Juhannuslauantai 🔥🥂" / "Itsenäisyyspäivän aatto 🔥🇫🇮" (EN per contract) for those dates even below 3 offers; with ≥ 3 offers append "· N tarjousta"; otherwise the existing 3+ offers badge unchanged. Emoji have accessible text (the name is the label). Nowhere else changes.
- [ ] Unit tests for the badge (each special type, combined with count, plain date, EN) + one e2e check on the new-offer form (pick a juhannusperjantai → badge text). Own E2E DB name/ports, targeted spec (36 or new). Tests, lint, build pass. `docs/design.md` one line.
