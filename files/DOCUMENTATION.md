# SpectraLab — Complete Documentation
## Raman Spectra Preprocessing Tool

---

## PART 1: FIGMA DESIGN SYSTEM

### 1.1 Design Direction

**Style:** Scientific Minimal — inspired by MATLAB's clean data-first UI, blended with Notion's whitespace and Linear's precision components.

**Differentiator:** Every step of the pipeline is a living "card" — not just a form, but a visual unit that shows its own status (idle → active → done) via color and iconography, making the pipeline feel tangible and navigable.

---

### 1.2 Color Tokens

```
Background        #F4F2EE   Warm off-white — avoids cold clinical feel
Surface           #FFFDF9   Cards, panels
Surface 2         #EEF0F4   Code blocks, secondary backgrounds
Ink               #1A1A2E   Primary text
Ink 2             #4A4A6A   Secondary text
Ink 3             #8A8AAA   Placeholders, hints
Accent Blue       #3D5AFE   Primary actions, active states, links
Accent Teal       #00C2A8   Success states, "done" badges
Accent Orange     #FF6B35   Mean spectrum trace, warnings
Warning Yellow    #F5A623   Parameter hints
Border            #DDD9D0   Card borders, dividers
Shadow            rgba(26,26,46, 0.08)
```

### 1.3 Typography

```
Display Font:  DM Serif Display — used for headings, stat values, hero text
Body Font:     DM Sans — clean, scientific, highly legible at small sizes

Scale (8px base):
  Hero Title:      4.8rem / 700 / line-height 1.1
  Section Title:   3rem   / 400 (Serif)
  Card Title:      1rem   / 600 / DM Sans
  Body:            1rem   / 300 / 1.6 line-height
  Label:           0.78rem / 600 / uppercase + 0.08em tracking
  Micro:           0.72rem / 500
```

### 1.4 Spacing System (8px grid)

```
4px   — tight gaps (chip row, icon padding)
8px   — form control inner padding
12px  — between form elements
16px  — card inner padding
24px  — between sections/cards
32px  — section padding small
48px  — section padding large
64px  — nav height
96px  — hero padding
```

### 1.5 Component Hierarchy

```
App
├── Navbar (fixed, blur backdrop)
│   ├── Logo (icon + wordmark)
│   ├── NavLinks [Home · Tool · About]
│   └── NavCTA Button
├── LandingPage
│   ├── Hero Section
│   │   ├── Eyebrow Tag (animated dot)
│   │   ├── Title (DM Serif Display)
│   │   ├── Subtitle
│   │   ├── CTA Buttons [Start Processing | View Pipeline]
│   │   └── Pipeline Preview Track (9 animated steps)
│   ├── Features Grid (6 cards, 3-col)
│   ├── Pipeline Steps List (numbered, tag-annotated)
│   ├── Tech Stack Grid
│   └── CTA Dark Banner
└── Dashboard
    ├── TopBar
    │   ├── Logo (back to home)
    │   ├── ProgressBar (9 pill steps)
    │   └── Reset Button
    ├── Left Panel (340px, sticky, scrollable)
    │   └── StepCard × 9
    │       ├── StepHeader (num badge + title + chevron)
    │       └── StepBody (form controls + Apply button + SuccessMsg)
    └── Right Panel (flex: 1)
        ├── StatsRow (4 metric cards)
        ├── GraphCard
        │   ├── GraphHeader (title + overlay toggle + zoom reset)
        │   └── Plotly Chart (420px height)
        ├── DataTable (scrollable, 5-row preview)
        └── DownloadBanner (shown after step 8)
```

### 1.6 Pipeline Step Card States

```
idle    → gray border, gray num badge, collapsed
active  → blue border + glow (box-shadow 0 0 0 3px accent-light)
         blue header background, num badge blue
done    → teal border, "✓" badge, teal header tint
locked  → 40% opacity, pointer-events: none
```

### 1.7 Graph Color Palette

```
Spectrum traces: #3D5AFE (blue), #00C2A8 (teal), #FF6B35 (orange),
                 #F5A623 (yellow), #9B59B6 (purple)...
Before overlay:  #CCCCCC (light gray)
Mean spectrum:   #FF6B35 (orange, width 3px)
```

---

## PART 2: SYSTEM ARCHITECTURE

### 2.1 Architecture Overview

```
┌─────────────────────────────────────────────────┐
│  USER BROWSER                                   │
│  React.js + Tailwind + Plotly.js                │
│  ┌─────────────────┬──────────────────────────┐ │
│  │ Left Panel      │ Right Panel              │ │
│  │ Step Controls   │ Graph + Stats + Table    │ │
│  └─────────────────┴──────────────────────────┘ │
│              │ HTTP/JSON                        │
└──────────────┼──────────────────────────────────┘
               ▼
┌─────────────────────────────────────────────────┐
│  FastAPI BACKEND (Python)                       │
│  Render.com Deployment                          │
│  ┌─────────────────────────────────────────┐   │
│  │ main.py — API Routes                    │   │
│  │ pipeline.py — Processing Functions      │   │
│  │ In-memory session store (dict)          │   │
│  └─────────────────────────────────────────┘   │
└─────────────────────────────────────────────────┘
```

### 2.2 API Communication Flow

