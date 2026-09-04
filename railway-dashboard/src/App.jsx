import { useState, useMemo, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Gauge,
  Layers3,
  Map as MapIcon,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  TrainFront,
  TrendingUp,
  X,
  LayoutGrid,
  Table as TableIcon,
  Maximize2,
  Zap,
  Filter,
  Search,
  Radio,
  Download,
  Globe,
  FileText,
  FileSpreadsheet,
  FileCode,
} from "lucide-react";
import { CircleMarker, MapContainer, Popup, TileLayer, Polyline, Tooltip } from "react-leaflet";
import { useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";
import { translations } from "./translations";

// Import UI primitives & custom components
import StatCard from "./components/ui/StatCard";
import NavItem from "./components/ui/NavItem";
import Panel from "./components/ui/Panel";
import IconButton from "./components/ui/IconButton";
import useLiveData from "./hooks/useLiveData";
import GanttTimeline from "./components/dashboard/GanttTimeline";

const navItems = [
  { id: "dashboard", label: "Live war room", icon: Activity },
  { id: "map", label: "Network map", icon: MapIcon },
];

const priorityClass = {
  Critical: "priority-critical",
  High: "priority-high",
  Medium: "priority-medium",
  Low: "priority-low",
};

function MapSizeRefresher() {
  const map = useMap();

  useEffect(() => {
    const refreshMapSize = () => map.invalidateSize({ animate: false });
    const frame = window.requestAnimationFrame(refreshMapSize);
    const timer = window.setTimeout(refreshMapSize, 300);
    window.addEventListener("resize", refreshMapSize);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("resize", refreshMapSize);
    };
  }, [map]);

  return null;
}

// Railway Stations / Sector Nodes
const SECTOR_NODES = [
  { id: "sec-4", name: "Sector 4 - Alpha", coords: [28.628, 77.278], status: "Piggybacked", priority: "High", workstream: "TMS & SMMS", desc: "Track & Signal Co-located Window", hours: "02:00 - 05:00" },
  { id: "sec-9", name: "Sector 9 - Beta", coords: [28.6692, 77.4538], status: "Pending Approval", priority: "Critical", workstream: "TDMS (OHE)", desc: "OHE Wire Maintenance (Overdue)", hours: "09:00 - 11:30" },
  { id: "sec-12", name: "Sector 12 - Delta", coords: [28.589, 77.251], status: "Piggybacked", priority: "Low", workstream: "TMS & TDMS", desc: "Track & Substation Piggyback", hours: "14:00 - 16:30" },
  { id: "sec-2", name: "Sector 2 - Central", coords: [28.643, 77.2195], status: "Scheduled", priority: "High", workstream: "SMMS (Interlock)", desc: "Electronic Interlocking Maintenance", hours: "01:00 - 03:30" },
  { id: "sec-7", name: "Sector 7 - Gamma", coords: [28.5355, 77.274], status: "Scheduled", priority: "Medium", workstream: "TDMS (Inspection)", desc: "TRD Freight Corridor Section", hours: "18:00 - 20:30" },
];

const CORRIDOR_TRACK_1 = [
  [28.643, 77.2195],
  [28.628, 77.278],
  [28.6692, 77.4538],
];

const CORRIDOR_TRACK_2 = [
  [28.643, 77.2195],
  [28.589, 77.251],
  [28.5355, 77.274],
];

const CORRIDOR_TRACK_3 = [
  [28.628, 77.278],
  [28.589, 77.251],
];

