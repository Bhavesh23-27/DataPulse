import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, Database, FileSpreadsheet, Layers3, Plus, RefreshCw, Sparkles, Upload, Users } from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis
} from "recharts";

const palette = ["#6658ed", "#22a88a", "#f3a64a", "#4e91e8", "#d56cae", "#7e83a8"];

function MetricCard({ icon: Icon, label, value, note, tone = "violet" }) {
  return (
    <article className={"dp-metric-card tone-" + tone}>
      <div className="dp-metric-top">
        <span className="dp-metric-icon"><Icon size={19} strokeWidth={2.1} /></span>
        <span className="dp-metric-note"><span className="dp-note-dot" />{note}</span>
      </div>
      <p>{label}</p>
      <strong>{value}</strong>
    </article>
  );
}

function EmptyDashboard({ hasDataset, onCreate, onImport }) {
  return (
    <section className="dp-empty-hero">
      <div className="dp-empty-copy">
        <span className="dp-kicker"><Sparkles size={14} /> YOUR WORKSPACE, READY</span>
        <h2>{hasDataset ? "Your first insight is one import away." : "Turn your data into your next decision."}</h2>
        <p>{hasDataset ? "Your dataset is connected. Bring in a CSV or JSON file and DataPulse will start shaping your metrics and trends." : "Create a dataset, bring in your first file, and get a clear view of the numbers that matter."}</p>
        <div className="dp-empty-actions">
          {hasDataset ? (
            <button className="dp-button dp-button-primary" onClick={onImport}><Upload size={16} /> Import your first file</button>
          ) : (
            <button className="dp-button dp-button-primary" onClick={onCreate}><Plus size={16} /> Create your first dataset</button>
          )}
          <button className="dp-button dp-button-quiet" onClick={hasDataset ? onImport : onCreate}>Get started <span aria-hidden="true">→</span></button>
        </div>
      </div>
      <div className="dp-empty-art" aria-hidden="true">
        <div className="dp-art-orbit orbit-one" />
        <div className="dp-art-orbit orbit-two" />
        <div className="dp-art-core"><Activity size={35} /></div>
        <div className="dp-art-chip chip-a"><BarChart3 size={17} /> Trends</div>
        <div className="dp-art-chip chip-b"><Database size={17} /> Datasets</div>
        <div className="dp-art-chip chip-c"><Sparkles size={16} /> Insights</div>
      </div>
    </section>
  );
}

