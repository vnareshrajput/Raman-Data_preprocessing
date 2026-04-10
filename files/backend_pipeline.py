"""
pipeline.py — Core Raman Spectra Processing Functions
All functions are stateless and operate on pandas DataFrames / Series.
Directly adapted from col_6nm.ipynb.
"""

import pandas as pd
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.signal import savgol_filter
from sklearn.preprocessing import MinMaxScaler
from typing import Tuple
import io


# ─────────────────────────────────────────────────────────────────────────────
# 1. FILE CONVERSION
# ─────────────────────────────────────────────────────────────────────────────

def convert_txt_to_df(content: bytes, sep: str = r"\s+") -> pd.DataFrame:
    """
    Parse a whitespace-delimited TXT file (as produced by many Raman instruments)
    into a pandas DataFrame.

    Args:
        content: Raw file bytes.
        sep: Separator pattern. Default is whitespace.

    Returns:
        DataFrame with auto-generated column names if no header found.
    """
    text = content.decode("utf-8", errors="replace")
    buf = io.StringIO(text)

    # Try parsing — if first row has non-numeric values, treat as header
    df_check = pd.read_csv(buf, sep=sep, header=None, nrows=1, engine="python")
    buf.seek(0)

    first_row = df_check.iloc[0]
    has_header = not all(pd.to_numeric(first_row, errors="coerce").notna())

    buf.seek(0)
    if has_header:
        df = pd.read_csv(buf, sep=sep, header=0, engine="python")
    else:
        df = pd.read_csv(buf, sep=sep, header=None, engine="python")
        # Auto-name: col_0 = raman_shift, rest = 1, 2, 3...
        df.columns = (
            ["raman_shift"] + [str(i) for i in range(1, len(df.columns))]
        )

    return df


# ─────────────────────────────────────────────────────────────────────────────
# 2. ROI FILTERING
# ─────────────────────────────────────────────────────────────────────────────

def apply_roi(
    raman_shift: pd.Series,
    spectra: pd.DataFrame,
    roi_min: float,
    roi_max: float,
) -> Tuple[pd.Series, pd.DataFrame]:
    """
    Filter Raman shift and spectra to the Region of Interest.

    Directly from notebook:
        roi_mask = (raman_shift>=roi_min) & (raman_shift<=roi_max)
        raman_shift_roi = raman_shift[roi_mask]
        spectra_roi = intensity.loc[roi_mask, :]

    Args:
        raman_shift: X-axis Series.
        spectra: DataFrame of intensities (each column = one spectrum).
        roi_min: Minimum wavenumber (cm⁻¹).
        roi_max: Maximum wavenumber (cm⁻¹).

    Returns:
        Tuple of (filtered raman_shift, filtered spectra).
    """
    roi_mask = (raman_shift >= roi_min) & (raman_shift <= roi_max)
    raman_shift_roi = raman_shift[roi_mask].reset_index(drop=True)
    spectra_roi = spectra.loc[roi_mask, :].reset_index(drop=True)
    return raman_shift_roi, spectra_roi


# ─────────────────────────────────────────────────────────────────────────────
# 3. SAVITZKY-GOLAY SMOOTHING
# ─────────────────────────────────────────────────────────────────────────────

def apply_savgol_smoothing(
    spectra: pd.DataFrame,
    window_length: int = 7,
    poly_order: int = 2,
) -> pd.DataFrame:
    """
    Apply Savitzky-Golay filter column-wise.

    Directly from notebook:
        spectra_smooth = spectra_roi.apply(
            lambda col: savgol_filter(col, window_length=7, polyorder=2),
            axis=0
        )

    Args:
        spectra: DataFrame of intensities.
        window_length: Must be odd. Default 7.
        poly_order: Polynomial order. Must be < window_length.

    Returns:
        Smoothed DataFrame with same shape and column names.
    """
    if window_length % 2 == 0:
        window_length += 1  # enforce odd

    if poly_order >= window_length:
        poly_order = window_length - 1

    smoothed = spectra.apply(
        lambda col: savgol_filter(col.values, window_length=window_length, polyorder=poly_order),
        axis=0,
    )
    return pd.DataFrame(smoothed, columns=spectra.columns, index=spectra.index)


