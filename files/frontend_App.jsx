// src/App.jsx
// SpectraLab — Main App Shell
// Manages pipeline state and routes between Landing and Dashboard

import { useState } from "react";
import LandingPage from "./pages/LandingPage";
import Dashboard from "./pages/Dashboard";

export default function App() {
  const [page, setPage] = useState("landing"); // "landing" | "dashboard"

  return (
    <div className="min-h-screen">
      {page === "landing" ? (
        <LandingPage onStart={() => setPage("dashboard")} />
      ) : (
        <Dashboard onHome={() => setPage("landing")} />
      )}
    </div>
  );
}
