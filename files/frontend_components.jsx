// src/components/StepCard.jsx
export function StepCard({ n, title, sub, status, open, onToggle, children }) {
  const border = status === "done" ? "border-teal-400" : status === "active" ? "border-blue-500" : "border-gray-200";
  const bg = status === "active" ? "bg-blue-50" : status === "done" ? "bg-teal-50" : "bg-gray-50";
  const numBg = status === "done" ? "bg-teal-500 text-white" : status === "active" ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-500";
  return (
    <div className={`border-2 ${border} rounded-2xl overflow-hidden ${status === "locked" ? "opacity-40 pointer-events-none" : ""}`}>
      <div className={`flex items-center gap-3 px-4 py-3 cursor-pointer ${bg}`} onClick={onToggle}>
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0 ${numBg}`}>
          {status === "done" ? "✓" : n}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-gray-900 leading-tight">{title}</div>
          <div className="text-xs text-gray-400">{sub}</div>
        </div>
        <span className={`text-gray-400 text-xs transition-transform ${open ? "rotate-180" : ""}`}>▼</span>
      </div>
      {open && <div className="px-4 py-4 bg-white">{children}</div>}
    </div>
  );
}
export default StepCard;


// src/components/ProgressBar.jsx
export function ProgressBar({ steps, currentStep, done, onJump }) {
  return (
    <div className="hidden md:flex items-center gap-1">
      {steps.map((name, i) => {
        const n = i + 1;
        const isDone = done[n];
        const isActive = n === currentStep;
        return (
          <span key={n}>
            <button
              onClick={() => isDone || isActive ? onJump(n) : null}
              className={`text-xs px-2.5 py-1 rounded-full font-medium transition-all ${
                isDone ? "text-teal-600 bg-teal-50" :
                isActive ? "text-blue-600 bg-blue-50 font-semibold" :
                "text-gray-400"
              }`}>
              {isDone ? `✓ ${name}` : `${n}. ${name}`}
            </button>
            {i < steps.length - 1 && <span className="text-gray-300 text-xs">›</span>}
          </span>
        );
      })}
    </div>
  );
}
export default ProgressBar;


// src/components/StatsRow.jsx
export function StatsRow({ rows, cols, step, stepName, complete }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {[
        { label: "Data Points", value: rows, sub: "Rows (wavenumbers)" },
        { label: "Spectra", value: cols, sub: "Intensity columns" },
        { label: "Current Step", value: step, sub: stepName },
        { label: "Status", value: complete ? "✅ Done" : "⏳ Active", sub: "Pipeline status" },
      ].map(s => (
        <div key={s.label} className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{s.label}</div>
          <div className="text-2xl font-serif font-bold text-gray-900 mt-1">{s.value}</div>
          <div className="text-xs text-gray-400 mt-0.5">{s.sub}</div>
        </div>
      ))}
    </div>
  );
}
export default StatsRow;


// src/components/DataTable.jsx
export function DataTable({ headers, rows }) {
  if (!rows || !rows.length) return null;
  const displayHeaders = headers.slice(0, 7);
  const more = headers.length > 7;
  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900">Data Preview (first 5 rows)</h3>
        <span className="text-xs text-gray-400">{rows.length} rows shown</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-50">
              {displayHeaders.map(h => (
                <th key={h} className="px-4 py-2.5 text-left font-semibold text-gray-500 uppercase tracking-wide border-b border-gray-100">
                  {h}
                </th>
              ))}
              {more && <th className="px-4 py-2.5 text-gray-400 border-b border-gray-100">…</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri} className="hover:bg-gray-50 transition-colors">
                {displayHeaders.map(h => (
                  <td key={h} className="px-4 py-2 text-gray-600 font-mono border-b border-gray-50">
                    {typeof row[h] === "number" ? row[h].toFixed(4) : row[h] ?? ""}
                  </td>
                ))}
                {more && <td className="px-4 py-2 text-gray-300 border-b border-gray-50">…</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export default DataTable;


// src/components/Toast.jsx
export function Toast({ msg, type }) {
  const bg = type === "success" ? "bg-teal-600" : type === "error" ? "bg-red-600" : "bg-gray-900";
  return (
    <div className={`fixed bottom-6 right-6 z-50 ${bg} text-white px-4 py-3 rounded-xl shadow-xl text-sm font-medium max-w-sm animate-slide-in`}>
      {msg}
    </div>
  );
}
export default Toast;
