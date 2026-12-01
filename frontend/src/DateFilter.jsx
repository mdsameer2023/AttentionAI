import React from "react";

export function dateQuery(range, from, to, now = new Date()) {
  const params = new URLSearchParams();
  const midnight = (value) => new Date(value + "T00:00:00");
  let start;
  let end;
  if (range === "custom") {
    if (from) start = midnight(from);
    if (to) {
      end = midnight(to);
      end.setDate(end.getDate() + 1);
    }
  } else if (range !== "all") {
    start = new Date(now);
    start.setHours(0, 0, 0, 0);
    end = new Date(start);
    end.setDate(end.getDate() + 1);
    start.setDate(start.getDate() - Number(range) + 1);
  }
  if (start) params.set("start", start.toISOString());
  if (end) params.set("end", end.toISOString());
  return params;
}

export function DateFilter({range, from, to, onChange, allowAll = false}) {
  return <div className="filters">
    <select aria-label="Date range" value={range} onChange={e=>onChange(e.target.value,from,to)}>
      {allowAll && <option value="all">All dates</option>}
      <option value="1">Today</option><option value="7">Last 7 days</option>
      <option value="30">Last 30 days</option><option value="custom">Custom range</option>
    </select>
    {range === "custom" && <>
      <input aria-label="Start date" type="date" value={from} onChange={e=>onChange(range,e.target.value,to)}/>
      <input aria-label="End date" type="date" min={from} value={to} onChange={e=>onChange(range,from,e.target.value)}/>
    </>}
  </div>;
}
