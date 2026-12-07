import { useMemo, useRef, useState } from 'react';
import type { Analysis, AnalysisResult, CodingRule, Direction, InterventionResult } from '../engine/types.ts';
import { downloadBlob, safeFilename } from '../io/download.ts';

interface VisualizePanelProps {
  analysis: Analysis;
  result: AnalysisResult;
  onAudit: (id: string, rule: CodingRule) => void;
}

type MatrixMode = 'single' | 'dual';
type OrderMode = 'rank' | 'source';

function fmtScore(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  if (Object.is(value, -0) || Math.abs(value) < 1e-12) return '0';
  const rounded = Number(value.toFixed(2));
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function dirText(value: Direction | null): string {
  return value === null ? 'NA' : value > 0 ? '+1' : value < 0 ? '−1' : '0';
}

function dirColors(value: Direction | null): { fill: string; stroke: string; text: string; dashed?: boolean } {
  if (value === 1) return { fill: '#138068', stroke: '#0f6a56', text: '#ffffff' };
  if (value === -1) return { fill: '#c2434e', stroke: '#a5353f', text: '#ffffff' };
  if (value === 0) return { fill: '#e3eaed', stroke: '#bdccd2', text: '#354b53' };
  return { fill: '#ffffff', stroke: '#9aaab0', text: '#64777e', dashed: true };
}

function truncateLabel(text: string, maxChars: number): string {
  const clean = text.trim() || '(unnamed)';
  return clean.length <= maxChars ? clean : `${clean.slice(0, maxChars - 1)}…`;
}

function serializeSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
}

async function exportSvgAsPng(svg: SVGSVGElement, filename: string, scale = 3): Promise<void> {
  const markup = serializeSvg(svg);
  const viewBox = svg.viewBox.baseVal;
  const width = viewBox && viewBox.width > 0 ? viewBox.width : svg.clientWidth || 960;
  const height = viewBox && viewBox.height > 0 ? viewBox.height : svg.clientHeight || 540;

  const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize SVG figure.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))), 'image/png');
    });
    downloadBlob(pngBlob, filename, 'image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function orderResults(items: InterventionResult[], mode: OrderMode): InterventionResult[] {
  if (mode === 'source') return [...items].sort((a, b) => a.sourceIndex - b.sourceIndex);
  return [...items].sort((a, b) => {
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank || a.sourceIndex - b.sourceIndex;
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    return a.sourceIndex - b.sourceIndex;
  });
}

