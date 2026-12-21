# Station contacts

Station cards prefer a station-specific `duty_phone`. When that is empty, they show the nearest published command or emergency contact, clearly labelled as a fallback. Command contacts live in `org_node_public_contact`, with a public source URL retained for each number. A fallback number is not represented as a direct station line.

The current Plateau station directory has no phone numbers in its published record set. The FCT Command's 2025 release announced contacts for DPOs, but the public report says it did not include names, so those numbers cannot safely be matched to individual divisions. The app therefore uses the command contact for the whole command until an attributable station list is available.

Current fallback sources used by migration `V12__station_contact_fallbacks.sql`:

- Plateau Police Control Room: `07059473022` ([Punch, February 2026](https://punchng.com/lent-ramadan-police-begin-24-hour-patrol-in-plateau/)).
- FCT Police Control Room: `08061581938` ([FCTA FAQ](https://fcta.gov.ng/faq/)).
- Lagos Emergency Control Centre: `112` ([Radio Nigeria Lagos, 2025 report](https://radionigerialagos.gov.ng/lsccc-records-over-15m-offered-calls-11127-emergency-incidents-in-2025/)).

The five former Lagos pilot phone numbers were synthetic examples and are removed. Admins can enter a direct station number with **Edit contact** after confirming it with the command.