export default function DashboardExperience({
  user, dashboardData, datasets = [], loading, error, salesSummary, quantitySummary,
  salesTrend = [], categoryDistribution = [], quantityTrend = [], formatCurrency,
  formatNumber, onImport, onCreate, onNavigate, onSelectDataset
}) {
  const rowCount = Number(dashboardData?.summary?.row_count || 0);
  const hasRecords = rowCount > 0;
  const selectedId = dashboardData?.dataset?.id ? String(dashboardData.dataset.id) : "";
  const topCategory = [...categoryDistribution].sort((a, b) => b.records - a.records)[0];
  const totalSales = salesSummary?.sum;
  const trendPoints = salesTrend.length;
  const greeting = (() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  })();

  return (
    <section className="dp-dashboard">
      <div className="dp-page-heading">
        <div>
          <div className="dp-breadcrumb"><span>Workspace</span><span>/</span><strong>Overview</strong></div>
          <p className="dp-kicker">YOUR ANALYTICS AT A GLANCE</p>
          <h1>{greeting}, {user?.name?.split(" ")[0] || "there"} <span className="dp-wave">✦</span></h1>
          <p className="dp-page-subtitle">Here’s what’s happening across your data today.</p>
        </div>
        <div className="dp-heading-actions">
          {datasets.length > 0 && (
            <label className="dp-dataset-picker">
              <Database size={16} />
              <select aria-label="Select dashboard dataset" value={selectedId} onChange={(event) => onSelectDataset(event.target.value)}>
                {datasets.map((dataset) => <option key={dataset.id} value={String(dataset.id)}>{dataset.name}</option>)}
              </select>
            </label>
          )}
          <button className="dp-button dp-button-primary" onClick={onImport}><Upload size={16} /> Import data</button>
        </div>
      </div>

      {error && <div className="dp-alert dp-alert-error" role="alert">{error}</div>}
      {loading && <div className="dp-loading"><span className="dp-spinner" /> Refreshing your workspace…</div>}

      {!loading && !hasRecords ? (
        <EmptyDashboard hasDataset={Boolean(dashboardData?.dataset)} onCreate={onCreate} onImport={onImport} />
      ) : (
        <>
          <div className="dp-section-line">
            <div><span className="dp-section-mark" /> <strong>Performance overview</strong><span className="dp-muted">Key metrics from your selected dataset</span></div>
            <span className="dp-updated"><span /> Live workspace data</span>
          </div>

          <div className="dp-metrics-grid">
            <MetricCard icon={Database} label="Total records" value={formatNumber(rowCount)} note="Rows imported" tone="violet" />
            <MetricCard icon={BarChart3} label="Total sales" value={formatCurrency(totalSales)} note="Sales volume" tone="mint" />
            <MetricCard icon={Activity} label="Average sale" value={formatCurrency(salesSummary?.average)} note="Per record" tone="blue" />
            <MetricCard icon={Layers3} label="Total quantity" value={formatNumber(quantitySummary?.sum)} note="Units tracked" tone="amber" />
          </div>

          <div className="dp-insight-strip">
            <div className="dp-insight-icon"><Sparkles size={18} /></div>
            <div><strong>Quick insight</strong><p>{topCategory ? topCategory.category + " is your largest category with " + formatNumber(topCategory.records) + " records." : "Import more records to unlock category-level insights."}</p></div>
            <button onClick={() => onNavigate("analytics")}>Explore analytics <span>→</span></button>
          </div>

          <div className="dp-chart-grid">
            <article className="dp-panel dp-chart-panel dp-chart-wide">
              <div className="dp-panel-heading">
                <div><span className="dp-kicker">PERFORMANCE</span><h2>Sales over time</h2><p>Track how sales move across your imported records.</p></div>
                <span className="dp-panel-tag"><CalendarDays size={14} /> Trend</span>
              </div>
              {salesTrend.length ? (
                <div className="dp-chart-area">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={salesTrend} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid stroke="#edf0f6" strokeDasharray="4 5" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#8993a8" }} axisLine={false} tickLine={false} tickFormatter={(value) => value?.slice(5)} />
                      <YAxis tick={{ fontSize: 11, fill: "#8993a8" }} axisLine={false} tickLine={false} tickFormatter={(value) => "₹" + (value / 1000).toFixed(0) + "k"} width={48} />
                      <Tooltip contentStyle={{ border: "1px solid #e7eaf2", borderRadius: 12, boxShadow: "0 12px 30px rgba(24,35,64,.1)" }} formatter={(value) => [formatCurrency(value), "Sales"]} />
                      <Line type="monotone" dataKey="sales" stroke="#6658ed" strokeWidth={3} dot={false} activeDot={{ r: 6, fill: "#6658ed", stroke: "#fff", strokeWidth: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : <div className="dp-chart-empty"><BarChart3 size={22} /><strong>No trend data yet</strong><span>Add a date and numeric sales column to your dataset.</span></div>}
              <div className="dp-chart-foot"><span><i className="dp-legend-dot violet" /> Sales</span><span>{trendPoints} data points</span></div>
            </article>

            <article className="dp-panel dp-chart-panel">
              <div className="dp-panel-heading">
                <div><span className="dp-kicker">BREAKDOWN</span><h2>Category mix</h2><p>Records grouped by category.</p></div>
                <span className="dp-panel-tag">{categoryDistribution.length} categories</span>
              </div>
              {categoryDistribution.length ? (
                <div className="dp-chart-area">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={categoryDistribution} margin={{ top: 12, right: 8, left: -22, bottom: 4 }}>
                      <CartesianGrid stroke="#edf0f6" strokeDasharray="4 5" vertical={false} />
                      <XAxis dataKey="category" tick={{ fontSize: 10, fill: "#8993a8" }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#8993a8" }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ border: "1px solid #e7eaf2", borderRadius: 12 }} formatter={(value) => [value, "Records"]} />
                      <Bar dataKey="records" radius={[7, 7, 0, 0]}>{categoryDistribution.map((entry, index) => <Cell key={entry.category} fill={palette[index % palette.length]} />)}</Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <div className="dp-chart-empty"><Layers3 size={22} /><strong>No categories yet</strong><span>Add a category column to see this breakdown.</span></div>}
              <div className="dp-chart-foot"><span><i className="dp-legend-dot mint" /> Records</span><span>By category</span></div>
            </article>
          </div>

          <div className="dp-bottom-grid">
            <article className="dp-panel dp-dataset-summary">
              <div className="dp-panel-heading"><div><span className="dp-kicker">ACTIVE DATASET</span><h2>{dashboardData?.dataset?.name || "Dataset overview"}</h2><p>{dashboardData?.dataset?.description || "Your current data workspace."}</p></div><span className="dp-status-pill">{dashboardData?.dataset?.status || "Active"}</span></div>
              <div className="dp-summary-stats"><div><span>Rows</span><strong>{formatNumber(rowCount)}</strong></div><div><span>Columns</span><strong>{formatNumber(dashboardData?.columns?.length || 0)}</strong></div><div><span>Categories</span><strong>{formatNumber(categoryDistribution.length)}</strong></div></div>
              <button className="dp-text-link" onClick={() => onNavigate("datasets")}>Manage dataset <span>→</span></button>
            </article>
            <article className="dp-panel dp-next-actions">
              <div className="dp-panel-heading"><div><span className="dp-kicker">KEEP EXPLORING</span><h2>Next steps</h2><p>Make more of the data you’ve collected.</p></div></div>
              <button onClick={onImport}><span className="dp-action-icon"><Upload size={16} /></span><span><strong>Import new data</strong><small>Upload a CSV or JSON file</small></span><span className="dp-action-arrow">↗</span></button>
              <button onClick={() => onNavigate("analytics")}><span className="dp-action-icon"><BarChart3 size={16} /></span><span><strong>Explore analytics</strong><small>Compare trends and categories</small></span><span className="dp-action-arrow">↗</span></button>
              <button onClick={() => onNavigate("reports")}><span className="dp-action-icon"><FileSpreadsheet size={16} /></span><span><strong>Build a report</strong><small>Export a dataset snapshot</small></span><span className="dp-action-arrow">↗</span></button>
            </article>
          </div>
        </>
      )}
    </section>
  );
}