export function VisualizePanel({ analysis, result, onAudit }: VisualizePanelProps) {
  const [rule, setRule] = useState<CodingRule>('point');
  const [matrixMode, setMatrixMode] = useState<MatrixMode>('single');
  const [orderMode, setOrderMode] = useState<OrderMode>('rank');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const profileSvgRef = useRef<SVGSVGElement>(null);
  const matrixSvgRef = useRef<SVGSVGElement>(null);
  const slopeSvgRef = useRef<SVGSVGElement>(null);

  const activeRule = result[rule];
  const orderedRows = useMemo(() => orderResults(activeRule.results, orderMode), [activeRule.results, orderMode]);
  const eligibleRows = useMemo(() => orderedRows.filter((row) => row.status === 'Ready' && row.scores !== null), [orderedRows]);

  const summaryStats = useMemo(() => {
    const concordantPos = eligibleRows.filter((r) => (r.scores?.cobStd ?? 0) > 0 && (r.scores?.scobStd ?? 0) > 0).length;
    const tradeOffs = eligibleRows.filter((r) => (r.scores?.cobStd ?? 0) >= 0 && (r.scores?.scobStd ?? 0) < (r.scores?.cobStd ?? 0)).length;
    const bothEligible = analysis.interventions.filter((_, idx) => result.point.results[idx]?.rank !== null && result.interval.results[idx]?.rank !== null);
    const rankShifted = bothEligible.filter((_, idx) => {
      const p = result.point.results.find((r) => r.id === bothEligible[idx].id);
      const c = result.interval.results.find((r) => r.id === bothEligible[idx].id);
      return p && c && p.rank !== c.rank;
    }).length;
    const topRank = activeRule.sortedEligible.filter((r) => r.rank === 1).map((r) => r.name);
    return { concordantPos, tradeOffs, rankShifted, bothCount: bothEligible.length, topRank };
  }, [analysis.interventions, activeRule.sortedEligible, eligibleRows, result.interval.results, result.point.results]);

  const baseSlug = safeFilename(analysis.name);

  // --- Figure 1: Standardized RCA Score Profile geometry ---
  const maxNameLen = Math.max(12, ...analysis.interventions.map((i) => i.name.length));
  const labelColW = Math.min(255, Math.max(175, maxNameLen * 7.2 + 54));
  const pairTrackW = 340;
  const liteTrackW = 190;
  const profileW = labelColW + pairTrackW + liteTrackW + 110;
  const profileHeaderH = 78;
  const profileRowH = 46;
  const profileFooterH = 34;
  const profileH = profileHeaderH + Math.max(1, eligibleRows.length) * profileRowH + profileFooterH;

  const pairBound = useMemo(() => {
    const theoreticalT = eligibleRows[0]?.totalPairWeight ?? Math.max(1, (analysis.endpoints.length * (analysis.endpoints.length - 1)) / 2);
    const observedMax = eligibleRows.reduce((m, r) => Math.max(m, Math.abs(r.scores?.cobStd ?? 0), Math.abs(r.scores?.scobStd ?? 0)), 0);
    return Math.max(1, theoreticalT, observedMax);
  }, [analysis.endpoints.length, eligibleRows]);

  const liteBound = useMemo(() => {
    const theoreticalW = eligibleRows[0]?.totalWeight ?? Math.max(2, analysis.endpoints.length);
    const observedMax = eligibleRows.reduce((m, r) => Math.max(m, Math.abs(r.scores?.liteStd ?? 0)), 0);
    return Math.max(1, theoreticalW, observedMax);
  }, [analysis.endpoints.length, eligibleRows]);

  const pairX0 = labelColW + 24;
  const pairZeroX = pairX0 + pairTrackW / 2;
  const liteX0 = pairX0 + pairTrackW + 46;
  const liteZeroX = liteX0 + liteTrackW / 2;

  // --- Figure 2: Direction Matrix Heatmap geometry ---
  const cellW = matrixMode === 'dual' ? 92 : 76;
  const cellGap = 6;
  const matrixRowH = 38;
  const matrixStubW = labelColW;
  const summaryColsW = 154;
  const matrixHeaderH = 82;
  const matrixFooterH = 36;
  const matrixColsW = analysis.endpoints.length * (cellW + cellGap);
  const matrixW = Math.max(680, matrixStubW + matrixColsW + summaryColsW + 28);
  const matrixH = matrixHeaderH + Math.max(1, orderedRows.length) * matrixRowH + matrixFooterH;

  // --- Figure 3: Coding-Rule Sensitivity Slope Chart geometry ---
  const slopePairs = useMemo(() => {
    const peEligible = result.point.sortedEligible;
    const ciEligible = result.interval.sortedEligible;
    const ids = new Set([...peEligible.map((r) => r.id), ...ciEligible.map((r) => r.id)]);
    return [...ids].map((id) => {
      const pe = result.point.results.find((r) => r.id === id)!;
      const ci = result.interval.results.find((r) => r.id === id)!;
      const peIdx = peEligible.findIndex((r) => r.id === id);
      const ciIdx = ciEligible.findIndex((r) => r.id === id);
      return { id, name: pe.name || '(unnamed)', pe, ci, peIdx, ciIdx };
    });
  }, [result.interval.results, result.interval.sortedEligible, result.point.results, result.point.sortedEligible]);

  const maxSlopeRows = Math.max(result.point.sortedEligible.length, result.interval.sortedEligible.length, 1);
  const slopeSideW = Math.min(305, Math.max(225, maxNameLen * 7.4 + 86));
  const slopeBridgeW = 310;
  const slopeW = slopeSideW * 2 + slopeBridgeW + 48;
  const slopeHeaderH = 74;
  const slopeRowH = 42;
  const slopeH = slopeHeaderH + maxSlopeRows * slopeRowH + 34;

  return (
    <section aria-label="Visual screening summary">
      <div className="section-heading">
        <div>
          <p className="eyebrow">05 · Visual summary</p>
          <h2>Visualize</h2>
          <p>Publication-ready standardized score profiles, endpoint direction matrices and coding-rule sensitivity plots.</p>
        </div>
        <div className="viz-top-controls">
          <div className="segmented" role="tablist" aria-label="Visualization coding rule">
            <button type="button" className={rule === 'point' ? 'active' : ''} onClick={() => setRule('point')}>Point-estimate coding</button>
            <button type="button" className={rule === 'interval' ? 'active' : ''} onClick={() => setRule('interval')}>95% interval-exclusion coding</button>
          </div>
          <div className="segmented" role="group" aria-label="Row ordering">
            <button type="button" className={orderMode === 'rank' ? 'active' : ''} onClick={() => setOrderMode('rank')}>By rank</button>
            <button type="button" className={orderMode === 'source' ? 'active' : ''} onClick={() => setOrderMode('source')}>Input order</button>
          </div>
        </div>
      </div>

      <div className="metric-grid viz-kpis">
        <div>
          <span>Top-ranked under {rule === 'point' ? 'point estimate' : '95% CI'}</span>
          <strong className="viz-kpi-name">{summaryStats.topRank.length ? summaryStats.topRank.join(', ') : '—'}</strong>
          <small>{eligibleRows.length} of {analysis.interventions.length} regimens eligible (k ≥ {analysis.minimumEndpoints})</small>
        </div>
        <div>
          <span>Consistent positive profiles</span>
          <strong>{summaryStats.concordantPos}</strong>
          <small>Both cob* &gt; 0 and scob* &gt; 0</small>
        </div>
        <div>
          <span>Cross-endpoint trade-offs</span>
          <strong>{summaryStats.tradeOffs}</strong>
          <small>cob* ≥ 0 reduced by +/− or 0/− penalties</small>
        </div>
        <div>
          <span>Rule-sensitive ranks</span>
          <strong>{summaryStats.rankShifted} / {summaryStats.bothCount}</strong>
          <small>Rank differs between PE and 95% CI rules</small>
        </div>
      </div>

      {/* CARD 1: Standardized RCA Score Profile */}
      <div className="card viz-card">
        <div className="card-heading">
          <div>
            <h3>1 · Standardized RCA score profile <span>{activeRule.label}</span></h3>
            <p>Divergence between <code>RCA_cob*</code> and <code>RCA_scob*</code> highlights regimens with discordant unfavorable endpoints despite favorable pairs.</p>
          </div>
          <div className="viz-export-actions">
            <button
              type="button"
              className="ghost"
              disabled={!eligibleRows.length}
              onClick={() => profileSvgRef.current && downloadBlob(serializeSvg(profileSvgRef.current), `${baseSlug}-score-profile-${rule}.svg`, 'image/svg+xml;charset=utf-8')}
            >
              Export SVG
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!eligibleRows.length}
              onClick={() => profileSvgRef.current && void exportSvgAsPng(profileSvgRef.current, `${baseSlug}-score-profile-${rule}.png`)}
            >
              Export PNG
            </button>
          </div>
        </div>

        {eligibleRows.length > 0 ? (
          <div className="viz-scroll">
            <svg
              ref={profileSvgRef}
              className="viz-svg"
              viewBox={`0 0 ${profileW} ${profileH}`}
              role="img"
              aria-label={`Standardized RCA score profile under ${activeRule.label}`}
            >
              <rect x="0" y="0" width={profileW} height={profileH} fill="#ffffff" />
              <g fontFamily='Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif'>
                {/* Legend & panel titles */}
                <text x="16" y="24" fontSize="13" fontWeight="700" fill="#172d35">
                  {analysis.name} · Standardized Screening Profile ({rule === 'point' ? 'Point-estimate rule' : '95% CI exclusion rule'})
                </text>
                <g transform="translate(16, 36)" fontSize="11" fill="#52676e">
                  <rect x="0" y="-8" width="12" height="8" rx="2" fill="#087b78" />
                  <text x="17" y="-1" fontWeight="600" fill="#172d35">RCA_cob* (concordant balance)</text>
                  <rect x="206" y="-8" width="12" height="8" rx="2" fill="#2d6da3" />
                  <text x="223" y="-1" fontWeight="600" fill="#172d35">RCA_scob* ≥ 0</text>
                  <rect x="322" y="-8" width="12" height="8" rx="2" fill="#d4742c" />
                  <text x="339" y="-1" fontWeight="600" fill="#172d35">RCA_scob* &lt; 0 (trade-off / harm)</text>
                  <rect x="536" y="-8" width="12" height="8" rx="2" fill="#4f6d7a" />
                  <text x="553" y="-1" fontWeight="600" fill="#172d35">RCA_lite* (net direction)</text>
                </g>

                {/* Column headers */}
                <line x1="12" y1={profileHeaderH - 18} x2={profileW - 12} y2={profileHeaderH - 18} stroke="#dce4e6" strokeWidth="1" />
                <text x="16" y={profileHeaderH - 4} fontSize="11" fontWeight="700" fill="#53686e">Rank · Intervention (k/n)</text>
                <text x={pairZeroX} y={profileHeaderH - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#53686e">
                  Pairwise consistency: cob* &amp; scob* [−{Number(pairBound.toFixed(1))}, +{Number(pairBound.toFixed(1))}]
                </text>
                <text x={liteZeroX} y={profileHeaderH - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#53686e">
                  Net direction: lite* [−{Number(liteBound.toFixed(1))}, +{Number(liteBound.toFixed(1))}]
                </text>

                {/* Gridlines */}
                {[-1, -0.5, 0, 0.5, 1].map((frac) => {
                  const gx = pairZeroX + frac * (pairTrackW / 2);
                  return (
                    <line
                      key={`pg-${frac}`}
                      x1={gx}
                      y1={profileHeaderH + 4}
                      x2={gx}
                      y2={profileH - profileFooterH}
                      stroke={frac === 0 ? '#7f939a' : '#edf2f4'}
                      strokeWidth={frac === 0 ? 1.3 : 1}
                      strokeDasharray={frac === 0 ? undefined : '3,3'}
                    />
                  );
                })}
                {[-1, 0, 1].map((frac) => {
                  const gx = liteZeroX + frac * (liteTrackW / 2);
                  return (
                    <line
                      key={`lg-${frac}`}
                      x1={gx}
                      y1={profileHeaderH + 4}
                      x2={gx}
                      y2={profileH - profileFooterH}
                      stroke={frac === 0 ? '#7f939a' : '#edf2f4'}
                      strokeWidth={frac === 0 ? 1.3 : 1}
                      strokeDasharray={frac === 0 ? undefined : '3,3'}
                    />
                  );
                })}

                {/* Rows */}
                {eligibleRows.map((row, idx) => {
                  const ry = profileHeaderH + idx * profileRowH;
                  const cob = row.scores?.cobStd ?? 0;
                  const scob = row.scores?.scobStd ?? 0;
                  const lite = row.scores?.liteStd ?? 0;

                  const cobW = (Math.abs(cob) / pairBound) * (pairTrackW / 2);
                  const scobW = (Math.abs(scob) / pairBound) * (pairTrackW / 2);
                  const liteW = (Math.abs(lite) / liteBound) * (liteTrackW / 2);

                  const cobX = cob >= 0 ? pairZeroX : pairZeroX - cobW;
                  const scobX = scob >= 0 ? pairZeroX : pairZeroX - scobW;
                  const liteX = lite >= 0 ? liteZeroX : liteZeroX - liteW;

                  const cobColor = cob > 0 ? '#087b78' : cob < 0 ? '#c2434e' : '#8a9ba1';
                  const scobColor = scob > 0 ? '#2d6da3' : scob < 0 ? (cob >= 0 ? '#d4742c' : '#d66871') : '#8a9ba1';
                  const liteColor = lite > 0 ? '#4f6d7a' : lite < 0 ? '#a95159' : '#8a9ba1';
                  const isHovered = hoveredId === row.id;

                  return (
                    <g
                      key={row.id}
                      className="viz-interactive-row"
                      onMouseEnter={() => setHoveredId(row.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() => onAudit(row.id, rule)}
                      style={{ cursor: 'pointer' }}
                    >
                      <title>{`${row.name} — Rank ${row.rank}: cob* ${fmtScore(cob)}, scob* ${fmtScore(scob)}, lite* ${fmtScore(lite)} (click to audit)`}</title>
                      <rect
                        x="10"
                        y={ry + 2}
                        width={profileW - 20}
                        height={profileRowH - 4}
                        rx="6"
                        fill={isHovered ? '#eef6f5' : idx % 2 === 1 ? '#fafcfc' : 'transparent'}
                      />
                      {/* Rank pill */}
                      <rect x="16" y={ry + 11} width="28" height="22" rx="11" fill="#e7f2f0" />
                      <text x="30" y={ry + 26} textAnchor="middle" fontSize="11" fontWeight="700" fill="#075e5d">
                        #{row.rank}
                      </text>
                      <text x="52" y={ry + 21} fontSize="12" fontWeight="650" fill="#172d35">
                        {truncateLabel(row.name, 26)}
                      </text>
                      <text x="52" y={ry + 35} fontSize="10" fill="#687c83">
                        k = {row.k}/{analysis.endpoints.length} · M = {row.pairs}
                      </text>

                      {/* cob* bar (upper) */}
                      <rect x={cobX} y={ry + 9} width={Math.max(cobW, 2)} height="11" rx="3" fill={cobColor} />
                      <text
                        x={cob >= 0 ? cobX + Math.max(cobW, 2) + 5 : cobX - 5}
                        y={ry + 18}
                        textAnchor={cob >= 0 ? 'start' : 'end'}
                        fontSize="10.5"
                        fontWeight="700"
                        fill={cobColor}
                      >
                        {fmtScore(cob)}
                      </text>

                      {/* scob* bar (lower) */}
                      <rect x={scobX} y={ry + 24} width={Math.max(scobW, 2)} height="11" rx="3" fill={scobColor} />
                      <text
                        x={scob >= 0 ? scobX + Math.max(scobW, 2) + 5 : scobX - 5}
                        y={ry + 33}
                        textAnchor={scob >= 0 ? 'start' : 'end'}
                        fontSize="10.5"
                        fontWeight="650"
                        fill={scobColor}
                      >
                        {fmtScore(scob)}
                      </text>

                      {/* lite* bar */}
                      <rect x={liteX} y={ry + 15} width={Math.max(liteW, 2)} height="14" rx="3" fill={liteColor} />
                      <text
                        x={lite >= 0 ? liteX + Math.max(liteW, 2) + 5 : liteX - 5}
                        y={ry + 26}
                        textAnchor={lite >= 0 ? 'start' : 'end'}
                        fontSize="10.5"
                        fontWeight="650"
                        fill={liteColor}
                      >
                        {fmtScore(lite)}
                      </text>
                    </g>
                  );
                })}

                {/* Footer caption */}
                <text x="16" y={profileH - 11} fontSize="10" fill="#6a7d84">
                  Comparator: {analysis.comparator || 'Not set'} · Sorted descending by cob* → scob* → lite* · Click any row to open its full calculation audit.
                </text>
              </g>
            </svg>
          </div>
        ) : (
          <p className="empty-state">No eligible interventions yet. Set a comparator and supply at least {analysis.minimumEndpoints} valid endpoints per regimen.</p>
        )}
      </div>

      {/* CARD 2: Direction Matrix Heatmap */}
      <div className="card viz-card">
        <div className="card-heading">
          <div>
            <h3>2 · Multi-outcome direction matrix <span>{matrixMode === 'dual' ? 'Point estimate | 95% CI' : activeRule.label}</span></h3>
            <p>Color-coded endpoint directions across all interventions. Missing cells remain blank (<code>NA</code>) and are never imputed as zero.</p>
          </div>
          <div className="viz-export-actions">
            <div className="segmented compact-segmented" role="group" aria-label="Matrix display mode">
              <button type="button" className={matrixMode === 'single' ? 'active' : ''} onClick={() => setMatrixMode('single')}>Selected rule</button>
              <button type="button" className={matrixMode === 'dual' ? 'active' : ''} onClick={() => setMatrixMode('dual')}>PE | CI split</button>
            </div>
            <button
              type="button"
              className="ghost"
              onClick={() => matrixSvgRef.current && downloadBlob(serializeSvg(matrixSvgRef.current), `${baseSlug}-direction-matrix-${matrixMode === 'dual' ? 'dual' : rule}.svg`, 'image/svg+xml;charset=utf-8')}
            >
              Export SVG
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => matrixSvgRef.current && void exportSvgAsPng(matrixSvgRef.current, `${baseSlug}-direction-matrix-${matrixMode === 'dual' ? 'dual' : rule}.png`)}
            >
              Export PNG
            </button>
          </div>
        </div>

        <div className="viz-scroll">
          <svg
            ref={matrixSvgRef}
            className="viz-svg"
            viewBox={`0 0 ${matrixW} ${matrixH}`}
            role="img"
            aria-label="Multi-outcome direction matrix heatmap"
          >
            <rect x="0" y="0" width={matrixW} height={matrixH} fill="#ffffff" />
            <g fontFamily='Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif'>
              <text x="16" y="24" fontSize="13" fontWeight="700" fill="#172d35">
                {analysis.name} · Endpoint Direction Matrix ({matrixMode === 'dual' ? 'Left: Point estimate | Right: 95% CI' : activeRule.label})
              </text>
              {/* Legend */}
              <g transform="translate(16, 40)" fontSize="10.5" fontWeight="600">
                <rect x="0" y="-9" width="12" height="10" rx="2.5" fill="#138068" />
                <text x="16" y="0" fill="#138068">+1 Favorable</text>
                <rect x="102" y="-9" width="12" height="10" rx="2.5" fill="#e3eaed" stroke="#bdccd2" />
                <text x="118" y="0" fill="#41575f">0 Neutral / uncertain</text>
                <rect x="245" y="-9" width="12" height="10" rx="2.5" fill="#c2434e" />
                <text x="261" y="0" fill="#c2434e">−1 Unfavorable</text>
                <rect x="358" y="-9" width="12" height="10" rx="2.5" fill="#ffffff" stroke="#9aaab0" strokeDasharray="2.5,2" />
                <text x="374" y="0" fill="#64777e">NA Missing (excluded)</text>
              </g>

              {/* Column headers */}
              <text x="16" y={matrixHeaderH - 10} fontSize="11" fontWeight="700" fill="#53686e">Intervention</text>
              {analysis.endpoints.map((ep, epIdx) => {
                const cx = matrixStubW + epIdx * (cellW + cellGap) + cellW / 2;
                return (
                  <g key={ep.id}>
                    <text x={cx} y={matrixHeaderH - 22} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#172d35">
                      {truncateLabel(ep.name, 12)}
                    </text>
                    <text x={cx} y={matrixHeaderH - 8} textAnchor="middle" fontSize="9.5" fill="#667a81">
                      {ep.favorable === 'Lower' ? '↓' : '↑'} null {ep.nullValue}{analysis.applyWeights ? ` · w=${ep.weight || '1'}` : ''}
                    </text>
                  </g>
                );
              })}
              <text x={matrixStubW + matrixColsW + 30} y={matrixHeaderH - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#53686e">k / n</text>
              <text x={matrixStubW + matrixColsW + 84} y={matrixHeaderH - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#53686e">cob*</text>
              <text x={matrixStubW + matrixColsW + 134} y={matrixHeaderH - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#53686e">Rank</text>

              {/* Rows */}
              {orderedRows.map((row, rowIdx) => {
                const ry = matrixHeaderH + rowIdx * matrixRowH;
                const peRow = result.point.results[row.sourceIndex];
                const ciRow = result.interval.results[row.sourceIndex];
                const rawIntervention = analysis.interventions[row.sourceIndex];

                return (
                  <g key={row.id} opacity={row.status === 'Ready' ? 1 : 0.66}>
                    <rect
                      x="10"
                      y={ry + 2}
                      width={matrixW - 20}
                      height={matrixRowH - 4}
                      rx="5"
                      fill={rowIdx % 2 === 1 ? '#f9fbfc' : 'transparent'}
                    />
                    <text x="16" y={ry + 23} fontSize="11.5" fontWeight="650" fill="#172d35">
                      {truncateLabel(row.name, 29)}
                    </text>

                    {analysis.endpoints.map((ep, epIdx) => {
                      const x = matrixStubW + epIdx * (cellW + cellGap);
                      const y = ry + 5;
                      const h = matrixRowH - 10;
                      const raw = rawIntervention?.values[epIdx];
                      const rawDesc = raw?.effect ? `${raw.effect}${raw.lci || raw.uci ? ` (${raw.lci} to ${raw.uci})` : ''}` : 'missing';

                      if (matrixMode === 'single') {
                        const cell = row.cells[epIdx];
                        const col = dirColors(cell?.direction ?? null);
                        return (
                          <g key={ep.id}>
                            <title>{`${row.name} · ${ep.name}: ${rawDesc} → ${dirText(cell?.direction ?? null)} (${cell?.reason ?? ''})`}</title>
                            <rect
                              x={x}
                              y={y}
                              width={cellW}
                              height={h}
                              rx="5"
                              fill={col.fill}
                              stroke={col.stroke}
                              strokeWidth="1"
                              strokeDasharray={col.dashed ? '3.5,2.5' : undefined}
                            />
                            <text x={x + cellW / 2} y={y + h / 2 + 4} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={col.text}>
                              {dirText(cell?.direction ?? null)}
                            </text>
                          </g>
                        );
                      }

                      const halfW = (cellW - 3) / 2;
                      const peCol = dirColors(peRow?.cells[epIdx]?.direction ?? null);
                      const ciCol = dirColors(ciRow?.cells[epIdx]?.direction ?? null);
                      return (
                        <g key={ep.id}>
                          <title>{`${row.name} · ${ep.name}: ${rawDesc} | PE ${dirText(peRow?.cells[epIdx]?.direction ?? null)} · CI ${dirText(ciRow?.cells[epIdx]?.direction ?? null)}`}</title>
                          <rect
                            x={x}
                            y={y}
                            width={halfW}
                            height={h}
                            rx="4"
                            fill={peCol.fill}
                            stroke={peCol.stroke}
                            strokeWidth="1"
                            strokeDasharray={peCol.dashed ? '3,2' : undefined}
                          />
                          <text x={x + halfW / 2} y={y + h / 2 + 4} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={peCol.text}>
                            {dirText(peRow?.cells[epIdx]?.direction ?? null)}
                          </text>
                          <rect
                            x={x + halfW + 3}
                            y={y}
                            width={halfW}
                            height={h}
                            rx="4"
                            fill={ciCol.fill}
                            stroke={ciCol.stroke}
                            strokeWidth="1"
                            strokeDasharray={ciCol.dashed ? '3,2' : undefined}
                          />
                          <text x={x + halfW + 3 + halfW / 2} y={y + h / 2 + 4} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={ciCol.text}>
                            {dirText(ciRow?.cells[epIdx]?.direction ?? null)}
                          </text>
                        </g>
                      );
                    })}

                    <text x={matrixStubW + matrixColsW + 30} y={ry + 23} textAnchor="middle" fontSize="11" fill="#52676e">
                      {row.k}/{analysis.endpoints.length}
                    </text>
                    <text x={matrixStubW + matrixColsW + 84} y={ry + 23} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#075e5d">
                      {fmtScore(row.scores?.cobStd)}
                    </text>
                    <text x={matrixStubW + matrixColsW + 134} y={ry + 23} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#172d35">
                      {row.rank !== null ? `#${row.rank}` : '—'}
                    </text>
                  </g>
                );
              })}

              <text x="16" y={matrixH - 11} fontSize="10" fill="#6a7d84">
                Comparator: {analysis.comparator || 'Not set'} · Minimum coverage m = {analysis.minimumEndpoints} · Hover any cell to inspect raw effect and coding reason.
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* CARD 3: Coding-Rule Sensitivity Slope Chart */}
      <div className="card viz-card">
        <div className="card-heading">
          <div>
            <h3>3 · Coding-rule sensitivity slope chart <span>Point estimate → 95% interval exclusion</span></h3>
            <p>Visualizes rank stability when uncertainty intervals crossing or touching the null are recoded to 0.</p>
          </div>
          <div className="viz-export-actions">
            <button
              type="button"
              className="ghost"
              disabled={!slopePairs.length}
              onClick={() => slopeSvgRef.current && downloadBlob(serializeSvg(slopeSvgRef.current), `${baseSlug}-sensitivity-slope.svg`, 'image/svg+xml;charset=utf-8')}
            >
              Export SVG
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!slopePairs.length}
              onClick={() => slopeSvgRef.current && void exportSvgAsPng(slopeSvgRef.current, `${baseSlug}-sensitivity-slope.png`)}
            >
              Export PNG
            </button>
          </div>
        </div>

        {slopePairs.length > 0 ? (
          <div className="viz-scroll">
            <svg
              ref={slopeSvgRef}
              className="viz-svg"
              viewBox={`0 0 ${slopeW} ${slopeH}`}
              role="img"
              aria-label="Coding-rule sensitivity slope chart comparing point-estimate and 95% interval-exclusion ranks"
            >
              <rect x="0" y="0" width={slopeW} height={slopeH} fill="#ffffff" />
              <g fontFamily='Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif'>
                <text x="16" y="24" fontSize="13" fontWeight="700" fill="#172d35">
                  {analysis.name} · Rank Sensitivity Across Coding Rules
                </text>
                <g transform="translate(16, 40)" fontSize="10.5" fontWeight="600">
                  <line x1="0" y1="-4" x2="18" y2="-4" stroke="#087b78" strokeWidth="2.6" />
                  <text x="24" y="0" fill="#087b78">Unchanged rank (Δ = 0)</text>
                  <line x1="168" y1="-4" x2="186" y2="-4" stroke="#167c5c" strokeWidth="2.6" />
                  <text x="192" y="0" fill="#167c5c">Higher rank under 95% CI (Δ &lt; 0)</text>
                  <line x1="392" y1="-4" x2="410" y2="-4" stroke="#c86428" strokeWidth="2.6" />
                  <text x="416" y="0" fill="#c86428">Lower rank under 95% CI (Δ &gt; 0)</text>
                </g>

                {/* Left & Right Axis Headers */}
                <text x={slopeSideW + 16} y={slopeHeaderH - 10} textAnchor="end" fontSize="11.5" fontWeight="700" fill="#075e5d">
                  Point-estimate coding (Rank · cob*)
                </text>
                <text x={slopeSideW + slopeBridgeW + 32} y={slopeHeaderH - 10} textAnchor="start" fontSize="11.5" fontWeight="700" fill="#075e5d">
                  95% CI exclusion coding (cob* · Rank)
                </text>

                {/* Vertical axis rails */}
                <line
                  x1={slopeSideW + 24}
                  y1={slopeHeaderH + 4}
                  x2={slopeSideW + 24}
                  y2={slopeH - 28}
                  stroke="#cfe0e3"
                  strokeWidth="1.5"
                />
                <line
                  x1={slopeSideW + slopeBridgeW + 24}
                  y1={slopeHeaderH + 4}
                  x2={slopeSideW + slopeBridgeW + 24}
                  y2={slopeH - 28}
                  stroke="#cfe0e3"
                  strokeWidth="1.5"
                />

                {/* Connecting Bezier curves */}
                {slopePairs.map((item) => {
                  if (item.peIdx < 0 || item.ciIdx < 0) return null;
                  const x1 = slopeSideW + 24;
                  const y1 = slopeHeaderH + item.peIdx * slopeRowH + slopeRowH / 2;
                  const x2 = slopeSideW + slopeBridgeW + 24;
                  const y2 = slopeHeaderH + item.ciIdx * slopeRowH + slopeRowH / 2;
                  const delta = (item.ci.rank ?? 0) - (item.pe.rank ?? 0);
                  const stroke = delta === 0 ? '#087b78' : delta < 0 ? '#167c5c' : '#c86428';
                  const active = hoveredId === null || hoveredId === item.id;
                  const cx1 = x1 + slopeBridgeW * 0.42;
                  const cx2 = x2 - slopeBridgeW * 0.42;
                  const midX = (x1 + x2) / 2;
                  const midY = (y1 + y2) / 2;

                  return (
                    <g
                      key={`curve-${item.id}`}
                      opacity={active ? 0.95 : 0.22}
                      onMouseEnter={() => setHoveredId(item.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      <title>{`${item.name}: PE #${item.pe.rank} (cob* ${fmtScore(item.pe.scores?.cobStd)}) → CI #${item.ci.rank} (cob* ${fmtScore(item.ci.scores?.cobStd)})`}</title>
                      <path
                        d={`M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={hoveredId === item.id ? 3.6 : 2.3}
                      />
                      <circle cx={x1} cy={y1} r="4.5" fill={stroke} />
                      <circle cx={x2} cy={y2} r="4.5" fill={stroke} />
                      {delta !== 0 && (
                        <g transform={`translate(${midX}, ${midY})`}>
                          <rect x="-16" y="-9" width="32" height="17" rx="8.5" fill="#ffffff" stroke={stroke} strokeWidth="1" />
                          <text x="0" y="3" textAnchor="middle" fontSize="9.5" fontWeight="700" fill={stroke}>
                            {delta > 0 ? `+${delta}` : delta}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Left labels (PE order) */}
                {result.point.sortedEligible.map((peItem, idx) => {
                  const y = slopeHeaderH + idx * slopeRowH + slopeRowH / 2;
                  const active = hoveredId === null || hoveredId === peItem.id;
                  return (
                    <g
                      key={`pe-${peItem.id}`}
                      opacity={active ? 1 : 0.35}
                      onMouseEnter={() => setHoveredId(peItem.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() => onAudit(peItem.id, 'point')}
                      style={{ cursor: 'pointer' }}
                    >
                      <text x={slopeSideW + 14} y={y + 4} textAnchor="end" fontSize="11.5" fontWeight="650" fill="#172d35">
                        #{peItem.rank} · {truncateLabel(peItem.name, 28)} ({fmtScore(peItem.scores?.cobStd)})
                      </text>
                    </g>
                  );
                })}

                {/* Right labels (CI order) */}
                {result.interval.sortedEligible.map((ciItem, idx) => {
                  const y = slopeHeaderH + idx * slopeRowH + slopeRowH / 2;
                  const active = hoveredId === null || hoveredId === ciItem.id;
                  return (
                    <g
                      key={`ci-${ciItem.id}`}
                      opacity={active ? 1 : 0.35}
                      onMouseEnter={() => setHoveredId(ciItem.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() => onAudit(ciItem.id, 'interval')}
                      style={{ cursor: 'pointer' }}
                    >
                      <text x={slopeSideW + slopeBridgeW + 34} y={y + 4} textAnchor="start" fontSize="11.5" fontWeight="650" fill="#172d35">
                        ({fmtScore(ciItem.scores?.cobStd)}) {truncateLabel(ciItem.name, 28)} · #{ciItem.rank}
                      </text>
                    </g>
                  );
                })}

                <text x="16" y={slopeH - 9} fontSize="10" fill="#6a7d84">
                  Δ = Rank(95% CI) − Rank(PE); exact ties share a competition rank. Hover a regimen to trace its rank trajectory.
                </text>
              </g>
            </svg>
          </div>
        ) : (
          <p className="empty-state">At least one eligible intervention is required to compare coding-rule trajectories.</p>
        )}
      </div>
    </section>
  );
}
