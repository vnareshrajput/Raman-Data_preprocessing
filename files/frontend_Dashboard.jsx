// src/pages/Dashboard.jsx
// SpectraLab — Main Processing Dashboard
// Left panel: step-by-step controls
// Right panel: Plotly graph + stats + table

import { useState, useCallback } from "react";
import Plot from "react-plotly.js";
import StepCard from "../components/StepCard";
import ProgressBar from "../components/ProgressBar";
import StatsRow from "../components/StatsRow";
import DataTable from "../components/DataTable";
import Toast from "../components/Toast";
import {
  uploadFile, selectColumns, applyROI, applySmoothing,
  applyBaseline, applyNormalization, applyMeanSpectrum, downloadCSV,
} from "../api";

// ─── Default Plotly layout ────────────────────────────────────────────────────
const defaultLayout = {
  margin: { t: 20, b: 60, l: 70, r: 20 },
  xaxis: { title: "Raman Shift (cm⁻¹)", gridcolor: "#eee", zeroline: false },
  yaxis: { title: "Intensity", gridcolor: "#eee", zeroline: false },
  plot_bgcolor: "#fff",
  paper_bgcolor: "#fff",
  font: { family: "DM Sans, sans-serif", size: 12, color: "#4A4A6A" },
  showlegend: true,
  legend: { orientation: "v", x: 1.01, y: 1 },
  autosize: true,
};

const defaultConfig = {
  responsive: true,
  scrollZoom: true,
  modeBarButtonsToRemove: ["lasso2d", "select2d"],
};

const STEP_NAMES = ["Upload","Convert","Columns","ROI","Smooth","Baseline","Normalize","Mean","Export"];