function Dashboard() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [viewMode, setViewMode] = useState("gantt"); // "gantt" | "table" | "split"
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAllSchedule, setShowAllSchedule] = useState(false);
  const [tableSearch, setTableSearch] = useState("");
  const [tableFilter, setTableFilter] = useState("ALL");
  const [mapFilter, setMapFilter] = useState("ALL");
  const [actionMessage, setActionMessage] = useState("");
  const [isApproving, setIsApproving] = useState(null);
  const [lang, setLang] = useState("en");
  const [showExporter, setShowExporter] = useState(false);
  const [trainProgress, setTrainProgress] = useState(0);

  const t = translations[lang] || translations.en;

  useEffect(() => {
    const timer = setInterval(() => {
      setTrainProgress((prev) => (prev >= 1 ? 0 : prev + 0.006));
    }, 100);
    return () => clearInterval(timer);
  }, []);

  const getTrainCoord = (path, progress) => {
    if (!path || path.length < 2) return [28.643, 77.2195];
    const totalSegments = path.length - 1;
    const scaledProg = progress * totalSegments;
    const index = Math.min(Math.floor(scaledProg), totalSegments - 1);
    const segProg = scaledProg - index;
    const p1 = path[index];
    const p2 = path[index + 1];
    const lat = p1[0] + (p2[0] - p1[0]) * segProg;
    const lng = p1[1] + (p2[1] - p1[1]) * segProg;
    return [lat, lng];
  };

  const rajdhaniCoord = getTrainCoord(CORRIDOR_TRACK_1, trainProgress);
  const vandeBharatCoord = getTrainCoord(CORRIDOR_TRACK_2, (trainProgress + 0.5) % 1);

  // Settings State
  const [settings, setSettings] = useState({
    liveRefresh: true,
    criticalAlerts: true,
    audioAlerts: false,
    autoPiggyback: true,
    darkLevel: "ultra",
  });

  // Notifications State
  const [notifications, setNotifications] = useState([
    { id: 1, text: "Sector 9 - Beta OHE Wire approval is overdue", time: "25m ago", tone: "critical", unread: true },
    { id: 2, text: "Sector 4 Co-location piggyback saved 3.5h track access", time: "1h ago", tone: "success", unread: true },
    { id: 3, text: "Zone 4 Telemetry live stream re-synchronized", time: "2h ago", tone: "info", unread: false },
  ]);

  // Hook for live backend, public APIs & simulated data
  const { stats, schedule, weather, holidayTraffic, lastSynced, isRefreshing, refresh, simulateDelay, approveTask } = useLiveData();

  const selectTab = (tab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  const handleDelay = async () => {
    try {
      const result = await simulateDelay();
      setActionMessage(result.message || "Delay handled and schedule dynamically optimized.");
      window.setTimeout(() => setActionMessage(""), 4500);
    } catch {
      setActionMessage("Delay simulated locally. Schedule adapted.");
      window.setTimeout(() => setActionMessage(""), 4000);
    }
  };

  const handleApprove = async (taskId) => {
    setIsApproving(taskId);
    try {
      await approveTask(taskId);
      setActionMessage("Block access approved! Critical alert cleared from Zone 4.");
      setNotifications((prev) =>
        prev.map((n) => (n.id === 1 ? { ...n, unread: false, text: "Sector 9 - Beta OHE Wire: APPROVED" } : n))
      );
      window.setTimeout(() => setActionMessage(""), 4500);
    } catch {
      setActionMessage("Approval failed. Please retry.");
    } finally {
      setIsApproving(null);
    }
  };

  // Filtered schedule for Table view
  const filteredSchedule = useMemo(() => {
    const list = schedule || [];
    return list.filter((item) => {
      const matchesFilter =
        tableFilter === "ALL" ||
        (tableFilter === "Critical" && item.priority === "Critical") ||
        (tableFilter === "Piggybacked" && item.status === "Piggybacked") ||
        (tableFilter === "Pending" && item.status === "Pending Approval");

      const matchesSearch =
        !tableSearch ||
        item.location.toLowerCase().includes(tableSearch.toLowerCase()) ||
        item.type.toLowerCase().includes(tableSearch.toLowerCase()) ||
        (item.corridor && item.corridor.toLowerCase().includes(tableSearch.toLowerCase()));

      return matchesFilter && matchesSearch;
    });
  }, [schedule, tableFilter, tableSearch]);

  const displayedNodes = useMemo(() => {
    if (mapFilter === "Critical") return SECTOR_NODES.filter((n) => n.priority === "Critical");
    if (mapFilter === "Piggybacked") return SECTOR_NODES.filter((n) => n.status === "Piggybacked");
    if (mapFilter === "Scheduled") return SECTOR_NODES.filter((n) => n.status === "Scheduled");
    return SECTOR_NODES || [];
  }, [mapFilter]);

  const displayedSchedule = showAllSchedule ? filteredSchedule : filteredSchedule.slice(0, 5);

  const unreadCount = notifications.filter((n) => n.unread).length;

  return (
    <motion.div
      className="app-shell"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      {/* Off-Canvas Backdrop for Mobile */}
      {mobileNavOpen && (
        <motion.div
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        />
      )}

      {/* Sidebar Navigation */}
      <aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <span className="brand-mark"><TrainFront size={20} /></span>
          <div className="brand-text">
            <span>RailSync</span>
            <em>AI MATRIX</em>
          </div>
          <button
            className="mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="workspace-switcher">
          <span className="workspace-avatar">Z4</span>
          <div className="workspace-meta">
            <b>Zone 4 Operations</b>
            <small>Western Corridor Hub</small>
          </div>
          <ChevronRight size={14} className="switcher-arrow" />
        </div>

        <p className="nav-label">Command Center</p>
        <nav className="main-nav" aria-label="Main navigation">
          <NavItem id="dashboard" label={t.warRoom} Icon={Activity} active={activeTab === "dashboard"} onClick={() => selectTab("dashboard")} />
          <NavItem id="map" label={t.networkMap} Icon={MapIcon} active={activeTab === "map"} onClick={() => selectTab("map")} />
        </nav>

        <div className="sidebar-spacer" />

        {/* Live System Telemetry Status */}
        <div className="sidebar-status">
          <span className="live-dot" />
          <div className="status-meta">
            <b>Telemetry Active</b>
            <small>{lastSynced}</small>
          </div>
        </div>

        <button
          className="nav-item nav-settings"
          onClick={() => setShowSettings(true)}
        >
          <Settings size={17} />
          <span>Configuration</span>
        </button>

        <div className="user-profile">
          <span className="user-avatar">AK</span>
          <div className="user-meta">
            <b>Arjun Kumar</b>
            <small>Senior Block Controller</small>
          </div>
          <MoreDots />
        </div>
      </aside>

      {/* Main Content Workspace */}
      <main className="main-content">
        {/* Topbar Header */}
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div className="breadcrumbs">
              <span>RailSync AI</span>
              <ChevronRight size={13} />
              <b>Zone 4 War Room</b>
            </div>
          </div>

          <div className="topbar-actions">
            {/* Language Switcher */}
            <div className="lang-switcher">
              <button className={`lang-btn ${lang === 'en' ? 'active' : ''}`} onClick={() => setLang('en')}>EN</button>
              <button className={`lang-btn ${lang === 'hi' ? 'active' : ''}`} onClick={() => setLang('hi')}>हिन्दी</button>
            </div>

            {/* Executive Report Exporter */}
            <div className="exporter-wrap">
              <button className="export-menu-btn" onClick={() => setShowExporter((prev) => !prev)}>
                <Download size={14} />
                <span>{t.exportReport}</span>
              </button>
              <AnimatePresence>
                {showExporter && (
                  <motion.div
                    className="export-dropdown-menu"
                    initial={{ opacity: 0, y: 6, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.95 }}
                  >
                    <a href="http://localhost:8000/api/export/pdf" target="_blank" rel="noreferrer" className="export-option" onClick={() => setShowExporter(false)}>
                      <FileText size={14} color="#f43f5e" />
                      <span>{t.exportPDF}</span>
                    </a>
                    <a href="http://localhost:8000/api/export/excel" target="_blank" rel="noreferrer" className="export-option" onClick={() => setShowExporter(false)}>
                      <FileSpreadsheet size={14} color="#10b981" />
                      <span>{t.exportExcel}</span>
                    </a>
                    <a href="http://localhost:8000/api/export/csv" target="_blank" rel="noreferrer" className="export-option" onClick={() => setShowExporter(false)}>
                      <FileCode size={14} color="#38bdf8" />
                      <span>{t.exportCSV}</span>
                    </a>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Public APIs Live Telemetry Chip */}
            <div className="api-telemetry-chip" title="Live Open-Meteo & Nager.Date Public API Telemetry">
              <span className="api-chip-item">🌤️ {weather?.temperature || 28.5}°C</span>
              <span className="api-chip-divider">•</span>
              <span className="api-chip-item">🚦 Surge {holidayTraffic?.traffic_surge_factor || 1.45}x</span>
            </div>

            <div className="sync-status">
              <span className="live-dot" />
              <span className="sync-text">{lastSynced}</span>
            </div>

            {/* Notifications Popover */}
            <div className="notification-wrap">
              <IconButton
                icon={Bell}
                ariaLabel="Notifications"
                badgeCount={unreadCount}
                onClick={() => setShowNotifications((open) => !open)}
              />

              <AnimatePresence>
                {showNotifications && (
                  <motion.div
                    className="notification-popover"
                    initial={{ scale: 0.94, y: -8, opacity: 0 }}
                    animate={{ scale: 1, y: 0, opacity: 1 }}
                    exit={{ scale: 0.94, y: -8, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 450, damping: 25 }}
                  >
                    <div className="popover-header">
                      <div>
                        <b>System Alerts</b>
                        <small>{unreadCount} unread items</small>
                      </div>
                      <button
                        className="mark-all-read"
                        onClick={() =>
                          setNotifications((prev) =>
                            prev.map((n) => ({ ...n, unread: false }))
                          )
                        }
                      >
                        Mark all read
                      </button>
                    </div>

                    <div className="notification-list">
                      {notifications.map((item) => (
                        <div
                          key={item.id}
                          className={`notif-item ${item.unread ? "notif-unread" : ""} notif-${item.tone}`}
                          onClick={() => {
                            setShowNotifications(false);
                            setActiveTab("dashboard");
                          }}
                        >
                          <div className="notif-indicator" />
                          <div className="notif-content">
                            <p>{item.text}</p>
                            <span className="notif-time">{item.time}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="popover-footer">
                      <button
                        onClick={() => {
                          setShowNotifications(false);
                          setActiveTab("dashboard");
                          setViewMode("table");
                        }}
                      >
                        Open Schedule Audit <ChevronRight size={13} />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button className="avatar-button" aria-label="Open operator profile">
              AK
            </button>
          </div>
        </header>

        {/* Scrollable Container */}
        <div className="content-wrap">
          {/* Hero Welcome & Simulation Action Header */}
          <section className="page-heading">
            <div>
              <p className="eyebrow">
                <span className="eyebrow-line" /> TUESDAY · 25 MAR 2025 · ZONE 4 WESTERN
              </p>
              <h1>
                {t.appTitle}<span>.</span>
              </h1>
              <p className="heading-copy">
                {t.appSub}
              </p>
            </div>

            <div className="heading-actions">
              <motion.button
                className="delay-button"
                onClick={handleDelay}
                disabled={isRefreshing}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
              >
                <AlertTriangle size={15} />
                <span>{t.simulateDelay}</span>
                {isRefreshing && <RefreshCw size={13} className="spin ml-1" />}
              </motion.button>
            </div>
          </section>

          {activeTab === "dashboard" ? (
            <>
              {/* Telemetry Stat Cards */}
              <section className="stats-grid" aria-label="Network performance metrics">
                <StatCard
                  icon={Clock3}
                  label="Track downtime saved"
                  value={stats?.downtimeSaved || "428 Hours"}
                  detail="+18.4% this week"
                  tone="mint"
                />
                <StatCard
                  icon={TrendingUp}
                  label="Cost optimization"
                  value={stats?.moneySaved || "₹ 8.7 Cr"}
                  detail="+12.8% savings"
                  tone="blue"
                />
                <StatCard
                  icon={Layers3}
                  label="Active block windows"
                  value={stats?.activeBlocks || 12}
                  detail="3 Co-located"
                  tone="violet"
                />
                <StatCard
                  icon={AlertTriangle}
                  label="Critical review alerts"
                  value={stats?.criticalAlerts ?? 2}
                  detail="1 Overdue"
                  tone="coral"
                />
              </section>

              {/* Main Matrix Dashboard Layout */}
              <section className="dashboard-grid">
                <Panel
                  title="Maintenance Block Matrix"
                  subtitle="24-Hour Timeline & Department Co-location Engine"
                  icon={Gauge}
                  actions={
                    <div className="view-mode-bar">
                      <button
                        className={`view-mode-btn ${viewMode === "gantt" ? "active" : ""}`}
                        onClick={() => setViewMode("gantt")}
                        title="Visual 24-Hour Gantt Timeline"
                      >
                        <LayoutGrid size={13} /> Gantt Matrix
                      </button>
                      <button
                        className={`view-mode-btn ${viewMode === "split" ? "active" : ""}`}
                        onClick={() => setViewMode("split")}
                        title="Split Gantt & Live Sector Map"
                      >
                        <Maximize2 size={13} /> {t.splitView}
                      </button>
                      <button
                        className={`view-mode-btn ${viewMode === "table" ? "active" : ""}`}
                        onClick={() => setViewMode("table")}
                        title="Data Table View"
                      >
                        <TableIcon size={13} /> {t.table}
                      </button>
                      <button
                        className="refresh-button"
                        onClick={refresh}
                        disabled={isRefreshing}
                        title="Refresh live data"
                      >
                        <RefreshCw size={13} className={isRefreshing ? "spin" : ""} />
                      </button>
                    </div>
                  }
                >
                  <AnimatePresence mode="wait">
                    {viewMode === "gantt" || viewMode === "split" ? (
                      <motion.div
                        key="gantt-or-split"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <div className={viewMode === "split" ? "split-container" : ""}>
                          <div className="gantt-panel-wrapper">
                            <GanttTimeline
                              tasks={schedule || []}
                              onApprove={handleApprove}
                              isApproving={isApproving}
                            />

                          </div>

                          {/* Split Mode Embedded Interactive Leaflet Map */}
                          {viewMode === "split" && (
                            <motion.div
                              key="split-map-panel"
                              className="split-map-wrapper"
                              initial={{ opacity: 0, x: 20 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={{ opacity: 0, x: 20 }}
                              transition={{ duration: 0.25 }}
                            >
                              <div className="split-map-header">
                                <span className="split-map-title"><Radio size={12} /> Live Corridor Activity</span>
                                <span className="split-map-badge">Zone 4 Map</span>
                              </div>
                              <div className="split-map-body">
                                <MapContainer
                                  center={[28.6139, 77.26]}
                                  zoom={11}
                                  scrollWheelZoom={false}
                                  style={{ height: "100%", width: "100%", minHeight: "320px" }}
                                >
                                  <MapSizeRefresher />
                                  <TileLayer
                                    url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
                                    attribution="Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ"
                                  />
                                  <Polyline positions={CORRIDOR_TRACK_1} color="#06b6d4" weight={3} dashArray="4, 6" opacity={0.7} />
                                  <Polyline positions={CORRIDOR_TRACK_2} color="#8b5cf6" weight={3} dashArray="4, 6" opacity={0.7} />
                                  <Polyline positions={CORRIDOR_TRACK_3} color="#10b981" weight={2} opacity={0.6} />

                                  {/* Live Moving Train Radar Markers */}
                                  <CircleMarker center={rajdhaniCoord} radius={9} color="#38bdf8" fillColor="#0284c7" fillOpacity={0.95} weight={3}>
                                    <Tooltip permanent direction="top" offset={[0, -8]}>🚆 12951 Rajdhani (110 km/h)</Tooltip>
                                  </CircleMarker>
                                  <CircleMarker center={vandeBharatCoord} radius={9} color="#f59e0b" fillColor="#d97706" fillOpacity={0.95} weight={3}>
                                    <Tooltip permanent direction="top" offset={[0, -8]}>⚡ 20901 Vande Bharat (130 km/h)</Tooltip>
                                  </CircleMarker>

                                  {(displayedNodes || []).map((node) => {
                                    const isPending = node.priority === "Critical";
                                    const isPiggy = node.status === "Piggybacked";
                                    const nodeColor = isPending ? "#f43f5e" : isPiggy ? "#a855f7" : "#10b981";

                                    return (
                                      <CircleMarker
                                        key={node.id}
                                        center={node.coords}
                                        radius={isPending ? 14 : 11}
                                        color={nodeColor}
                                        fillColor={nodeColor}
                                        fillOpacity={0.6}
                                        weight={2}
                                      >
                                        <Popup>
                                          <div className="map-popup-card">
                                            <b>{node.name}</b>
                                            <p className="popup-dept">{node.workstream}</p>
                                            <p className="popup-desc">{node.desc}</p>
                                            <div className="popup-meta">
                                              <span>Window: {node.hours}</span>
                                              <span className={`status-pill status-${node.status.toLowerCase().replace(/\s+/g, "-")}`}>
                                                {node.status}
                                              </span>
                                            </div>
                                          </div>
                                        </Popup>
                                      </CircleMarker>
                                    );
                                  })}
                                </MapContainer>
                              </div>
                            </motion.div>
                          )}
                        </div>
                      </motion.div>
                    ) : (
                      /* Traditional Schedule Table View */
                      <motion.div
                        key="table-view"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        transition={{ duration: 0.2 }}
                      >
                        {/* Table Filter & Search Controls */}
                        <div className="table-controls-bar">
                          <div className="table-filters">
                            <span className="filter-title"><Filter size={12} /> Status:</span>
                            {["ALL", "Critical", "Piggybacked", "Pending"].map((flt) => (
                              <button
                                key={flt}
                                className={`table-filter-btn ${tableFilter === flt ? "active" : ""}`}
                                onClick={() => setTableFilter(flt)}
                              >
                                {flt === "ALL" ? "All Rows" : flt}
                              </button>
                            ))}
                          </div>

                          <div className="table-search-box">
                            <Search size={13} className="search-icon" />
                            <input
                              type="text"
                              placeholder="Search workstream or corridor..."
                              value={tableSearch}
                              onChange={(e) => setTableSearch(e.target.value)}
                            />
                            {tableSearch && (
                              <button className="clear-btn" onClick={() => setTableSearch("")}>×</button>
                            )}
                          </div>
                        </div>

                        <div className="schedule-table-wrap">
                          <table className="schedule-table">
                            <thead>
                              <tr>
                                <th>Possession Window</th>
                                <th>Corridor / Sector</th>
                                <th>Workstream & Crew</th>
                                <th>Priority</th>
                                <th>Piggyback Optimization</th>
                                <th>Status & Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {displayedSchedule.length === 0 ? (
                                <tr>
                                  <td colSpan={6} className="text-center py-8 text-muted">
                                    No schedule items match your current filter.
                                  </td>
                                </tr>
                              ) : (
                                displayedSchedule.map((task) => (
                                  <tr key={task.id}>
                                    <td>
                                      <b className="time-value">{task.time}</b>
                                      <small>Today · Zone 4</small>
                                    </td>
                                    <td>
                                      <b className="sector-title">{task.location}</b>
                                      <small className="corridor-text">{task.corridor || "Main Trunk Line"}</small>
                                    </td>
                                    <td>
                                      <span className="workstream">
                                        <span className="workstream-dot" />
                                        {task.type}
                                      </span>
                                      {task.crew && <small className="crew-label">{task.crew}</small>}
                                    </td>
                                    <td>
                                      <span className={`priority ${priorityClass[task.priority] || "priority-low"}`}>
                                        <span />
                                        {task.priority}
                                      </span>
                                    </td>
                                    <td>
                                      {task.status === "Piggybacked" ? (
                                        <span className="piggyback-benefit">
                                          <Zap size={11} /> {task.piggybackSavings || "Co-located (~3h saved)"}
                                        </span>
                                      ) : (
                                        <span className="standalone-benefit">Dedicated Block</span>
                                      )}
                                    </td>
                                    <td>
                                      <div className="status-cell-wrap">
                                        <span
                                          className={`status ${
                                            task.status === "Piggybacked"
                                              ? "status-purple"
                                              : task.status === "Pending Approval"
                                              ? "status-amber"
                                              : "status-green"
                                          }`}
                                        >
                                          <CheckCircle2 size={13} />
                                          {task.status}
                                        </span>

                                        {task.status === "Pending Approval" && (
                                          <motion.button
                                            className="approve-button"
                                            onClick={() => handleApprove(task.id)}
                                            disabled={isApproving === task.id}
                                            whileHover={{ scale: 1.03 }}
                                            whileTap={{ scale: 0.96 }}
                                          >
                                            {isApproving === task.id ? "Approving…" : "Approve Block"}
                                          </motion.button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>

                          <div className="table-footer-actions">
                            <button
                              className="view-all-button"
                              onClick={() => setShowAllSchedule((open) => !open)}
                            >
                              {showAllSchedule ? "Show less" : `View full schedule (${filteredSchedule.length} blocks)`}
                              <ArrowUpRight size={14} />
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Panel>

                {/* AI Copilot & Risk Telemetry Column */}
                <aside className="insight-column">
                  <Panel
                    title="AI Operations Brief"
                    subtitle="Zone 4 Predictive Engine"
                    icon={ShieldCheck}
                    className="insight-card"
                  >
                    <div className="insight-content">
                      <p className="eyebrow">AI OPTIMIZATION INDEX</p>
                      <h3>
                        Network health is <span>Optimal</span>
                      </h3>
                      <p className="insight-copy">
                        12 maintenance windows active. Co-located multi-department piggybacking is saving <b>~36.5 hours</b> of track possession today.
                      </p>

                      <div className="health-meter">
                        <span /><span /><span /><span /><span /><span /><span /><span className="faint" />
                      </div>
                      <div className="health-labels">
                        <span>LOW DISRUPTION RISK</span>
                        <b>94 / 100</b>
                      </div>
                    </div>
                  </Panel>

                  <Panel
                    title="Needs attention"
                    subtitle="Actionable corridor items"
                    className="alerts-card"
                  >
                    <div
                      className="alert-item"
                      onClick={() => handleApprove(3)}
                      title="Click to approve Sector 9 block"
                    >
                      <span className="alert-symbol alert-red">
                        <AlertTriangle size={15} />
                      </span>
                      <div className="alert-text">
                        <b>OHE Wire Maintenance</b>
                        <small>Sector 9 · Approval overdue (Click to Approve)</small>
                      </div>
                      <ChevronRight size={15} />
                    </div>

                    <div className="alert-item">
                      <span className="alert-symbol alert-amber">
                        <Clock3 size={15} />
                      </span>
                      <div className="alert-text">
                        <b>Signal Interlocking Window</b>
                        <small>Sector 4 · Starts in 38 min</small>
                      </div>
                      <ChevronRight size={15} />
                    </div>
                  </Panel>
                </aside>
              </section>
            </>
          ) : (
            /* Full-Screen Interactive GIS Network Map Tab */
            <section className="network-map-section">
              <Panel
                title="Zone 4 GIS Network Map"
                subtitle="Live satellite corridor telemetry & active track possessions"
                icon={MapIcon}
                actions={
                  <div className="map-actions-row">
                    <div className="map-legend">
                      {["ALL", "Critical", "Piggybacked", "Scheduled"].map((f) => (
                        <button
                          key={f}
                          className={`table-filter-btn ${mapFilter === f ? "active" : ""}`}
                          onClick={() => setMapFilter(f)}
                        >
                          {f === "ALL" ? "All Corridors" : f}
                        </button>
                      ))}
                    </div>
                  </div>
                }
              >
                <div className="map-fullscreen-container">
                  <MapContainer
                    center={[28.6139, 77.26]}
                    zoom={11}
                    style={{ height: "620px", width: "100%" }}
                  >
                    <TileLayer
                      url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
                      attribution="Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ"
                    />

                    {/* Corridor Rail Lines */}
                    <Polyline positions={CORRIDOR_TRACK_1} color="#06b6d4" weight={4} dashArray="6, 8" opacity={0.8}>
                      <Tooltip permanent direction="center">Ghaziabad Fast Corridor</Tooltip>
                    </Polyline>
                    <Polyline positions={CORRIDOR_TRACK_2} color="#8b5cf6" weight={4} dashArray="6, 8" opacity={0.8} />
                    <Polyline positions={CORRIDOR_TRACK_3} color="#10b981" weight={3} opacity={0.7} />

                    {/* Live Moving Train Radar Markers */}
                    <CircleMarker center={rajdhaniCoord} radius={11} color="#38bdf8" fillColor="#0284c7" fillOpacity={0.95} weight={3}>
                      <Tooltip permanent direction="top" offset={[0, -10]}>🚆 12951 Rajdhani Express (110 km/h)</Tooltip>
                    </CircleMarker>
                    <CircleMarker center={vandeBharatCoord} radius={11} color="#f59e0b" fillColor="#d97706" fillOpacity={0.95} weight={3}>
                      <Tooltip permanent direction="top" offset={[0, -10]}>⚡ 20901 Vande Bharat Express (130 km/h)</Tooltip>
                    </CircleMarker>

                    {displayedNodes.map((node) => {
                      const isPending = node.priority === "Critical";
                      const isPiggy = node.status === "Piggybacked";
                      const nodeColor = isPending ? "#f43f5e" : isPiggy ? "#a855f7" : "#10b981";

                      return (
                        <CircleMarker
                          key={node.id}
                          center={node.coords}
                          radius={isPending ? 18 : 13}
                          color={nodeColor}
                          fillColor={nodeColor}
                          fillOpacity={0.65}
                          weight={2}
                        >
                          <Popup>
                            <div className="map-popup-card">
                              <b>{node.name}</b>
                              <p className="popup-dept">{node.workstream}</p>
                              <p className="popup-desc">{node.desc}</p>
                              <div className="popup-meta">
                                <span>Window: {node.hours}</span>
                                <span className={`status-pill status-${node.status.toLowerCase().replace(/\s+/g, "-")}`}>
                                  {node.status}
                                </span>
                              </div>
                            </div>
                          </Popup>
                        </CircleMarker>
                      );
                    })}
                  </MapContainer>
                </div>
              </Panel>
            </section>
          )}
        </div>
      </main>

      {/* Floating Action Toast Notification */}
      <AnimatePresence>
        {actionMessage && (
          <motion.div
            className="action-toast"
            role="status"
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ type: "spring", stiffness: 450, damping: 25 }}
          >
            <CheckCircle2 size={16} />
            <span>{actionMessage}</span>
            <button className="toast-dismiss" onClick={() => setActionMessage("")}>×</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive Settings Modal */}
      <AnimatePresence>
        {showSettings && (
          <motion.div
            className="modal-backdrop"
            role="presentation"
            onClick={() => setShowSettings(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.section
              className="settings-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="settings-title"
              initial={{ scale: 0.92, y: 16, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.92, y: 16, opacity: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <p className="eyebrow">CONTROL MATRIX SETTINGS</p>
                  <h2 id="settings-title">Zone 4 Operations Config</h2>
                </div>
                <button
                  className="modal-close"
                  aria-label="Close settings"
                  onClick={() => setShowSettings(false)}
                >
                  <X size={17} />
                </button>
              </div>

              <div className="modal-body">
                <label className="setting-row">
                  <div className="setting-info">
                    <b>Live Telemetry Refresh</b>
                    <small>Sync schedule data with backend every 15 seconds</small>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.liveRefresh}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, liveRefresh: e.target.checked }))
                    }
                  />
                </label>

                <label className="setting-row">
                  <div className="setting-info">
                    <b>Critical Alert Popups</b>
                    <small>Notify immediately when block approval is overdue</small>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.criticalAlerts}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, criticalAlerts: e.target.checked }))
                    }
                  />
                </label>

                <label className="setting-row">
                  <div className="setting-info">
                    <b>AI Auto-Co-location Engine</b>
                    <small>Automatically detect piggybacking opportunities</small>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoPiggyback}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, autoPiggyback: e.target.checked }))
                    }
                  />
                </label>

                <label className="setting-row">
                  <div className="setting-info">
                    <b>Audio Signals</b>
                    <small>Chime on delay absorption events</small>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.audioAlerts}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, audioAlerts: e.target.checked }))
                    }
                  />
                </label>
              </div>

              <div className="modal-footer">
                <button
                  className="modal-save"
                  onClick={() => {
                    setShowSettings(false);
                    setActionMessage("Operational configurations saved successfully.");
                    window.setTimeout(() => setActionMessage(""), 3500);
                  }}
                >
                  Save Configuration
                </button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function MoreDots() {
  return (
    <span className="more-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

export default Dashboard;
