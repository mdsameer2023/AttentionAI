import React from "react";
import { Chart } from "./App";

export default function Trends({sessions}) {
  const ordered=[...sessions].sort((a,b)=>a.started-b.started);
  const daily=new Map();
  for(const session of ordered){
    const day=new Date(session.started*1000).toLocaleDateString();
    daily.set(day,(daily.get(day)||0)+session.durations.Focused/60);
  }
  const dailyFocus=[...daily].map(([name,minutes])=>({name,minutes}));
  const score=ordered.map(session=>({t:session.started,score:session.average_score}));
  const duration=ordered.map(session=>({name:new Date(session.started*1000).toLocaleString(),minutes:session.duration/60}));
  return <div className="chart-grid">
    <section className="card"><div className="card-heading"><h2>Focused time by day (min)</h2></div>
      <Chart type="bar" data={dailyFocus}/></section>
    <section className="card"><div className="card-heading"><h2>Estimated score by session</h2></div>
      {score.some(row=>row.score!=null)?<Chart type="trend" data={score}/>:<p>Insufficient score data.</p>}</section>
    <section className="card"><div className="card-heading"><h2>Session duration (min)</h2></div>
      <Chart type="bar" data={duration}/></section>
  </div>;
}
