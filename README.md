# RCA Score Calculator

Response-Consistency-Across-endpoints (RCA) scoring tools for network meta-analysis (NMA), including macro-free Excel workbooks and a local-first browser calculator with interactive visualizations.

## Online calculator

**[Open the RCA Score Calculator website](https://liuyanggggg.github.io/RCA-score-calculator/)**

[Website source and documentation](website/) · [Production build](website/dist/) · [Run and deployment guide](website/README.md)

![RCA Score Calculator — Visual screening summary](docs/screenshots/01-visualize-overview.png)

### Interface highlights

| Multi-outcome direction matrix (`PE \| 95% CI`) | Coding-rule sensitivity slope chart |
| --- | --- |
| ![Direction matrix](docs/screenshots/02-direction-matrix.png) | ![Sensitivity slope chart](docs/screenshots/03-sensitivity-slope.png) |
| **Effect data & 10 published NMA examples** | **Excel-first reproducible export & SHA-256 digest** |
| ![Effect data and examples](docs/screenshots/04-data-and-examples.png) | ![Save and export](docs/screenshots/05-save-and-export.png) |

## Method overview

<p align="center">
  <img src="overview.png" width="420" alt="Multi-Outcome NMA Screening — Response-consistency-across-endpoints (RCA)" />
</p>

Each observed intervention–endpoint comparison relative to a common comparator is coded as:

| Code | Meaning |
|------|---------|
| `+1` | favorable |
| `0` | neutral or uncertain; missing endpoints remain blank (`NA`) and are never coded as `0` |
| `−1` | unfavorable |

Three bounded scores summarize each eligible intervention (`k ≥ m ≥ 2`):

| Score | Definition |
|-------|------------|
| `RCA_lite` | directional net score: weighted or unweighted sum of directions |
| `RCA_cob` | concordance balance: favorable concordant pairs (`++`) minus unfavorable concordant pairs (`−−`) |
| `RCA_scob` | strict concordance: `RCA_cob` minus discordant (`+/−`) and neutral-unfavorable (`0/−`) pairs |

Raw scores use observed endpoints only and are standardized (`RCA_lite*`, `RCA_cob*`, `RCA_scob*`) to the full defined endpoint or pair-weight scale. Eligible regimens are ordered descending by `RCA_cob*`, then `RCA_scob*`, then `RCA_lite*`. Exact ties share a competition rank.

## What is included

- **`RCA_tool_Effect.xlsx`** — point-estimate coding relative to the statistical null.
- **`RCA_tool_95CI.xlsx`** — 95% interval-exclusion coding; an interval including or touching the null is coded `0`.
- **`Supporting_Information_S3_v2_10NMAs.xlsx`** — published application data, scores, ranks and sensitivity analyses across 10 oncology NMAs (117 regimens).
- **`website/`** — complete source, locked dependencies, automated tests and production build of the browser calculator.

## Browser calculator

The website runs entirely in the browser without accounts, tracking, or server uploads:

- **Setup & Data:** configure 2–20 endpoints and up to 50 interventions, import `.xlsx` workbooks, or load any of the 10 published NMA networks from Supporting Information S3.
- **Results & Compare:** inspect raw and standardized scores under both coding rules side by side.
- **Visualize:** generate publication-ready standardized score profile plots, multi-outcome direction matrix heatmaps (`PE`, `95% CI`, or `PE | CI` split), and rank-sensitivity slope charts, with one-click **SVG** and **PNG** export.
- **Audit:** trace every endpoint code, pairwise contribution, weight denominator, and standardization factor for any regimen.
- **Save & export:** export 11-sheet results-and-audit **Excel (`.xlsx`)** workbooks, save/reload complete **JSON (`.rca.json`)** packages with canonical SHA-256 digests, or store analyses locally in the browser.

### Run from source

```bash
cd website
npm ci
npm run dev
```

### Serve the delivered production build

```bash
cd website
python3 -m http.server 8080 --directory dist
```

Open `http://127.0.0.1:8080`. The `website/dist/` directory can also be published directly on any static web host.

A GitHub Pages workflow is included at `.github/workflows/deploy.yml`. To use it, enable **GitHub Pages → Build and deployment → GitHub Actions** in the repository settings. The workflow builds and deploys `website/dist/` after pushes to `main`.

See [website/README.md](website/README.md) for full import formats, reproducibility, testing and deployment instructions.

## Excel quick start

No macros are required.

1. **`1-Setup`** — define the comparator, minimum observed endpoints `m` (default 2), up to 20 endpoints and up to 50 interventions.
2. **`2-Input_NMA_Data`** — enter the effect estimate and 95% interval for every available intervention–endpoint pair. Leave missing data blank.
3. **`3-Direction_Matrix`** — review the automatic `+1 / 0 / −1` coding.
4. **`4-RCA_Results`** — read `k_t`, `M_t`, raw and standardized scores, eligibility status and ranks.

Numeric zero is observed, not missing. Point estimates equal to the null are coded `0`. Interval limits must satisfy `LCI <= effect <= UCI`; nonzero directions require strict exclusion of the null. Coverage below `m`, invalid inputs and non-positive observed weight denominators block scores and ranks.

## Optional weights

Set **Apply weights?** to **Yes** only when author-specified endpoint weights are intended. Blank weights equal `1`. Weighted `RCA_lite` uses `w_i * d_i`; pairwise scores use `w_i * w_j`. Standardization uses total/observed weight denominators.

**Negative or non-numeric weights are invalid**, including when weighting is switched off, matching the latest revised manuscript and workbook validation.

## Verification

The website calculation engine is independent of the interface. Automated checks cover missing versus numeric zero, null-touching intervals, invalid and incomplete intervals, insufficient coverage, weights, standardization, exact ties, interactive visualization exports, and workbook/JSON round-trips.

Regression checks cover all 10 published networks, 117 regimens, 434 raw endpoint cells, both coding rules and 230 eligible published ranks. See [website/TEST_REPORT.md](website/TEST_REPORT.md) and [website/RULES_AND_CONFLICTS.md](website/RULES_AND_CONFLICTS.md) for details.

## Limitations

- RCA discards effect-size magnitude and interval width.
- Results depend on prespecified coding and coverage rules.
- Standardization cannot restore missing evidence.
- The calculators implement statistical-null coding, not separate clinical thresholds.
- RCA is a transparent screening summary, not a definitive benefit–risk assessment or patient-level treatment recommendation.

## Citation

> Liu Y, Song Y, Du Y, Qin C, Xu T. Response-consistency-across-endpoints (RCA) scores: a parsimonious screening summary for multi-outcome comparisons in network meta-analysis. *Medicine Advances* (in press, 2026).

If you use the tools, please also cite this repository and its release version.

## License

MIT — see [LICENSE](LICENSE).
