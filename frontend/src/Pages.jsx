import AlertControls from "./AlertControls";
import React, { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bell,
  Brain,
  Camera,
  Check,
  Clock,
  Download,
  Eye,
  Info,
  ScanFace,
  Search,
  ShieldCheck,
  Sun,
  Target,
  Trash2,
  Volume2,
  Focus,
} from "lucide-react";
import { api, duration, score, download, colors } from "./api";
import { DateFilter, dateQuery } from "./DateFilter";
import { downloadCsv } from "./api";
import { Heading, Empty, Stat, Chart, Badge, SessionTable } from "./App";
export function Sessions({ notify, reports = false }) {
  const [rows, setRows] = useState(null),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("newest"),
    [status, setStatus] = useState("all"),
    [deleting, setDeleting] = useState(null),
    [error, setError] = useState("");
  const [range,setRange]=useState(["all","",""]);
  const [page,setPage]=useState(0), [hasMore,setHasMore]=useState(false);
  const [revision,reload]=useState(0);
  const params=dateQuery(...range);
  if (status !== "all") params.set("status",status);
  params.set("sort",sort);
  if (search.trim()) params.set("search",search.trim());
  const query=params.toString();
  useEffect(()=>{
    let current=true;
    setRows(null);
    setError("");
    api(`/sessions?${query}&limit=20&offset=${page*20}`).then(data=>{
      if (!current) return;
      if (!data.items.length && page>0) {setPage(page-1);return}
      setRows(data.items);
      setHasMore(data.has_more);
    }).catch(e=>{if(current)setError(e.message)});
    return ()=>{current=false};
  },[query,page,revision]);
  async function exportAll() {
    try {await downloadCsv(`/export/sessions.csv?${query}`,"attention-sessions.csv")}
    catch(e){notify(e.message)}
  }
  return (
    <>
      <Heading
        eyebrow={reports ? "TURN INSIGHTS INTO ACTION" : "YOUR STUDY JOURNEY"}
        title={reports ? "Reports & exports" : "Session History"}
        text={
          reports
            ? "Your attention insights, ready to take with you."
            : "Every session is a step toward understanding your focus."
        }>
        <button
          className="button secondary"
          onClick={exportAll}>
          <Download size={16} /> Export Analytics CSV
        </button>
      </Heading>
      <section className="card">
        <div className="card-heading">
          <div className="search">
            <Search size={17} />
            <input
              aria-label="Search sessions" maxLength={100}
              placeholder="Search session ID…"
              value={search}
              onChange={(e) => {setSearch(e.target.value);setPage(0)}}
            />
          </div>
          <div className="filters">
            <select
              aria-label="Filter status"
              value={status}
              onChange={(e) => {setStatus(e.target.value);setPage(0)}}>
              <option value="all">All sessions</option>
              <option value="ended">Completed</option>
              <option value="paused">Paused</option>
              <option value="interrupted">Interrupted</option>
              <option value="running">Running</option>
            </select>
            <select
              aria-label="Sort sessions"
              value={sort}
              onChange={(e) => {setSort(e.target.value);setPage(0)}}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>
        <DateFilter range={range[0]} from={range[1]} to={range[2]} allowAll onChange={(...next)=>{setRange(next);setPage(0)}}/>
        {error ? (
          <div className="notice">
            {error}
            <button
              onClick={() => {
                setError("");
                reload(value=>value+1);
              }}>
              Retry
            </button>
          </div>
        ) : rows === null ? (
          <div className="skeleton" role="status" aria-label="Loading session data" />
        ) : rows.length ? (
          <>
            <SessionTable rows={rows} onDelete={setDeleting} notify={notify} />
            <nav className="filters" aria-label="Session pages">
              <button className="button secondary small" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
              <span>Page {page+1}</span>
              <button className="button secondary small" disabled={!hasMore} onClick={()=>setPage(page+1)}>Next</button>
            </nav>
          </>
        ) : (
          <Empty
            title={
              (status !== "all" || range[0] !== "all" || search)
                ? "No matching sessions"
                : "Your study journal is a blank page"
            }
            text={
              rows.length
                ? "Try a different search or filter."
                : "Complete your first session to start building your focus history."
            }
          />
        )}
      </section>
      {deleting && (
        <Confirm
          title="Delete this session?"
          text="This permanently removes its measurements and report from this computer."
          cancel={() => setDeleting(null)}
          confirm={async () => {
            try {
              await api(`/sessions/${deleting}`, "DELETE");
              setDeleting(null);
              reload(value=>value+1);
              notify("Session deleted.");
            } catch (e) {
              notify(e.message);
            }
          }}
        />
      )}
    </>
  );
}
export function Details({ notify }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [deleting,setDeleting]=useState(false);
  const [revision,reload]=useState(0);
  const [s, setS] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let current=true;
    setError("");
    setS(null);
    api(`/sessions/${id}`)
      .then(value=>{if(current)setS(value)})
      .catch((e) => {
        if(!current)return;
        setError(e.message);
        notify(e.message);
      });
    return ()=>{current=false};
  }, [id,revision]);
  if (error) return <div className="notice" role="alert">{error} <button onClick={()=>reload(value=>value+1)}>Retry</button></div>;
  if (!s) return <div className="skeleton" role="status" aria-label="Loading session data" />;
  return (
    <>
      <Heading
        eyebrow="SESSION REPORT"
        title={new Date(s.started * 1000).toLocaleDateString(undefined, {
          dateStyle: "long",
        })}
        text={`${s.id} · ${s.status}`}>
        <Link className="button secondary small" to="/sessions">Back to Sessions</Link>
        <button className="button" onClick={()=>downloadCsv(`/export/sessions/${id}.csv`,"attention-session.csv").catch(e=>notify(e.message))}>
          <Download size={16} /> Export Session CSV
        </button>
        <button className="button secondary small" disabled={!["ended","interrupted"].includes(s.status)}
          onClick={()=>setDeleting(true)}>Delete Session</button>
        <button
          className="button secondary"
          onClick={() =>
            download(
              `session-${id}.json`,
              JSON.stringify(s, null, 2),
              "application/json",
            )
          }>
          Download Summary
        </button>
      </Heading>
      <div className="stats-grid">
        <Stat
          icon={Target}
          label="Average attention"
          value={s.average_score == null ? "Insufficient data" : score(s.average_score)}
          sub={`${s.coverage}% score coverage`}
        />
        <Stat
          icon={Clock}
          label="Session duration"
          value={duration(s.duration)}
          sub={`${new Date(s.started * 1000).toLocaleTimeString()} → ${s.ended ? new Date(s.ended * 1000).toLocaleTimeString() : "In progress"}`}
        />
        <Stat
          icon={Activity}
          label="Longest focus streak"
          value={duration(s.longest_streak)}
          sub={`${s.distractions} distractions`}
        />
        <Stat
          icon={Bell}
          label={s.source==="monitoring"?"Total blinks":"Alert events"}
          value={s.source==="monitoring"?(s.total_blinks??0):s.alerts}
          sub={`${s.drowsiness} drowsiness events`}
        />
      </div>
      <div className="chart-grid">
        {s.source !== "monitoring" && (
        <section className="card">
          <div className="card-heading">
            <h2>Attention timeline</h2>
          </div>
          {s.samples.length ? (
            <Chart data={s.samples} />
          ) : (
            <Empty link={false} />
          )}
        </section>)}
        <section className="card">
          <div className="card-heading">
            <h2>Time by attention state</h2>
          </div>
          <Chart
            type="pie"
            data={Object.entries(s.durations).map(([name, value]) => ({
              name,
              value,
            }))}
          />
        </section>
      </div>
      <section className="card">
        <div className="card-heading">
          <h2>Session activity</h2>
          {s.source === "monitoring" && <p>{duration(s.unobserved_time)} unobserved. Events show supported intervals.</p>}
        </div>
        <div className="timeline">
          {s.samples
            .filter((x, i, a) => s.source === "monitoring" || !i || x.state !== a[i - 1].state)
            .map((x, i) => (
              <div key={i}>
                <i style={{ background: colors[x.state] }} />
                <strong>{x.reason?.replaceAll("_"," ").toLowerCase() || x.state}</strong>
                <Badge state={x.state} />
                <time>{s.source === "monitoring" && `${new Date((x.t-x.dt)*1000).toLocaleTimeString()} – `}{new Date(x.t * 1000).toLocaleTimeString()}</time>
              </div>
            ))}
        </div>
      </section>
      {deleting && <Confirm title="Delete this session?" text="This removes its summary and events from this computer."
        cancel={()=>setDeleting(false)} confirm={async()=>{
          try {await api(`/sessions/${id}`,"DELETE");navigate("/sessions");notify("Session deleted.")}
          catch(e){notify(e.message)}
        }}/>}
    </>
  );
}
function Confirm({ title, text, cancel, confirm }) {
  const [pending,setPending]=useState(false);
  const [failure,setFailure]=useState("");
  const dialog=React.useRef(null);
  const cancelButton=React.useRef(null);
  const opener=React.useRef(document.activeElement);
  const dismiss=React.useRef(cancel);
  dismiss.current=cancel;
  useEffect(()=>{
    cancelButton.current?.focus();
    return ()=>{if(opener.current?.isConnected)opener.current.focus()};
  },[]);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape" && !pending) dismiss.current();
      if (e.key === "Tab") {
        const els = [...dialog.current.querySelectorAll("button:not(:disabled)")];
        const first = els[0],
          last = els.at(-1);
        if (!first) {e.preventDefault();return}
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [pending]);
  return (
    <div className="modal-backdrop">
      <div
        className="modal card"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}>
        <span className="icon-box red">
          <Trash2 />
        </span>
        <h2>{title}</h2>
        <p>{text}</p>
        {failure && <p role="alert">{failure}</p>}
        <div className="row">
          <button ref={cancelButton} disabled={pending} className="button secondary" onClick={cancel}>
            Cancel
          </button>
          <button className="button danger-button" disabled={pending} onClick={async()=>{
            setPending(true);
            setFailure("");
            try{await confirm()}
            catch(error){setFailure(error.message)}
            finally{setPending(false)}
          }}>
            Delete permanently
          </button>
        </div>
      </div>
    </div>
  );
}
export function SettingsPage({settings,setSettings,notify,theme,setTheme,reduced,setReduced,
  cameraPreferences,updateCameraPreferences,settingsError,clearSettingsError}) {
  const [draft,setDraft]=useState(settings);
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>setDraft(settings),[settings]);

  async function save() {
    setBusy(true);
    setError("");
    try {
      setSettings(await api("/settings","PUT",draft));
      clearSettingsError();
      notify("Preferences saved.");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const field=(key,label,min,max,step=1)=>(
    <label className="setting-row"><span>{label}</span>
      <div className="range">
        <input aria-label={label} type="range" min={min} max={max} step={step}
          value={draft[key] ?? min} onChange={event=>setDraft({...draft,[key]:Number(event.target.value)})}/>
        <output>{draft[key] ?? min}</output>
      </div>
    </label>
  );
  const check=(key,label)=>(
    <label className="setting-row"><span>{label}</span>
      <input type="checkbox" checked={Boolean(draft[key])}
        onChange={event=>setDraft({...draft,[key]:event.target.checked})}/>
    </label>
  );

  return <>
    <Heading eyebrow="MAKE IT YOURS" title="Settings" text="Manage your camera, alerts, appearance, and saved sessions.">
      <button className="button" disabled={busy} onClick={save}>
        <Check size={16}/> {busy?"Saving…":"Save preferences"}
      </button>
    </Heading>
    {settingsError && <p className="notice" role="alert">Saved settings could not be loaded. Try reloading once the local backend is available.</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="settings-grid">
      <section className="card settings-card">
        <h2><Sun size={20}/> Appearance</h2>
        <label className="setting-row"><span>Color theme</span>
          <select value={theme} onChange={e=>setTheme(e.target.value)}>
            <option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option>
          </select>
        </label>
        <label className="setting-row"><span>Reduce motion</span>
          <input type="checkbox" checked={reduced} onChange={e=>setReduced(e.target.checked)}/>
        </label>
        <button className="button secondary small" onClick={()=>{setTheme("dark");setReduced(false)}}>Restore appearance defaults</button>
      </section>
      <section className="card settings-card">
        <h2><Camera size={20}/> Camera & monitoring</h2>
        {field("resolution","Capture resolution (width)",320,1280,160)}
        {field("fps","Processing frames per second",1,15)}
        {check("mirror","Mirror camera preview")}
        <label className="setting-row"><span>Show landmark overlay by default</span>
          <input type="checkbox" checked={cameraPreferences.overlay}
            onChange={e=>updateCameraPreferences({overlay:e.target.checked})}/>
        </label>
        {field("ear_threshold","Eye closure threshold",.1,.4,.01)}
        <p className="helper">Select a camera in Live Monitoring. The choice lasts while that page is open. Resolution applies on the next camera start. Calibrate with one face visible and both eyes naturally open.</p>
        <div className="filters">
          <Link className="text-link" to="/monitor">Camera selection and calibration <ArrowRight size={15}/></Link>
          <button className="button secondary small" onClick={()=>{
            setDraft({...draft,resolution:640,fps:10,mirror:true,ear_threshold:.21});
            updateCameraPreferences({overlay:true});
          }}>Restore camera defaults</button>
        </div>
      </section>
      <AlertControls active={false} />
      <section className="card settings-card">
        <h2><ShieldCheck size={20}/> Privacy & data</h2>
        <p>Camera access starts after you enable it and grant permission. The local Flask backend processes frames temporarily. Saved history contains session summaries and coarse attention events. Audio is generated in the browser.</p>
        <label className="setting-row"><span>Save new monitoring sessions on this browser</span>
          <input type="checkbox" checked={cameraPreferences.saveHistory}
            onChange={e=>updateCameraPreferences({saveHistory:e.target.checked})}/>
        </label>
        {check("retention_enabled","Automatically delete old sessions")}
        {draft.retention_enabled && field("retention_days","Session retention (days)",1,365)}
        <p className="helper">With retention enabled, saving preferences or starting a saved session removes eligible older records. Change camera permission in the browser's site settings.</p>
        <div className="filters">
          <button className="button secondary small" onClick={()=>downloadCsv("/export/sessions.csv","attention-sessions.csv").catch(e=>setError(e.message))}>
            <Download size={16}/> Download history
          </button>
          <Link className="text-link" to="/sessions">Manage individual sessions <ArrowRight size={15}/></Link>
          <button className="button secondary danger" onClick={()=>setConfirm(true)}>
            <Trash2 size={16}/> Delete all session data
          </button>
        </div>
      </section>
      <details className="card settings-card">
        <summary>Legacy client preferences</summary>
        <p className="helper">These settings apply to legacy clients using the original monitoring protocol.</p>
          {field("sensitivity", "Sensitivity", 0.5, 2, 0.1)}
          {field(
            "distraction_seconds",
            "Distraction delay (seconds)",
            0.5,
            15,
            0.5,
          )}
          {field("drowsy_seconds", "Drowsiness delay (seconds)", 0.5, 5, 0.1)}
          {check("audio", "Enable spoken alerts")}
          {field("volume", "Alert volume", 0, 1, 0.1)}
          {field("cooldown", "Alert cooldown (seconds)", 5, 120, 5)}
          <button
            className="button secondary small"
            onClick={() => {
              if (!("speechSynthesis" in window))
                return notify(
                  "Speech synthesis is unavailable in this browser.",
                );
              const u = new SpeechSynthesisUtterance(
                "Your focus space is ready.",
              );
              u.volume = draft.volume;
              speechSynthesis.speak(u);
            }}>
            Test alert
          </button>
          {[
            "Gaze alignment",
            "Head alignment",
            "Eye openness",
            "Sustained attention",
          ].map((label, i) => (
            <label key={label} className="setting-row">
              <span>{label}</span>
              <input
                aria-label={`${label} weight`}
                type="number"
                min="0"
                max="1"
                step=".05"
                value={draft.weights[i]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    weights: draft.weights.map((v, j) =>
                      i === j ? Number(e.target.value) : v,
                    ),
                  })
                }
              />
            </label>
          ))}
      </details>
    </div>
    {confirm && <Confirm title="Delete all session data?"
      text="This permanently removes all saved sessions and events. Stop active sessions before deleting."
      cancel={()=>setConfirm(false)}
      confirm={async()=>{
        const active=await api("/sessions?status=running&limit=1");
          const paused=await api("/sessions?status=paused&limit=1");
          if(active.items.length||paused.items.length)throw new Error("End active and paused sessions before deleting history.");
          await api("/sessions","DELETE");
          setConfirm(false);
          notify("All session data deleted.");
      }}/>}
  </>;
}
export function About() {
  return (
    <>
      <Heading
        eyebrow="AWARENESS, NOT JUDGMENT"
        title="A better relationship with focus."
        text="AttentionAI helps you notice your study patterns and make space for better habits."
      />
      <div className="about-hero card">
        <span className="brand-icon">
          <Focus size={40} />
        </span>
        <h2>
          Understand your attention.
          <br />
          <span className="gradient-text">Study on your own terms.</span>
        </h2>
        <p>
          Real-time computer vision looks for eye closure, estimated gaze, and
          head movement. Temporal filters turn these observations into
          approximate behavioral indicators you can reflect on.
        </p>
      </div>
      <div className="settings-grid">
        {[
          [
            ShieldCheck,
            "Your privacy comes first",
            "Camera permission is explicit. The default Python backend runs locally, and raw frames are never written to disk. SQLite stores only session statistics. Remote hosting would send frames to that server and must be disclosed before use.",
          ],
          [
            Brain,
            "Built with thoughtful technology",
            "React, Vite, Tailwind, Recharts, Flask, Socket.IO, SQLite, MediaPipe Face Landmarker, NumPy, and OpenCV work together to make your sessions observable.",
          ],
          [
            Eye,
            "Estimates, with limitations",
            "Attention scores are not scientifically validated measures of learning or concentration. Lighting, glasses, occlusion, camera quality, and individual differences affect results. Drowsiness indicators are not medical diagnoses.",
          ],
          [
            Target,
            "Designed for self-reflection",
            "Use your history to notice patterns, take breaks, and experiment with study routines. This is a personal awareness tool, not an exam proctoring system or a basis for evaluating other people.",
          ],
        ].map(([Icon, title, text]) => (
          <section className="card settings-card" key={title}>
            <h2>
              <Icon size={21} />
              {title}
            </h2>
            <p>{text}</p>
          </section>
        ))}
      </div>
    </>
  );
}
