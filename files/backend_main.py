"""
SpectraLab — FastAPI Backend
Raman Spectra Preprocessing Pipeline
Based on col_6nm.ipynb pipeline logic

Install:
    pip install fastapi uvicorn pandas numpy scipy scikit-learn openpyxl python-multipart

Run:
    uvicorn main:app --reload --port 8000
"""

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from typing import Optional
import pandas as pd
import numpy as np
import io
import json

# ─── Import pipeline modules ──────────────────────────────────────────────────
from pipeline import (
    convert_txt_to_df,
    apply_roi,
    apply_savgol_smoothing,
    apply_asls_baseline,
    apply_normalization,
    calculate_mean_spectrum,
)

# ─── App Setup ────────────────────────────────────────────────────────────────
app = FastAPI(
    title="SpectraLab API",
    description="Raman Spectroscopy Preprocessing Pipeline",
    version="1.0.0",
)

# Allow frontend (React dev server + Vercel) to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # tighten in production to your Vercel URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── In-memory session store (replace with Redis for production) ──────────────
# Key: session_id (string), Value: dict of DataFrames
sessions: dict = {}


# ─────────────────────────────────────────────────────────────────────────────
# PYDANTIC SCHEMAS
# ─────────────────────────────────────────────────────────────────────────────

class ColSelectRequest(BaseModel):
    session_id: str
    x_col: str          # column name for Raman shift
    # y columns = all columns that are NOT x_col

class ROIRequest(BaseModel):
    session_id: str
    roi_min: float = 600.0
    roi_max: float = 1800.0

class SmoothRequest(BaseModel):
    session_id: str
    window_length: int = Field(default=7, ge=3)
    poly_order: int = Field(default=2, ge=1, le=5)

class BaselineRequest(BaseModel):
    session_id: str
    lam: float = Field(default=1000.0, gt=0)
    p: float = Field(default=0.01, gt=0, lt=1)
    niter: int = Field(default=10, ge=5, le=100)

class NormRequest(BaseModel):
    session_id: str
    method: str = "minmax"   # minmax | zscore | max | area

class MeanRequest(BaseModel):
    session_id: str

class DownloadRequest(BaseModel):
    session_id: str
    stage: str = "normalized"   # raw | roi | smooth | baseline | normalized | mean


# ─────────────────────────────────────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────────────────────────────────────

def df_to_plot_json(x_series: pd.Series, df: pd.DataFrame, max_traces: int = 100) -> dict:
    """Convert raman_shift + spectra DataFrame to Plotly-compatible JSON."""
    x = x_series.tolist()
    traces = []
    cols = df.columns.tolist()[:max_traces]
    for col in cols:
        traces.append({
            "x": x,
            "y": df[col].tolist(),
            "type": "scatter",
            "mode": "lines",
            "name": str(col),
        })
    return {"traces": traces, "n_total": len(df.columns)}


def get_session(session_id: str) -> dict:
    if session_id not in sessions:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found. Upload a file first.")
    return sessions[session_id]


