# RCA Score Calculator

Tools for **Response-Consistency-Across-endpoints (RCA)** screening in network meta-analysis (NMA), including macro-free Excel workbooks and a local-first web calculator.

**Online Calculator:** [**https://liuyanggggg.github.io/RCA-score-calculator/**](https://liuyanggggg.github.io/RCA-score-calculator/) · [Web Guide](website/README.md) · [Validation Report](website/TEST_REPORT.md)

![RCA Score Calculator — Visual Screening Summary](docs/screenshots/01-visualize-overview.png)

<details>
<summary><strong>More interface views (Data input, Direction matrix &amp; Sensitivity slope chart)</strong></summary>

<p><strong>Effect data &amp; 10 built-in published NMA examples</strong></p>
<p><img src="docs/screenshots/04-data-and-examples.png" alt="Effect data and examples" width="100%" /></p>

<p><strong>Side-by-side endpoint direction matrix (Point estimate vs. 95% CI)</strong></p>
<p><img src="docs/screenshots/02-direction-matrix.png" alt="Direction matrix" width="100%" /></p>

<p><strong>Coding-rule rank sensitivity slope chart</strong></p>
<p><img src="docs/screenshots/03-sensitivity-slope.png" alt="Sensitivity slope chart" width="100%" /></p>

</details>

## Method Summary

Each observed treatment–endpoint effect versus a common comparator is coded as `+1` (favorable), `0` (neutral or uncertain), or `−1` (unfavorable). Unreported endpoints remain blank (`NA`) and are never coded as `0`.

For eligible interventions (`k ≥ m ≥ 2` observed endpoints), three bounded scores are calculated over observed endpoints and standardized (`*`) to the full defined endpoint set:

| Score | Formula (unweighted) | Role in screening |
| :--- | :--- | :--- |
| `RCA_cob*` | `(N++ − N−−) × C(n,2) / M_t` | **Primary sort key** — balances concordant favorable (`++`) vs. unfavorable (`−−`) endpoint pairs |
| `RCA_scob*` | `(RCA_cob − N+/− − N0/−) × C(n,2) / M_t` | **First tie-breaker** — penalizes discordant (`+/−`) and neutral–unfavorable (`0/−`) trade-off pairs |
| `RCA_lite*` | `(Σ d_i) × n / k_t` | **Second tie-breaker** — summarizes net directional sign across endpoints |

Interventions are sorted descending by `RCA_cob*` → `RCA_scob*` → `RCA_lite*`, retaining exact ties.

## Repository Contents

| Path | Description |
| :--- | :--- |
| [`RCA_tool_Effect.xlsx`](RCA_tool_Effect.xlsx) | Macro-free Excel calculator using **point-estimate** coding relative to the statistical null |
| [`RCA_tool_95CI.xlsx`](RCA_tool_95CI.xlsx) | Macro-free Excel calculator using **95% interval-exclusion** coding (intervals crossing or touching the null are coded `0`) |
| [`Supporting_Information_S3_v2_10NMAs.xlsx`](Supporting_Information_S3_v2_10NMAs.xlsx) | Empirical dataset, scores, ranks, and sensitivity analyses across **10 published oncology NMAs** (117 regimens) |
| [`website/`](website/) | Local-first React + TypeScript web calculator (setup, Excel/JSON I/O, rule comparison, SVG/PNG visualization, pairwise audit) |

## Quick Start

### 1. Browser Calculator

Open [**https://liuyanggggg.github.io/RCA-score-calculator/**](https://liuyanggggg.github.io/RCA-score-calculator/) in any modern browser. All calculations run locally on your device without uploads or accounts.

To serve the prebuilt static site locally:

```bash
cd website
python3 -m http.server 8080 --directory dist
```

Then visit `http://127.0.0.1:8080` (or run `npm ci && npm run dev` inside `website/` for local development).

### 2. Excel Workbooks

1. **`1-Setup`** — specify the common comparator, minimum observed endpoints `m` (default `2`), endpoint directions/nulls (up to 20), and interventions (up to 50).
2. **`2-Input_NMA_Data`** — enter published effect estimates and 95% intervals; leave missing endpoints blank (`0` is treated as an observed numeric value, not missing).
3. **`3-Direction_Matrix`** & **`4-RCA_Results`** — inspect automatic `+1 / 0 / −1` codes, raw and standardized scores, eligibility status, and screening ranks.

Optional non-negative endpoint weights (`w_i ≥ 0`) can be enabled in Setup (`Apply weights? = Yes`; blank weights default to `1`; negative or non-numeric weights block scoring).

## Scope & Limitations

- **Screening summary only:** RCA is a transparent first-line screening aid, not a definitive benefit–risk utility or patient-level treatment recommendation.
- **Information loss:** Reducing effects to `+1 / 0 / −1` discards effect magnitude, interval width, and cross-outcome correlation.
- **Rule & coverage dependence:** Orders depend on the prespecified comparator, coding rule (report both point-estimate and 95% CI variants), and missing-data patterns; standardization cannot restore missing evidence.
- **Regression verification:** Both the Excel workbooks and web engine pass 32 unit/I/O checks and full regression verification across all 10 published NMA networks (434 endpoint cells, 230 eligible ranks; see [`website/TEST_REPORT.md`](website/TEST_REPORT.md)).

## Citation

> Liu Y, Song Y, Du Y, Qin C, Xu T. Response-consistency-across-endpoints (RCA) scores: a parsimonious screening summary for multi-outcome comparisons in network meta-analysis. *Medicine Advances* (2026).

## License

MIT — see [LICENSE](LICENSE).
