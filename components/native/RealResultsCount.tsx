"use client";

import { useEffect, useState } from "react";

type ResultStats = {
  resultsLast7Days: number;
  windowDays: number;
};

export function RealResultsCount() {
  const [stats, setStats] = useState<ResultStats | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadStats() {
      try {
        const response = await fetch("/api/_site/stats", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Result count unavailable");
        const data = await response.json() as Partial<ResultStats>;
        if (!Number.isSafeInteger(data.resultsLast7Days) || Number(data.resultsLast7Days) < 0 || data.windowDays !== 7) {
          throw new Error("Invalid result count");
        }
        setStats({ resultsLast7Days: Number(data.resultsLast7Days), windowDays: 7 });
      } catch (error) {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void loadStats();
    return () => controller.abort();
  }, []);

  if (unavailable) {
    return <p className="ap-real-results" role="status">The live seven-day result count is temporarily unavailable.</p>;
  }

  if (!stats) {
    return <p className="ap-real-results" role="status">Loading recent activity…</p>;
  }

  if (!stats.resultsLast7Days) return <p className="ap-real-results">No completed checks recorded in the last 7 days.</p>;

  return (
    <div className="ap-real-results" data-results-last-7-days={stats.resultsLast7Days}>
      <p><strong>{stats.resultsLast7Days.toLocaleString("en-US")}</strong> recorded proofreading {stats.resultsLast7Days === 1 ? "result" : "results"} in the last 7 days</p>
      <small>Counts completed checks, not individual writers.</small>
    </div>
  );
}