def summary_stats(x: pd.Series, df: pd.DataFrame) -> dict:
    return {
        "n_rows": len(x),
        "n_spectra": len(df.columns),
        "x_min": float(x.min()),
        "x_max": float(x.max()),
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 1: FILE UPLOAD
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/upload")
async def upload_file(file: UploadFile = File(...)):
    """
    Accept TXT / CSV / Excel file, parse it, return column names and preview.
    Creates a new session and returns session_id.
    """
    filename = file.filename or ""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    content = await file.read()

    try:
        if ext == "csv":
            df = pd.read_csv(io.BytesIO(content))
        elif ext in ("xlsx", "xls"):
            df = pd.read_excel(io.BytesIO(content))
        elif ext == "txt":
            # Try whitespace-delimited (from Raman instruments)
            df = convert_txt_to_df(content)
        else:
            raise HTTPException(status_code=400, detail=f"Unsupported file type: .{ext}")
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Could not parse file: {str(e)}")

    # Create session
    import uuid
    session_id = str(uuid.uuid4())[:8]
    sessions[session_id] = {
        "raw_df": df,
        "filename": filename,
    }

    return {
        "session_id": session_id,
        "filename": filename,
        "shape": list(df.shape),
        "columns": df.columns.tolist(),
        "dtypes": {c: str(t) for c, t in df.dtypes.items()},
        "preview": df.head(5).to_dict(orient="records"),
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 2: SELECT COLUMNS
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/select-columns")
async def select_columns(req: ColSelectRequest):
    """
    Assign X (raman shift) and Y (intensities) columns.
    """
    sess = get_session(req.session_id)
    df: pd.DataFrame = sess["raw_df"]

    if req.x_col not in df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{req.x_col}' not found in data.")

    x_series = df[req.x_col]
    intensity_df = df.drop(columns=[req.x_col])

    sess["x_raw"] = x_series
    sess["intensity_raw"] = intensity_df

    return {
        "x_col": req.x_col,
        "y_cols": intensity_df.columns.tolist(),
        "x_range": [float(x_series.min()), float(x_series.max())],
        "n_spectra": len(intensity_df.columns),
        "plot": df_to_plot_json(x_series, intensity_df),
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 3: ROI FILTER
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/roi")
async def roi_filter(req: ROIRequest):
    """Apply Region of Interest mask to X and intensity columns."""
    sess = get_session(req.session_id)
    if "x_raw" not in sess:
        raise HTTPException(status_code=400, detail="Select columns first.")

    x_roi, spectra_roi = apply_roi(
        sess["x_raw"], sess["intensity_raw"], req.roi_min, req.roi_max
    )

    sess["x_roi"] = x_roi
    sess["spectra_roi"] = spectra_roi

    return {
        "roi_min": req.roi_min,
        "roi_max": req.roi_max,
        "n_rows_kept": len(x_roi),
        "stats": summary_stats(x_roi, spectra_roi),
        "plot": df_to_plot_json(x_roi, spectra_roi),
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 4: SAVITZKY-GOLAY SMOOTHING
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/smooth")
async def smooth(req: SmoothRequest):
    """Apply Savitzky-Golay smoothing column-wise."""
    sess = get_session(req.session_id)
    if "spectra_roi" not in sess:
        raise HTTPException(status_code=400, detail="Apply ROI filter first.")

    # Ensure window_length is odd
    wl = req.window_length if req.window_length % 2 == 1 else req.window_length + 1

    spectra_smooth = apply_savgol_smoothing(
        sess["spectra_roi"], window_length=wl, poly_order=req.poly_order
    )
    sess["spectra_smooth"] = spectra_smooth

    return {
        "window_length": wl,
        "poly_order": req.poly_order,
        "stats": summary_stats(sess["x_roi"], spectra_smooth),
        "plot": df_to_plot_json(sess["x_roi"], spectra_smooth),
        # also send one 'before' trace for overlay
        "before_trace": {
            "x": sess["x_roi"].tolist(),
            "y": sess["spectra_roi"].iloc[:, 0].tolist(),
        },
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 5: BASELINE CORRECTION
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/baseline")
async def baseline(req: BaselineRequest):
    """Apply AsLS baseline correction column-wise."""
    sess = get_session(req.session_id)
    src = sess.get("spectra_smooth", sess.get("spectra_roi"))
    if src is None:
        raise HTTPException(status_code=400, detail="Apply smoothing (or ROI) first.")

    spectra_corrected = apply_asls_baseline(
        src, lam=req.lam, p=req.p, niter=req.niter
    )
    sess["spectra_baseline"] = spectra_corrected

    return {
        "lam": req.lam,
        "p": req.p,
        "niter": req.niter,
        "stats": summary_stats(sess["x_roi"], spectra_corrected),
        "plot": df_to_plot_json(sess["x_roi"], spectra_corrected),
        "before_trace": {
            "x": sess["x_roi"].tolist(),
            "y": src.iloc[:, 0].tolist(),
        },
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 6: NORMALIZATION
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/normalize")
async def normalize(req: NormRequest):
    """Apply normalization (minmax / zscore / max / area)."""
    sess = get_session(req.session_id)
    src = sess.get("spectra_baseline", sess.get("spectra_roi"))
    if src is None:
        raise HTTPException(status_code=400, detail="Apply baseline (or ROI) first.")

    valid_methods = ["minmax", "zscore", "max", "area"]
    if req.method not in valid_methods:
        raise HTTPException(status_code=400, detail=f"Method must be one of {valid_methods}")

    normalized_df = apply_normalization(src, method=req.method)
    sess["spectra_normalized"] = normalized_df

    # Preview table
    preview_df = pd.concat([sess["x_roi"], normalized_df.iloc[:, :5]], axis=1).head(8)

    return {
        "method": req.method,
        "stats": summary_stats(sess["x_roi"], normalized_df),
        "plot": df_to_plot_json(sess["x_roi"], normalized_df),
        "preview": preview_df.to_dict(orient="records"),
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 7: MEAN SPECTRUM
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/mean-spectrum")
async def mean_spectrum(req: MeanRequest):
    """Calculate row-wise mean spectrum across all normalized spectra."""
    sess = get_session(req.session_id)
    src = sess.get("spectra_normalized", sess.get("spectra_roi"))
    if src is None:
        raise HTTPException(status_code=400, detail="Normalize first.")

    mean_spec = calculate_mean_spectrum(src)
    sess["mean_spectrum"] = mean_spec

    x = sess["x_roi"]

    return {
        "n_spectra_averaged": len(src.columns),
        "plot": {
            "all_traces": df_to_plot_json(x, src, max_traces=30),
            "mean_trace": {
                "x": x.tolist(),
                "y": mean_spec.tolist(),
                "name": "Mean Spectrum",
            },
        },
    }


# ─────────────────────────────────────────────────────────────────────────────
# ENDPOINT 8: DOWNLOAD CSV
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/download/{session_id}")
async def download_csv(session_id: str, stage: str = "normalized"):
    """Download processed data as CSV."""
    sess = get_session(session_id)
    x = sess.get("x_roi", sess.get("x_raw"))

    stage_map = {
        "raw": ("x_raw", "intensity_raw"),
        "roi": ("x_roi", "spectra_roi"),
        "smooth": ("x_roi", "spectra_smooth"),
        "baseline": ("x_roi", "spectra_baseline"),
        "normalized": ("x_roi", "spectra_normalized"),
    }

    if stage not in stage_map:
        raise HTTPException(status_code=400, detail=f"Unknown stage: {stage}")

    x_key, y_key = stage_map[stage]
    x_data = sess.get(x_key)
    y_data = sess.get(y_key)

    if x_data is None or y_data is None:
        raise HTTPException(status_code=400, detail=f"Data for stage '{stage}' not available yet.")

    out_df = pd.concat([x_data.reset_index(drop=True), y_data.reset_index(drop=True)], axis=1)

    # Optionally append mean spectrum column
    if "mean_spectrum" in sess:
        out_df["mean_spectrum"] = sess["mean_spectrum"].values

    buf = io.StringIO()
    out_df.to_csv(buf, index=False)
    buf.seek(0)

    filename = f"spectralab_{stage}_{session_id}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ─────────────────────────────────────────────────────────────────────────────
# HEALTH CHECK
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    return {"status": "ok", "sessions": len(sessions)}
