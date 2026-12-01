import React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from "recharts";
import { colors } from "./api";
export default function Charts({ type, data }) {
  const style = {
    background: "var(--card)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    color: "var(--text)",
  };
  if (type === "pie")
    return (
      <>
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius={65}
                outerRadius={90}
                paddingAngle={3}
                stroke="none">
                {data.map((x) => (
                  <Cell key={x.name} fill={colors[x.name]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(v) => `${Math.round(v)} seconds`}
                contentStyle={style}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="state-legend">
          {data.map((x) => (
            <span key={x.name}>
              <i style={{ background: colors[x.name] }} />
              {x.name} · {Math.round(x.value)}s
            </span>
          ))}
        </div>
      </>
    );
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height="100%">
        {type === "bar" ? (
          <BarChart data={data}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#94a3b8" }} />
            <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
            <Tooltip contentStyle={style} />
            <Bar dataKey="minutes" fill="#818cf8" radius={[5, 5, 0, 0]} />
          </BarChart>
        ) : (
          <AreaChart data={data}>
            <defs>
              <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#818cf8" stopOpacity={0.3} />
                <stop offset="1" stopColor="#818cf8" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="4 4"
            />
            <XAxis
              dataKey="t"
              tickFormatter={(v) =>
                new Date(v * 1000)[type === "trend" ? "toLocaleDateString" : "toLocaleTimeString"]([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              }
              minTickGap={50}
              tick={{ fontSize: 11, fill: "#94a3b8" }}
            />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} />
            <Tooltip
              labelFormatter={(v) => new Date(v * 1000).toLocaleString()}
              contentStyle={style}
            />
            <Area
              type="monotone"
              dataKey="score"
              connectNulls={false}
              stroke="#818cf8"
              fill="url(#area)"
              strokeWidth={2}
              dot={false}
            />
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