```
Step 1: POST /api/upload          (multipart) → { session_id, columns, preview }
Step 2: (auto on upload)
Step 3: POST /api/select-columns  → { y_cols, plot }
Step 4: POST /api/roi             → { n_rows_kept, plot }
Step 5: POST /api/smooth          → { plot, before_trace }
Step 6: POST /api/baseline        → { plot, before_trace }
Step 7: POST /api/normalize       → { plot, preview_table }
Step 8: POST /api/mean-spectrum   → { plot (all + mean) }
Step 9: GET  /api/download/{id}   → CSV file stream
```

### 2.3 Session Management

Each browser session gets a UUID (8-char). All intermediate DataFrames are stored:
```python
sessions[session_id] = {
    "raw_df": pd.DataFrame,
    "x_raw": pd.Series,
    "intensity_raw": pd.DataFrame,
    "x_roi": pd.Series,
    "spectra_roi": pd.DataFrame,
    "spectra_smooth": pd.DataFrame,
    "spectra_baseline": pd.DataFrame,
    "spectra_normalized": pd.DataFrame,
    "mean_spectrum": pd.Series,
}
```

---

## PART 3: FOLDER STRUCTURE

### Backend
```
backend/
├── main.py              # FastAPI app, all routes
├── pipeline.py          # Pure processing functions (stateless)
├── requirements.txt     # Python dependencies
└── render.yaml          # Render deployment config
```

### Frontend
```
frontend/
├── public/
│   └── favicon.ico
├── src/
│   ├── App.jsx              # Root — routes between Landing/Dashboard
│   ├── api.js               # All backend calls centralized
│   ├── pages/
│   │   ├── LandingPage.jsx  # Hero, features, pipeline overview
│   │   └── Dashboard.jsx    # Main tool UI
│   └── components/
│       ├── StepCard.jsx     # Pipeline step accordion card
│       ├── ProgressBar.jsx  # Top step indicator
│       ├── StatsRow.jsx     # 4 metric cards
│       ├── DataTable.jsx    # Preview table
│       └── Toast.jsx        # Notification
├── index.html
├── tailwind.config.js
├── vite.config.js
└── package.json
```

---

## PART 4: DEPLOYMENT GUIDE

### 4.1 Backend → Render

1. Push your `backend/` folder to a GitHub repository.

2. Go to https://render.com → New → Web Service

3. Connect your GitHub repo

4. Configure:
   ```
   Name:         spectralab-api
   Environment:  Python 3
   Build Command: pip install -r requirements.txt
   Start Command: uvicorn main:app --host 0.0.0.0 --port $PORT
   ```

5. Add environment variable (optional):
   ```
   ALLOWED_ORIGINS = https://your-vercel-app.vercel.app
   ```

6. Deploy. Your API will be at: `https://spectralab-api.onrender.com`

7. Update CORS in `main.py`:
   ```python
   allow_origins=["https://your-vercel-app.vercel.app"]
   ```

---

### 4.2 Frontend → Vercel

1. Push `frontend/` folder to GitHub

2. Go to https://vercel.com → New Project → Import GitHub repo

3. Framework: Vite

4. Add Environment Variable:
   ```
   VITE_API_URL = https://spectralab-api.onrender.com
   ```

5. Deploy. Your app will be at: `https://spectralab.vercel.app`

---

### 4.3 Local Development

```bash
# BACKEND
cd backend
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# FRONTEND (new terminal)
cd frontend
npm install
npm run dev
# Open: http://localhost:5173
```

---

### 4.4 render.yaml (optional IaC)

```yaml
services:
  - type: web
    name: spectralab-api
    env: python
    buildCommand: pip install -r requirements.txt
    startCommand: uvicorn main:app --host 0.0.0.0 --port $PORT
    envVars:
      - key: PYTHON_VERSION
        value: 3.11.0
```

---

## PART 5: PACKAGE.JSON

```json
{
  "name": "spectralab-frontend",
  "version": "1.0.0",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "react-plotly.js": "^2.6.0",
    "plotly.js": "^2.27.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.2.1",
    "tailwindcss": "^3.4.1",
    "autoprefixer": "^10.4.17",
    "postcss": "^8.4.35",
    "vite": "^5.1.4"
  }
}
```

---

## PART 6: PIPELINE FUNCTION MAP

| Step | Notebook Code | API Endpoint | Python Function |
|------|--------------|--------------|-----------------|
| Upload | `pd.read_csv()` | `POST /api/upload` | `convert_txt_to_df()` |
| Columns | `data.iloc[:, 0]` | `POST /api/select-columns` | manual split |
| ROI | `roi_mask = ...` | `POST /api/roi` | `apply_roi()` |
| Smooth | `savgol_filter(col, 7, 2)` | `POST /api/smooth` | `apply_savgol_smoothing()` |
| Baseline | `asls_baseline(col.values)` | `POST /api/baseline` | `apply_asls_baseline()` |
| Normalize | `MinMaxScaler()` | `POST /api/normalize` | `apply_normalization()` |
| Mean | `normalized_df.mean(axis=1)` | `POST /api/mean-spectrum` | `calculate_mean_spectrum()` |
| Export | `data.to_csv()` | `GET /api/download/{id}` | StreamingResponse |

---

## PART 7: FUTURE IMPROVEMENTS

- **Multi-file batch processing** — upload many TXT files, process all together
- **Peak detection** — automatic peak finding with scipy.signal.find_peaks
- **PCA / dimensionality reduction** — for comparing spectra across samples
- **Session persistence** — Redis instead of in-memory dict
- **User accounts** — save and reload sessions
- **Real-time collaboration** — share pipeline state via URL
- **Dark mode** — already uses CSS variables, trivial to add
