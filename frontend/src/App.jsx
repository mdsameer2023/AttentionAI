import {readCameraPreferences,readPreference,readTheme,writePreference} from "./browserPreferences";
import { DateFilter, dateQuery } from "./DateFilter";
import { downloadCsv } from "./api";
import Trends from './Trends';
import React, { useState, useEffect, lazy, Suspense } from "react";
import {
  Routes,
  Route,
  NavLink,
  Link,
  useLocation,
  useParams,
} from "react-router-dom";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Brain,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Focus,
  History,
  Info,
  LayoutDashboard,
  Menu,
  Moon,
  Pause,
  Play,
  ScanFace,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Target,
  Trash2,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import { api, BASE, duration, score, download, colors } from "./api";

import { Sessions, Details, SettingsPage, About } from "./Pages";
import Landing from "./Landing";
const Monitor = lazy(() => import("./Monitor"));
const Charts = lazy(() => import("./Charts"));
const nav = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/monitor", "Live Monitoring", ScanFace],
  ["/analytics", "Analytics", BarChart3],
  ["/sessions", "Session History", History],
  ["/reports", "Reports", Download],
  ["/settings", "Settings", Settings2],
  ["/about", "About", Info],
];
const fallback = {
  ear_threshold: 0.21,
  drowsy_seconds: 1.5,
  distraction_seconds: 2.5,
  sensitivity: 1,
  cooldown: 20,
  volume: 0.7,
  audio: true,
  fps: 10,
  mirror: true,
  resolution: 640,
  retention_days: 90,
  weights: [0.3, 0.25, 0.25, 0.2],
};
export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-icon">
        <Focus size={25} />
      </span>
      <span>
        Attention<span className="accent">AI</span>
      </span>
    </Link>
  );
}
export function Empty({
  title = "Your focus story starts here",
  text = "Start a monitoring session to see your real attention insights.",
  link = true,
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Activity size={29} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {link && (
        <Link className="button small" to="/monitor">
          <Play size={14} /> Start a session
        </Link>
      )}
    </div>
  );
}
export function Stat({ icon: Icon, label, value, sub, color = "purple" }) {
  return (
    <div className="stat card">
      <div className="stat-top">
        <span>{label}</span>
        <span className={`icon-box ${color}`}>
          <Icon size={19} />
        </span>
      </div>
      <strong>{value}</strong>
      <small>{sub}</small>
    </div>
  );
}
export function Badge({ state = "Unknown" }) {
  return (
    <span className="badge" style={{ color: colors[state] || "#a5b4fc" }}>
      <i style={{ background: "currentColor" }} />
      {state}
    </span>
  );
}
export function Chart({ type = "line", data = [] }) {
  return (
    <Suspense fallback={<div className="skeleton" role="status" aria-label="Loading" />}>
      <Charts type={type} data={data} />
    </Suspense>
  );
}
export function Heading({ eyebrow, title, text, children }) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
export default function App() {
  const [theme, setTheme] = useState(readTheme),
    [settings, setSettings] = useState(fallback),
    [toast, setToast] = useState(""),
    [drawer, setDrawer] = useState(false),
    [health, setHealth] = useState(null);
  const [cameraPreferences,setCameraPreferences]=useState(readCameraPreferences);
  const [reduced,setReduced]=useState(()=>readPreference("reduced-motion")==="true");
  const [settingsError,setSettingsError]=useState("");
  const location = useLocation();
  useEffect(() => {
    const preference = window.matchMedia?.("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = theme === "system"
        ? (preference?.matches ? "dark" : "light") : theme;
    };
    apply();
    writePreference("theme",theme);
    if (theme === "system") {
      preference?.addEventListener?.("change",apply);
      return ()=>preference?.removeEventListener?.("change",apply);
    }
  }, [theme]);
  useEffect(() => {
    if (readPreference("camera") !== null) writePreference("camera",null);
    api("/settings")
      .then(setSettings)
      .catch(e => setSettingsError(e.message));
    api("/health")
      .then(setHealth)
      .catch(() => setHealth({ status: "offline" }));
  }, []);
  useEffect(()=>{
    document.documentElement.dataset.motion=String(reduced);
    writePreference("reduced-motion",String(reduced));
  }, [reduced]);
  useEffect(() => {
    setDrawer(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(()=>{
    if(!drawer)return;
    const close=event=>{
      if(event.key!=="Escape")return;
      setDrawer(false);
      document.querySelector(".topbar .menu")?.focus();
    };
    document.addEventListener("keydown",close);
    return ()=>document.removeEventListener("keydown",close);
  },[drawer]);
  const toggle = () => setTheme((t) => (t === "dark" ? "light" : "dark"));
  const themeButton = (
    <button
      className="icon-button"
      aria-label="Toggle color theme"
      onClick={toggle}>
      {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
  function updateCameraPreferences(patch) {
    setCameraPreferences(previous=>({...previous,...patch}));
    if ("overlay" in patch) writePreference("attentionai.overlay",String(patch.overlay));
    if ("saveHistory" in patch) writePreference("attentionai.saveHistory",String(patch.saveHistory));
  }
  const common = {settings:{...settings,...cameraPreferences},setSettings,notify:setToast,theme,setTheme,
    reduced,setReduced,updateCameraPreferences,settingsError,clearSettingsError:()=>setSettingsError("")};
  return (
    <>
      {location.pathname === "/" ? (
        <Landing themeButton={themeButton} />
      ) : (
        <div className="app-shell">
          <a className="skip-link" href="#workspace-content">Skip to content</a>
          {drawer && (
            <button
              className="scrim"
              aria-label="Close navigation"
              onClick={() => setDrawer(false)}
            />
          )}
          <aside className={`sidebar ${drawer ? "open" : ""}`}>
            <Brand />
            <div className="workspace-label">PERSONAL WORKSPACE</div>
            <nav id="workspace-navigation" aria-label="Workspace navigation">
              {nav.map(([path, label, Icon], i) => (
                <NavLink
                  key={path}
                  to={path}
                  className={({ isActive }) =>
                    `${isActive ? "active" : ""} ${i === 5 ? "nav-divider" : ""}`
                  }>
                  <Icon size={19} />
                  {label}
                  {path === "/monitor" && <span className="live-dot" />}
                </NavLink>
              ))}
            </nav>
            <div className="sidebar-bottom">
              <div className="privacy-mini">
                <ShieldCheck size={19} />
                <div>
                  <b>Private by design</b>
                  <small>Processed on your machine</small>
                </div>
              </div>
              <div className="profile">
                <span className="avatar">Y</span>
                <div>
                  <b>Your study space</b>
                  <small>Personal workspace</small>
                </div>
                <Sparkles size={16} />
              </div>
            </div>
          </aside>
          <div className="workspace">
            <header className="topbar">
              <div className="breadcrumbs">
                <button
                  className="icon-button menu"
                  aria-label="Open navigation" aria-expanded={drawer} aria-controls="workspace-navigation"
                  onClick={() => setDrawer(true)}>
                  <Menu size={20} />
                </button>
                <span>Workspace</span>
                <ChevronRight size={14} />
                <b>
                  {nav.find(([p]) => location.pathname.startsWith(p))?.[1] ||
                    "Session details"}
                </b>
              </div>
              <div className="top-actions">
                <span className="backend-state">
                  <i
                    className={
                      health?.status === "ok" ? "live-dot" : "offline-dot"
                    }
                  />
                  {health?.status === "ok"
                    ? "Local engine connected"
                    : "Engine offline"}
                </span>
                {themeButton}
                <span className="avatar small-avatar">Y</span>
              </div>
            </header>
            <main id="workspace-content" tabIndex={-1} className="main">
              <Routes>
                <Route
                  path="/dashboard"
                  element={<Overview notify={setToast} />}
                />
                <Route path="/monitor" element={<Suspense fallback={<div className="skeleton" role="status" aria-label="Loading" />}><Monitor {...common} /></Suspense>} />
                <Route
                  path="/analytics"
                  element={<Overview analytics notify={setToast} />}
                />
                <Route
                  path="/sessions"
                  element={<Sessions notify={setToast} />}
                />
                <Route
                  path="/sessions/:id"
                  element={<Details notify={setToast} />}
                />
                <Route
                  path="/reports"
                  element={<Sessions reports notify={setToast} />}
                />
                <Route
                  path="/settings"
                  element={<SettingsPage {...common} settings={settings} cameraPreferences={cameraPreferences} />}
                />
                <Route path="/about" element={<About />} />
                <Route
                  path="*"
                  element={
                    <Empty
                      title="This page doesn’t exist"
                      text="Use the navigation to return to your workspace."
                    />
                  }
                />
              </Routes>
            </main>
            <footer className="workspace-footer">
              <span>
                AttentionAI · A little awareness. A better study session.
              </span>
              <Link to="/about">
                Privacy & limitations <ArrowUpRight size={12} />
              </Link>
            </footer>
          </div>
        </div>
      )}
      {toast && (
        <div role="status" className="toast">
          <Info size={18} />
          <span>{toast}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </>
  );
}
function Overview({ analytics = false, notify }) {
  const [summary, setSummary] = useState(null),
    [sessions, setSessions] = useState([]),
    [timeline, setTimeline] = useState([]),
    [range, setRange] = useState("30"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const query = `?${dateQuery(range, from, to)}`;
    Promise.all([
      api("/analytics/summary" + query),
      api("/analytics/history" + query),
      api("/analytics/timeline" + query),
    ])
      .then(([s, h, t]) => {
        if (alive) {
          setSummary(s);
          setSessions(h);
          setTimeline(t);
          setError("");
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [range, from, to]);
  const s = summary;
  return (
    <>
      <Heading
        eyebrow={analytics ? "THE BIGGER PICTURE" : "MAKE ROOM FOR FOCUS"}
        title={
          analytics ? "Your attention, in perspective." : "Attention Dashboard"
        }
        text={
          analytics
            ? "Discover patterns. Build a study rhythm that works for you."
            : "A clearer picture of your focus. One study session at a time."
        }>
        <Link to="/monitor" className="button">
          <Play size={16} /> Start Monitoring
        </Link>
      </Heading>
      <div className="filter-row">
        <span>
          <Calendar size={15} />{" "}
          {new Date().toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </span>
        <DateFilter range={range} from={from} to={to} onChange={(value,start,end)=>{
          setRange(value);setFrom(start);setTo(end);
        }}/>
      </div>
      {error && (
        <div role="alert" className="notice">
          Unable to load analytics: {error}. Check that the backend is running.
        </div>
      )}
      <div className="stats-grid">
        <Stat
          icon={Target}
          label="Attention score"
          value={score(s?.average_score)}
          sub={`${s?.scored_sessions ?? 0} scored sessions`}
        />
        <Stat
          icon={Clock}
          label="Total focus time"
          value={duration(s?.durations?.Focused)}
          sub="Time spent in a focused state"
          color="green"
        />
        <Stat
          icon={Zap}
          label="Distractions"
          value={s?.distractions ?? "—"}
          sub="Sustained attention shifts"
          color="amber"
        />
        <Stat
          icon={Activity}
          label="Longest focus streak"
          value={duration(s?.longest_streak)}
          sub="Your best uninterrupted stretch"
          color="cyan"
        />
      </div>
      {!sessions.length && (
        <div className="welcome-banner">
          <div className="banner-orb">
            <Focus size={35} />
          </div>
          <div>
            <span className="eyebrow">A FRESH START</span>
            <h2>Your next great study session starts here.</h2>
            <p>
              Turn on your camera, find your focus, and let the insights follow.
            </p>
          </div>
          <Link to="/monitor" className="button secondary">
            Let’s get started <ArrowRight size={16} />
          </Link>
        </div>
      )}
      <div className="chart-grid">
        <section className="card">
          <div className="card-heading">
            <div>
              <h2>Attention over time</h2>
              <p>Your focus, moment by moment</p>
            </div>
            <span className="legend">
              <i /> Attention score
            </span>
          </div>
          {timeline.some((x) => x.score != null) ? (
            <Chart data={timeline} />
          ) : (
            <Empty
              title="A clearer view is on its way"
              text="Your attention timeline will appear after your first session."
            />
          )}
        </section>
        <section className="card">
          <div className="card-heading">
            <div>
              <h2>Attention breakdown</h2>
              <p>Every moment tells a story</p>
            </div>
            <span className="icon-box purple">
              <Eye size={17} />
            </span>
          </div>
          {s?.duration ? (
            <Chart
              type="pie"
              data={Object.entries(s.durations).map(([name, value]) => ({
                name,
                value,
              }))}
            />
          ) : (
            <div className="donut-empty">
              <div className="donut">
                <span>
                  —<small>No data yet</small>
                </span>
              </div>
              <div className="state-legend">
                {Object.keys(colors).map((k) => (
                  <span key={k}>
                    <i style={{ background: colors[k] }} />
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
      <div className="stats-grid secondary-stats">
        <Stat
          icon={Eye}
          label="Drowsiness events"
          value={s?.drowsiness ?? "—"}
          sub="Prolonged eye closures"
          color="red"
        />
        <Stat
          icon={Clock}
          label="Session time"
          value={duration(s?.duration)}
          sub="Excludes paused periods"
        />
        <Stat
          icon={ScanFace}
          label="Observation coverage"
          value={`${Math.round(s?.coverage || 0)}%`}
          sub="Unknown time is excluded from scores"
          color="cyan"
        />
        <Stat
          icon={History}
          label="Study sessions"
          value={s?.sessions ?? "—"}
          sub="Recorded in this date range"
          color="green"
        />
      </div>
      {analytics && sessions.length > 0 && (
        <div className="chart-grid">
          <section className="card">
            <div className="card-heading">
              <h2>Focus duration by session</h2>
            </div>
            <Chart
              type="bar"
              data={sessions.map((x) => ({
                name: new Date(x.started * 1000).toLocaleDateString(),
                minutes: x.durations.Focused / 60,
              }))}
            />
          </section>
          <section className="card">
            <div className="card-heading">
              <h2>Focus streak trend</h2>
            </div>
            <Chart
              type="bar"
              data={sessions.map((x) => ({
                name: new Date(x.started * 1000).toLocaleDateString(),
                minutes: x.longest_streak / 60,
              }))}
            />
          </section>
        </div>
      )}
      {analytics && sessions.length > 0 && <>
        <div className="stats-grid">
          <Stat icon={Clock} label="Monitored duration" value={duration(s?.duration)} sub={`${s?.sessions ?? 0} saved sessions`}/>
          <Stat icon={Clock} label="Valid observation time" value={duration(s?.valid_observation_seconds)} />
          <Stat icon={Clock} label="Unknown time" value={duration(s?.durations?.Unknown)} />
          <Stat icon={Clock} label="Unobserved time" value={duration(s?.unobserved_seconds)} />
        </div>
        <Trends sessions={sessions}/>
      </>}
<section className="card">
        <div className="card-heading">
          <div>
            <h2>Recent sessions</h2>
            <p>Small steps toward more intentional study</p>
          </div>
          <Link className="text-link" to="/sessions">
            View all <ArrowUpRight size={15} />
          </Link>
        </div>
        {sessions.length ? (
          <SessionTable rows={sessions.slice(0, 5)} notify={notify} />
        ) : (
          <div className="empty-row">
            <span className="icon-box">
              <History size={24} />
            </span>
            <div>
              <h3>No sessions just yet</h3>
              <p>Your completed study sessions will live here.</p>
            </div>
            <Link to="/monitor" className="text-link">
              Start your first session <ArrowRight size={16} />
            </Link>
          </div>
        )}
      </section>
      <div className="privacy-strip">
        <ShieldCheck size={18} />
        <span>
          <b>Your focus is personal.</b> Camera frames stay on your machine.
          Only session statistics are saved.
        </span>
        <Link to="/about">Learn more</Link>
      </div>
    </>
  );
}
export function SessionTable({ rows, onDelete, notify }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Session</th>
            <th>Duration</th>
            <th>Focus score</th>
            <th>Focused time</th>
            <th>Distracted</th><th>Drowsy</th><th>Longest streak</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <td>
                <Link to={`/sessions/${s.id}`}>
                  <b>
                    {new Date(s.started * 1000).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </b>
                  <small>
                    {new Date(s.started * 1000).toLocaleTimeString()} ·{" "}
                    {s.id.slice(0, 8)}
                  </small>
                </Link>
              </td>
              <td>{duration(s.duration)}</td>
              <td>
                <span className="score-pill">{s.average_score==null ? "Insufficient data" : score(s.average_score)}</span>
              </td>
              <td>{duration(s.durations.Focused)}</td>
              <td>{duration(s.durations.Distracted)}</td><td>{duration(s.durations.Drowsy)}</td><td>{duration(s.longest_streak)}</td>
              <td>
                <span className="badge">{s.status}</span>
              </td>
              <td>
                <div className="row">
                  <Link
                    className="icon-button"
                    aria-label="View session"
                    to={`/sessions/${s.id}`}>
                    <ArrowUpRight size={17} />
                  </Link>
                  <button className="icon-button" aria-label="Export session CSV"
                    onClick={()=>downloadCsv(`/export/sessions/${s.id}.csv`,"attention-session.csv").catch(e=>notify?.(e.message))}>
                    <Download size={17} />
                  </button>
                  {onDelete && (
                    <button
                      className="icon-button danger"
                      disabled={!["ended","interrupted"].includes(s.status)}
                      aria-label="Delete session"
                      onClick={() => onDelete(s.id)}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