export default function Dashboard({ onHome }) {
  // ── Pipeline State ──────────────────────────────────────────────────────────
  const [currentStep, setCurrentStep] = useState(1);
  const [sessionId, setSessionId] = useState(null);
  const [fileInfo, setFileInfo] = useState(null);       // { filename, shape, columns }
  const [columns, setColumns] = useState([]);
  const [xCol, setXCol] = useState("");
  const [roiMin, setRoiMin] = useState(600);
  const [roiMax, setRoiMax] = useState(1800);
  const [sgWindow, setSgWindow] = useState(7);
  const [sgPoly, setSgPoly] = useState(2);
  const [blLam, setBlLam] = useState(1000);
  const [blP, setBlP] = useState(0.01);
  const [blIter, setBlIter] = useState(10);
  const [normMethod, setNormMethod] = useState("minmax");
  const [exportPrefix] = useState("spectralab_result");

  // ── UI State ────────────────────────────────────────────────────────────────
  const [loading, setLoading] = useState(false);
  const [plotTraces, setPlotTraces] = useState([]);
  const [plotTitle, setPlotTitle] = useState("Raw Raman Spectra");
  const [plotSub, setPlotSub] = useState("Upload a file to begin");
  const [plotLayout, setPlotLayout] = useState(defaultLayout);
  const [tableData, setTableData] = useState(null);
  const [stats, setStats] = useState({});
  const [done, setDone] = useState({});   // step number → true
  const [toast, setToast] = useState(null);
  const [openCard, setOpenCard] = useState(1);

  // ── Helpers ─────────────────────────────────────────────────────────────────
  const showToast = (msg, type = "info") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const markDone = (step) => setDone(prev => ({ ...prev, [step]: true }));

  const advanceTo = (step) => {
    setCurrentStep(step);
    setOpenCard(step);
  };

  const renderTraces = useCallback((plotObj, title, sub, yAxisLabel = "Intensity") => {
    const traces = plotObj.traces.map((t, i) => ({
      ...t, type: "scatter", mode: "lines",
      line: { width: 1.2 },
      opacity: plotObj.n_total > 10 ? 0.4 : 0.8,
    }));
    setPlotTraces(traces);
    setPlotTitle(title);
    setPlotSub(`${plotObj.n_total} spectra · ${sub}`);
    setPlotLayout(prev => ({
      ...prev,
      yaxis: { ...prev.yaxis, title: yAxisLabel }
    }));
  }, []);

  // ── Step Handlers ────────────────────────────────────────────────────────────

  // STEP 1: Upload
  const handleFileUpload = async (file) => {
    setLoading(true);
    try {
      const data = await uploadFile(file);
      setSessionId(data.session_id);
      setFileInfo(data);
      setColumns(data.columns);
      setXCol(data.columns[0]);
      markDone(1); markDone(2);
      advanceTo(3);
      setStats({ rows: data.shape[0], cols: data.shape[1] });
      showToast(`✅ Loaded: ${data.filename} (${data.shape[0]}×${data.shape[1]})`, "success");
      // Show raw preview table
      setTableData({ headers: data.columns.slice(0, 8), rows: data.preview });
    } catch (e) {
      showToast("❌ " + e.message, "error");
    } finally {
      setLoading(false);
    }
  };

  // STEP 3: Columns
  const handleCols = async () => {
    setLoading(true);
    try {
      const data = await selectColumns(sessionId, xCol);
      renderTraces(data.plot, "Raw Raman Spectra", `${data.n_spectra} spectra`);
      markDone(3); advanceTo(4);
      showToast(`✅ X = ${xCol}, ${data.n_spectra} intensity columns`, "success");
    } catch (e) { showToast("❌ " + e.message, "error"); }
    finally { setLoading(false); }
  };

  // STEP 4: ROI
  const handleROI = async () => {
    setLoading(true);
    try {
      const data = await applyROI(sessionId, roiMin, roiMax);
      renderTraces(data.plot, "ROI-Filtered Spectra", `${data.n_rows_kept} pts`);
      setStats(s => ({ ...s, rows: data.n_rows_kept }));
      markDone(4); advanceTo(5);
      showToast(`✅ ROI: ${data.n_rows_kept} points kept`, "success");
    } catch (e) { showToast("❌ " + e.message, "error"); }
    finally { setLoading(false); }
  };

  // STEP 5: Smooth
  const handleSmooth = async () => {
    setLoading(true);
    try {
      const data = await applySmoothing(sessionId, sgWindow, sgPoly);
      // Show overlay for first spectrum
      const traces = [
        { x: data.before_trace.x, y: data.before_trace.y, name: "Before", mode: "lines", type: "scatter", line: { color: "#ccc", width: 1.5 } },
        ...data.plot.traces.slice(0, 1).map(t => ({ ...t, name: "After SG", line: { color: "#3D5AFE", width: 2 } })),
      ];
      setPlotTraces(traces);
      setPlotTitle("Savitzky-Golay Smoothing Effect (Spectrum 1)");
      setPlotSub(`window=${sgWindow}, poly=${sgPoly}`);
      markDone(5); advanceTo(6);
      showToast("✅ Smoothing applied", "success");
    } catch (e) { showToast("❌ " + e.message, "error"); }
    finally { setLoading(false); }
  };

  // STEP 6: Baseline
  const handleBaseline = async () => {
    setLoading(true);
    try {
      const data = await applyBaseline(sessionId, blLam, blP, blIter);
      const traces = [
        { x: data.before_trace.x, y: data.before_trace.y, name: "Before", mode: "lines", type: "scatter", line: { color: "#ccc", width: 1.5 } },
        ...data.plot.traces.slice(0, 1).map(t => ({ ...t, name: "After Baseline", line: { color: "#00C2A8", width: 2 } })),
      ];
      setPlotTraces(traces);
      setPlotTitle("AsLS Baseline Correction (Spectrum 1)");
      setPlotSub(`λ=${blLam}, p=${blP}, iter=${blIter}`);
      markDone(6); advanceTo(7);
      showToast("✅ Baseline correction done", "success");
    } catch (e) { showToast("❌ " + e.message, "error"); }
    finally { setLoading(false); }
  };

  // STEP 7: Normalize
  const handleNorm = async () => {
    setLoading(true);
    try {
      const data = await applyNormalization(sessionId, normMethod);
      renderTraces(data.plot, `Normalized Spectra (${normMethod})`, `${data.stats.n_spectra} spectra`, "Normalized Intensity");
      setTableData({ headers: Object.keys(data.preview[0]), rows: data.preview });
      markDone(7); advanceTo(8);
      showToast(`✅ Normalization (${normMethod}) applied`, "success");
    } catch (e) { showToast("❌ " + e.message, "error"); }
    finally { setLoading(false); }
  };

  // STEP 8: Mean
  const handleMean = async () => {
    setLoading(true);
    try {
      const data = await applyMeanSpectrum(sessionId);
      const allTraces = data.plot.all_traces.traces.map(t => ({
        ...t, type: "scatter", mode: "lines",
        line: { color: "#3D5AFE", width: 1 }, opacity: 0.15, showlegend: false,
      }));
      const meanTrace = {
        x: data.plot.mean_trace.x, y: data.plot.mean_trace.y,
        name: "Mean Spectrum", type: "scatter", mode: "lines",
        line: { color: "#FF6B35", width: 3 }, opacity: 1,
      };
      setPlotTraces([...allTraces, meanTrace]);
      setPlotTitle("Mean Spectrum");
      setPlotSub(`Average of ${data.n_spectra_averaged} spectra`);
      markDone(8); advanceTo(9);
      showToast("🎉 Pipeline complete! Ready to export.", "success");
    } catch (e) { showToast("❌ " + e.message, "error"); }
    finally { setLoading(false); }
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-screen bg-gray-100 font-sans">

      {/* TOP BAR */}
      <header className="flex items-center justify-between px-6 h-14 bg-white border-b border-gray-200 sticky top-0 z-50">
        <button onClick={onHome} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
          <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center">
            <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
            </svg>
          </div>
          <span className="font-serif text-base font-medium text-gray-900">SpectraLab</span>
        </button>

        <ProgressBar steps={STEP_NAMES} currentStep={currentStep} done={done} onJump={setOpenCard} />

        <button
          onClick={() => { if(window.confirm("Reset all?")) window.location.reload(); }}
          className="text-sm text-gray-500 border border-gray-200 rounded-lg px-3 py-1.5 hover:text-orange-500 hover:border-orange-400 transition-colors flex items-center gap-1"
        >
          ↺ Reset
        </button>
      </header>

      <div className="flex flex-1 overflow-hidden">

        {/* ── LEFT PANEL ─────────────────────────────────────────────────────── */}
        <aside className="w-80 flex-shrink-0 bg-white border-r border-gray-200 overflow-y-auto p-4 flex flex-col gap-3">

          {/* Step 1: Upload */}
          <StepCard n={1} title="File Upload" sub="TXT / CSV / Excel"
            status={done[1] ? "done" : currentStep === 1 ? "active" : "idle"}
            open={openCard === 1} onToggle={() => setOpenCard(openCard === 1 ? null : 1)}>
            <UploadZone onFile={handleFileUpload} loading={loading} fileInfo={fileInfo} />
          </StepCard>

          {/* Step 2: Convert (auto) */}
          <StepCard n={2} title="TXT → CSV" sub="Auto-detected"
            status={done[2] ? "done" : "idle"} open={false} onToggle={() => {}}>
            <p className="text-xs text-gray-500">Whitespace-delimited files are auto-converted using <code>sep=\s+</code> on upload.</p>
          </StepCard>

          {/* Step 3: Columns */}
          <StepCard n={3} title="Select Columns" sub="X and Y axes"
            status={done[3] ? "done" : currentStep === 3 ? "active" : currentStep < 3 ? "locked" : "idle"}
            open={openCard === 3} onToggle={() => setOpenCard(openCard === 3 ? null : 3)}>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">X-axis (Raman Shift)</label>
                <select value={xCol} onChange={e => setXCol(e.target.value)}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500">
                  {columns.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <p className="text-xs text-gray-400">All other columns → intensity spectra</p>
              <ApplyButton onClick={handleCols} loading={loading} label="Confirm Selection" />
            </div>
          </StepCard>

          {/* Step 4: ROI */}
          <StepCard n={4} title="Region of Interest" sub="Wavenumber range"
            status={done[4] ? "done" : currentStep === 4 ? "active" : currentStep < 4 ? "locked" : "idle"}
            open={openCard === 4} onToggle={() => setOpenCard(openCard === 4 ? null : 4)}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Min (cm⁻¹)</label>
                  <input type="number" value={roiMin} onChange={e => setRoiMin(+e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"/>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Max (cm⁻¹)</label>
                  <input type="number" value={roiMax} onChange={e => setRoiMax(+e.target.value)}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"/>
                </div>
              </div>
              <ApplyButton onClick={handleROI} loading={loading} label="Apply ROI Filter" />
            </div>
          </StepCard>

          {/* Step 5: Smoothing */}
          <StepCard n={5} title="Savitzky-Golay Smoothing" sub="Noise reduction"
            status={done[5] ? "done" : currentStep === 5 ? "active" : currentStep < 5 ? "locked" : "idle"}
            open={openCard === 5} onToggle={() => setOpenCard(openCard === 5 ? null : 5)}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Window Length</label>
                  <input type="number" value={sgWindow} onChange={e => setSgWindow(+e.target.value)} min="3" step="2"
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"/>
                  <span className="text-xs text-gray-400">Must be odd</span>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Poly Order</label>
                  <input type="number" value={sgPoly} onChange={e => setSgPoly(+e.target.value)} min="1" max="5"
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"/>
                </div>
              </div>
              <ApplyButton onClick={handleSmooth} loading={loading} label="Apply Smoothing" />
            </div>
          </StepCard>

          {/* Step 6: Baseline */}
          <StepCard n={6} title="Baseline Correction" sub="AsLS algorithm"
            status={done[6] ? "done" : currentStep === 6 ? "active" : currentStep < 6 ? "locked" : "idle"}
            open={openCard === 6} onToggle={() => setOpenCard(openCard === 6 ? null : 6)}>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Lambda (λ) — Smoothness</label>
                <input type="number" value={blLam} onChange={e => setBlLam(+e.target.value)}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"/>
                <span className="text-xs text-gray-400">Typical: 100–10000</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">p — Asymmetry</label>
                  <input type="number" value={blP} onChange={e => setBlP(+e.target.value)} step="0.001" min="0.001" max="0.1"
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"/>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Iterations</label>
                  <input type="number" value={blIter} onChange={e => setBlIter(+e.target.value)} min="5" max="100"
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"/>
                </div>
              </div>
              <ApplyButton onClick={handleBaseline} loading={loading} label="Apply Baseline Correction" />
            </div>
          </StepCard>

          {/* Step 7: Normalization */}
          <StepCard n={7} title="Normalization" sub="Intensity scaling"
            status={done[7] ? "done" : currentStep === 7 ? "active" : currentStep < 7 ? "locked" : "idle"}
            open={openCard === 7} onToggle={() => setOpenCard(openCard === 7 ? null : 7)}>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-2">Method</label>
                <div className="flex flex-wrap gap-2">
                  {["minmax","zscore","max","area"].map(m => (
                    <button key={m} onClick={() => setNormMethod(m)}
                      className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-all ${
                        normMethod===m ? "bg-blue-600 text-white border-blue-600" : "border-gray-200 text-gray-600 hover:border-blue-400"
                      }`}>
                      {m === "minmax" ? "Min-Max" : m === "zscore" ? "Z-score" : m === "max" ? "Max" : "Area"}
                    </button>
                  ))}
                </div>
              </div>
              <ApplyButton onClick={handleNorm} loading={loading} label="Apply Normalization" />
            </div>
          </StepCard>

          {/* Step 8: Mean */}
          <StepCard n={8} title="Mean Spectrum" sub="Average across samples"
            status={done[8] ? "done" : currentStep === 8 ? "active" : currentStep < 8 ? "locked" : "idle"}
            open={openCard === 8} onToggle={() => setOpenCard(openCard === 8 ? null : 8)}>
            <p className="text-xs text-gray-500 mb-3">Computes row-wise mean (axis=1) across all normalized spectra — the average signal from all measurement spots.</p>
            <ApplyButton onClick={handleMean} loading={loading} label="Calculate Mean Spectrum" />
          </StepCard>

          {/* Step 9: Export */}
          <StepCard n={9} title="Export Results" sub="CSV + Graph"
            status={done[9] ? "done" : currentStep === 9 ? "active" : currentStep < 9 ? "locked" : "idle"}
            open={openCard === 9} onToggle={() => setOpenCard(openCard === 9 ? null : 9)}>
            <div className="space-y-2">
              <button onClick={() => downloadCSV(sessionId, "normalized")}
                className="w-full py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:border-blue-500 hover:text-blue-600 transition-colors flex items-center justify-center gap-2">
                ⬇ Download Processed CSV
              </button>
              <button onClick={() => downloadCSV(sessionId, "mean")}
                className="w-full py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:border-teal-500 hover:text-teal-600 transition-colors flex items-center justify-center gap-2">
                ⬇ Download Mean CSV
              </button>
            </div>
          </StepCard>

        </aside>

        {/* ── RIGHT PANEL ────────────────────────────────────────────────────── */}
        <main className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">

          {/* Stats Row */}
          <StatsRow
            rows={stats.rows || "—"}
            cols={stats.cols || "—"}
            step={currentStep}
            stepName={STEP_NAMES[currentStep - 1]}
            complete={done[8]}
          />

          {/* Graph */}
          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div>
                <h2 className="text-sm font-semibold text-gray-900">{plotTitle}</h2>
                <p className="text-xs text-gray-400 mt-0.5">{plotSub}</p>
              </div>
              <button
                className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors text-sm"
                title="Zoom to fit" onClick={() => { /* Plotly auto-range handled by config */ }}
              >⟳</button>
            </div>
            <Plot
              data={plotTraces.length ? plotTraces : [{ x: [], y: [], type: "scatter", mode: "lines" }]}
              layout={{ ...plotLayout, height: 400 }}
              config={defaultConfig}
              className="w-full"
              style={{ width: "100%" }}
            />
          </div>

          {/* Data Table */}
          {tableData && <DataTable headers={tableData.headers} rows={tableData.rows} />}

          {/* Complete Banner */}
          {done[8] && (
            <div className="bg-white border border-gray-200 rounded-2xl p-5 flex items-center justify-between flex-wrap gap-4 shadow-sm">
              <div>
                <p className="text-sm font-semibold text-gray-900">🎉 Pipeline complete! Your spectra are fully processed.</p>
                <p className="text-xs text-gray-400 mt-1">Download the results or start a new analysis.</p>
              </div>
              <div className="flex gap-3">
                <button onClick={() => downloadCSV(sessionId, "normalized")}
                  className="text-sm border border-gray-200 rounded-lg px-4 py-2 hover:border-blue-500 hover:text-blue-600 transition-colors">
                  ⬇ Download CSV
                </button>
                <button onClick={() => { if(window.confirm("Start over?")) window.location.reload(); }}
                  className="text-sm border border-gray-200 rounded-lg px-4 py-2 hover:border-orange-400 hover:text-orange-500 transition-colors">
                  ↺ Start Over
                </button>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* Toast */}
      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  );
}

// ─── Mini components used only in Dashboard ───────────────────────────────────

function ApplyButton({ onClick, loading, label }) {
  return (
    <button onClick={onClick} disabled={loading}
      className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
      {loading ? (
        <><svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" strokeOpacity=".25"/><path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round"/>
        </svg>Processing…</>
      ) : label}
    </button>
  );
}

function UploadZone({ onFile, loading, fileInfo }) {
  const handleDrop = (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if(f) onFile(f); };
  return fileInfo ? (
    <div className="text-center py-3">
      <div className="inline-flex items-center gap-2 bg-teal-50 text-teal-700 px-3 py-1.5 rounded-full text-xs font-medium border border-teal-200">
        📄 {fileInfo.filename}
      </div>
      <p className="text-xs text-gray-400 mt-2">{fileInfo.shape[0]} rows × {fileInfo.shape[1]} columns</p>
    </div>
  ) : (
    <div
      className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-all"
      onClick={() => document.getElementById("fileInput").click()}
      onDragOver={e => e.preventDefault()} onDrop={handleDrop}>
      <div className="text-3xl mb-2">📂</div>
      <h4 className="text-sm font-semibold text-gray-700">Drop file or click to browse</h4>
      <p className="text-xs text-gray-400 mt-1">Supports .txt · .csv · .xlsx</p>
      <input type="file" id="fileInput" accept=".txt,.csv,.xlsx,.xls" className="hidden" onChange={e => { const f=e.target.files[0]; if(f) onFile(f); }}/>
    </div>
  );
}
