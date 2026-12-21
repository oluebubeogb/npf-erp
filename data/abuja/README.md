# FCT / Abuja public facilities

The FCT seed adds the 28 locations named in the National Human Rights Commission's 2019–2020 FCT police station audit, seven additional facilities named in its 2022 judicial oversight report, and six rural station sites announced by FCTA in 2025. The newer rural sites are marked provisional because the report described construction progress, not confirmed openings. Mpape's divisional headquarters was also reported as a construction project in December 2024, so it remains inactive until opening is confirmed. It adds six clearly provisional Area Council groupings because current reporting confirms six Area Commanders but does not publish their names or boundaries. These groupings are not a confirmed NPF command chart.

Only records with a public facility-level map coordinate become active station pins. Their map points remain GPS-unverified and are excluded from dispatch recommendations until an authorised user verifies them. The other audit entries remain visible as divisions without a map pin. The staging table preserves each source and the reason a coordinate or parent remains uncertain.

The coordinate set combines public third-party map samples and OpenStreetMap/Wikidata-linked records. It is not an official FCT Police coordinate inventory. Two pins (Gwarinpa and Life Camp) are about 25 metres apart and are flagged as possible duplicate/co-located facilities. Several additional public-map records are included only where a facility name and coordinate could be matched; generic or mismatched map results were left out. Records without a facility-level coordinate remain in hierarchy/source staging and do not get an invented map point.

## Sources

- [National Human Rights Commission, Report of the 2019 visit of Police Divisions in FCT Abuja](https://www.nigeriarights.gov.ng/files/publications/POLICE-REPORT.pdf) — 28 audited facility names; visits took place in January–February 2020.
- [National Human Rights Commission judicial oversight report](https://www.nms.ng/uploads/ACJR_REPORTt.pdf) — additional FCT station names in its 2022 oversight chart.
- [FCT Police releases contacts for six Area Commanders and 56 DPOs](https://www.premiumtimesng.com/news/top-news/842506-fct-police-release-contacts-of-area-commanders-dpos-to-boost-community-safety.html) — confirms current command scale, but does not list names or boundaries.
- [FCTA FAQ](https://fcta.gov.ng/faq/) — confirms the six Area Councils; these are used only as provisional grouping labels.
- [FineLib Abuja police directory](https://www.finelib.com/cities/abuja/government/police/police-stations) — public station names and addresses, not a complete official register.
- [Rentech Digital public sample](https://rentechdigital.com/smartscraper/business-report-details/nigeria/list-of-police-stations-in-federal-capital-territory) — provides a small geocoded sample; third-party data and not authoritative.
- [OpenStreetMap: Kabusa Police Station](https://www.openstreetmap.org/way/1157677735) and [Market Outpost Nigeria Police](https://www.openstreetmap.org/node/10225272539) — public facility points, not field-verified.
- [Voice of Nigeria, new rural facilities](https://von.gov.ng/border-communities-in-abuja-get-new-police-commands/) — names new sites, some of which were still under construction in the report; not imported as active stations without coordinates/current operating confirmation.
- [Ministry of Police Affairs, Mpape divisional headquarters groundbreaking](https://policeaffairs.gov.ng/gaidam-flags-off-construction-of-smart-modern-police-headquarters-in-mpape/) — confirms the construction project in Bwari Area Council; current opening status was not found.

The import runs from Flyway migration `V10__fct_public_facilities.sql` and is seeded by `SeedRunner`. No Super Admin review page is added.