# ─────────────────────────────────────────────────────────────────────────────
# 4. ASYMMETRIC LEAST SQUARES (AsLS) BASELINE CORRECTION
# ─────────────────────────────────────────────────────────────────────────────

def _asls_baseline_single(y: np.ndarray, lam: float, p: float, niter: int) -> np.ndarray:
    """
    Asymmetric Least Squares baseline for a single spectrum.

    Directly from notebook:
        def asls_baseline(y, lam=1e3, p=0.01, niter=10):
            L = len(y)
            D = sparse.diags([1, -2, 1], [0, 1, 2], shape=(L-2, L))
            w = np.ones(L)
            for _ in range(niter):
                W = sparse.diags(w, 0)
                Z = W + lam * (D.T @ D)
                z = spsolve(Z, W @ y)
                w = p * (y > z) + (1 - p) * (y <= z)
            return y - z

    Args:
        y: 1-D intensity array.
        lam: Smoothness parameter (λ). Higher = smoother baseline.
        p: Asymmetry parameter. Typical: 0.001–0.1.
        niter: Number of iterations.

    Returns:
        Baseline-corrected spectrum.
    """
    L = len(y)
    D = sparse.diags([1, -2, 1], [0, 1, 2], shape=(L - 2, L))
    w = np.ones(L)

    for _ in range(niter):
        W = sparse.diags(w, 0)
        Z = W + lam * (D.T @ D)
        z = spsolve(Z, W @ y)
        w = p * (y > z) + (1 - p) * (y <= z)

    return y - z


def apply_asls_baseline(
    spectra: pd.DataFrame,
    lam: float = 1000.0,
    p: float = 0.01,
    niter: int = 10,
) -> pd.DataFrame:
    """
    Apply AsLS baseline correction column-wise.

    Directly from notebook:
        spectra_baseline_corrected = spectra_smooth.apply(
            lambda col: asls_baseline(col.values),
            axis=0
        )
    """
    corrected = spectra.apply(
        lambda col: _asls_baseline_single(col.values, lam=lam, p=p, niter=niter),
        axis=0,
    )
    return pd.DataFrame(corrected.values, columns=spectra.columns, index=spectra.index)


# ─────────────────────────────────────────────────────────────────────────────
# 5. NORMALIZATION
# ─────────────────────────────────────────────────────────────────────────────

def apply_normalization(
    spectra: pd.DataFrame,
    method: str = "minmax",
) -> pd.DataFrame:
    """
    Normalize intensity data across all spectra.

    Methods:
        minmax  — scale each column to [0, 1]  (from notebook: MinMaxScaler)
        zscore  — zero mean, unit variance per column
        max     — divide each column by its absolute maximum
        area    — divide each column by its area (sum of absolute values)

    From notebook:
        scaler = MinMaxScaler(feature_range=(0, 1))
        normalized_intensities = scaler.fit_transform(spectra_baseline_corrected)
        normalized_df = pd.DataFrame(normalized_intensities, columns=intensity.columns)
    """
    arr = spectra.values.copy().astype(float)

    if method == "minmax":
        scaler = MinMaxScaler(feature_range=(0, 1))
        normalized = scaler.fit_transform(arr)

    elif method == "zscore":
        mean = arr.mean(axis=0)
        std = arr.std(axis=0)
        std[std == 0] = 1  # avoid division by zero
        normalized = (arr - mean) / std

    elif method == "max":
        max_vals = np.abs(arr).max(axis=0)
        max_vals[max_vals == 0] = 1
        normalized = arr / max_vals

    elif method == "area":
        area = np.abs(arr).sum(axis=0)
        area[area == 0] = 1
        normalized = arr / area

    else:
        raise ValueError(f"Unknown normalization method: {method}")

    return pd.DataFrame(normalized, columns=spectra.columns, index=spectra.index)


# ─────────────────────────────────────────────────────────────────────────────
# 6. MEAN SPECTRUM
# ─────────────────────────────────────────────────────────────────────────────

def calculate_mean_spectrum(spectra: pd.DataFrame) -> pd.Series:
    """
    Calculate row-wise mean (axis=1) across all spectra.

    From notebook:
        row_mean = normalized_df.mean(axis=1)

    Returns:
        Series of mean intensity values, same length as number of wavenumber rows.
    """
    return spectra.mean(axis=1)
