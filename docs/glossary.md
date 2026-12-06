# Glossary

- **Status:** Approved

Code, API and specs use the English term; the UI shows the user's language.

| English (code) | Finnish (UI) | Meaning |
|---|---|---|
| Gig | Keikka | A sold performance |
| Upcoming / Played / Cancelled | Tuleva / Soitettu / Peruttu | Gig status shown in the UI (blue / green / red); API: SOLD (+ played) / CANCELLED. "Ready to be invoiced" (Valmis laskutukseen) is a separate manual flag |
| Played | Soitettu | Display only: a Sold gig with a past date |
| Cancelled | Peruttu | Gig status |
| Uncancel | Palauta | Cancelled → Sold, with reason |
| Move | Siirrä | Change a gig's dates |
| Soft delete | Poisto (palautettava) | Hidden but restorable |
| History | Muutoshistoria | Full log of changes on a gig |
| Lineup | Kokoonpano | Band configuration of a gig |
| Lineup template | Kokoonpanopohja | Standard lineup with roles and default fees (seed) |
| Venue | Paikka | Where the gig is |
| Technical setup | Tekniikka | House tech or own PA set A/B/C (one choice) |
| Logistics | Logistiikka | Own van, rental van, taxi, other |
| House technician | Talon teknikko | Venue provides a technician (yes/no) |
| Price | Hinta (alv 0 %) | Agreed price excl. VAT |
| Additional sales | Lisämyynti | Extra sold on top (amount + description) |
| Total price | Kokonaishinta | Price + additional sales |
| Cost line | Kulurivi | A fee or expense on a gig |
| Budgeted amount | Budjetti | Planned cost |
| Actual amount | Toteuma | Paid cost |
| Mark paid | Merkitse maksetuksi | Records actual amount, time and partner |
| Load-in & soundcheck | Roudaus ja soundcheck | Included in a fee; switching off deducts a set amount |
| Margin / Margin % | Kate / Kate-% | Total price − costs / ÷ total price |
| Seller / Producer | Myyjä / Tuottaja | Partners who sold / deliver the gig |
| Office / Sales / Production | Toimisto / Myynti / Tuotanto | Internal fee lines |
| Not fully staffed | Miehitys kesken | A musician role has no person |
| Person | Henkilö | Someone who can be put on a gig |
| Partner | Osakas | A system user |
| Accountant | Kirjanpitäjä | A sign-in user who only sees invoicing and purchase orders |
| Attachment | Liite | File on a gig, e.g. the contract |
| Contract | Sopimus | Holds customer, invoicing, payment and cancellation terms |
| Task | Tehtävä | To-do item, Open or Done |
| Hour entry | Tuntikirjaus | Date, comment, hours |
| Year / selected year | Vuosi / valittu vuosi | Primary reporting dimension |
| Sold gigs sum | Myytyjen keikkojen summa | Σ total price of the year's gigs |
| Hours sum | Tuntisumma | Σ hours in the year |
| Budget category | Budjettikategoria | Fixed cost/income category (seed) |
| Variance | Poikkeama | Budget − actual |
| Year result | Vuoden tulos | Sold gigs sum − gig costs + fixed income − fixed expenses |
| Setting | Asetus | Seeded business value |

## Change log
- 2026-10-03 – First draft and iterations (PM)
- 2026-10-03 – Simplified MVP terms (PM)
