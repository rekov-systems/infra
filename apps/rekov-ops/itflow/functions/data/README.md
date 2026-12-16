# Colombia DIVIPOLA municipality catalog

`colombia_divipola_municipalities.csv` is a local reference catalog for validating Colombian municipality codes in customer and supplier fiscal-profile forms. It does not connect to DIAN and does not determine tax obligations or validate fiscal documents.

- Source: DANE, *Codificación de la División Político Administrativa de Colombia (DIVIPOLA), Municipios*, October 2026 edition.
- Official download: https://geoportal.dane.gov.co/descargas/divipola/DIVIPOLA_Municipios.xlsx
- Retrieved: 2026-12-16.
- Included fields: municipality code/name, department code/name, and DANE area type. Coordinates and other unrelated workbook data are intentionally omitted.
- Refresh this file from a current official DANE edition when the catalog is updated; review code changes before deploying.

## ISO 4217 currency minor units for external fiscal records

`iso4217_minor_units.json` is a versioned snapshot of current currency and fund codes with defined minor-unit precision. It is used only by the manual external-fiscal-document registry; it does not determine tax rules, convert currencies, or provide accounting advice.

- Source: SIX Financial Information, the ISO 4217 Maintenance Agency, [List One XML](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml).
- Published: 2026-09-17; retrieved: 2026-12-16.
- Included fields: alphabetic code and minor-unit digits. Entries with no defined minor unit are omitted and cannot be selected for new external-document records.
- Refresh from SIX List One when released; preserve old records, review currency code changes, and run the external fiscal document checks before deployment. Historical currencies already stored can still be edited without rewriting their prior amount values.
- The quote, contract, internal invoice, payment, ledger, and tax-calculation models still use their existing precision. This snapshot does not make those other workflows internationally complete.
