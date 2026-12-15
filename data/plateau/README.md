# Plateau State Police facilities

The supplied workbook contributes 85 coordinate records to the platform: two Area Command points, 11 divisional headquarters, 52 police stations, 17 police posts, and three other facility records. All 85 now have a station/map record linked to the Plateau organization tree. Source IDs and original descriptions are retained in `plateau_facilities_staging.csv` and the database provenance table.

All points are visible on the map as unverified locations. The workbook and its source directory state that these pins have not been checked; they are not field-surveyed coordinates. Imported Plateau points are excluded from dispatch recommendations until GPS verification. Existing Plateau facilities remain marked unverified in the station list.

## Hierarchy and provisional groupings

The hierarchy includes Zone 4, Plateau State Police Command, four Area Commands, and the 28 divisions listed in the Plateau Command public release. The directory's clear divisional-headquarters records use the matching division nodes. The `D Division Marit` directory entry is included as a division under Bukuru, marked by its directory wording; confirm it against the current command establishment.

For records with no division in the source, the import uses two inactive placeholder divisions: one under Jos Metro and one under Bukuru. The hierarchy labels these as provisional groupings. They preserve every station point without claiming a reporting division that the source does not identify. The two Area Command records point to Area Command nodes already present in the hierarchy.

The workbook has 16 of Plateau's 17 LGAs and omits Langtang North. It also flags seven close-pin pairs covering 11 unique records. Those records are included on the map because the full directory was requested; their source IDs and duplicate warnings remain visible as data labels. Do not treat close pins as confirmed duplicates.

## Sources and scope

- NPF Zone 4 page (Plateau is under Zone 4, HQ Makurdi): https://www.police.gov.ng/home/zone/4
- Plateau Command division groupings, from a release attributed to the Plateau PPRO (2023): https://swiftreporters.com/police-commissioner-releases-police-emergency-contact-numbers-in-plateau-state/
- Public facility directory used by the workbook; identifies entries as unchecked: https://findr.ng/police-stations/plateau
- Additional directory for divisional headquarters and addresses: https://ossin.ng/ad/plateau/govt-private-services/nigeria-police-force-police-station-in-plateau/
- Independent Plateau command/division address list: https://www.nigeriagalleria.com/Nigeria/States_Nigeria/Plateau/Police-Stations-In-Plateau-State.html

This is a complete import of the provided dataset, not a certified current register of active NPF facilities. Confirm the present establishment and field GPS before treating these coordinates as verified operational locations.
