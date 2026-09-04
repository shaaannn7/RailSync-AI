import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Clock, Zap, Layers, AlertTriangle, Users, Filter, Search, ShieldCheck, MoveHorizontal, AlertOctagon } from 'lucide-react';

const timeToMinutes = (timeStr) => {
  if (!timeStr) return 0;
  const [h, m] = timeStr.trim().split(':').map(Number);
  return h * 60 + (m || 0);
};

const parseWindow = (windowStr) => {
  if (!windowStr || !windowStr.includes('-')) return { startMin: 0, durationMin: 180, display: windowStr || '02:00 - 05:00' };
  const [start, end] = windowStr.split('-').map((s) => s.trim());
  const startMin = timeToMinutes(start);
  let endMin = timeToMinutes(end);
  if (endMin <= startMin) endMin += 24 * 60;
  return { startMin, durationMin: Math.max(endMin - startMin, 60), display: `${start} - ${end}` };
};

const minutesToTime = (min) => {
  const normalized = (min + 24 * 60) % (24 * 60);
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

export default function GanttTimeline({ tasks = [], onApprove, isApproving }) {
  const [hoveredTask, setHoveredTask] = useState(null);
  const [selectedDepartment, setSelectedDepartment] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [taskOffsets, setTaskOffsets] = useState({});

  const handleShiftWindow = (taskId, deltaMinutes) => {
    setTaskOffsets((prev) => ({
      ...prev,
      [taskId]: (prev[taskId] || 0) + deltaMinutes,
    }));
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      const matchesDept =
        selectedDepartment === 'ALL' ||
        (selectedDepartment === 'TMS' && task.type.includes('TMS')) ||
        (selectedDepartment === 'SMMS' && task.type.includes('SMMS')) ||
        (selectedDepartment === 'TDMS' && task.type.includes('TDMS'));

      const matchesSearch =
        !searchQuery ||
        task.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
        task.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (task.corridor && task.corridor.toLowerCase().includes(searchQuery.toLowerCase()));

      return matchesDept && matchesSearch;
    });
  }, [tasks, selectedDepartment, searchQuery]);

  const sectorsMap = useMemo(() => {
    const map = {};
    filteredTasks.forEach((task) => {
      const loc = task.location || 'Sector 4 - Alpha';
      if (!map[loc]) map[loc] = [];
      map[loc].push(task);
    });
    return map;
  }, [filteredTasks]);

  const sectors = Object.keys(sectorsMap);
  const hours = Array.from({ length: 13 }, (_, i) => i * 2); // 0, 2, 4 ... 24
  
  const currentNowMinutes = 4.5 * 60; // 04:30
  const nowLeftPct = (currentNowMinutes / (24 * 60)) * 100;

  return (
    <div className="gantt-root">
      {/* Controls Bar: Filters & Live Legend */}
      <div className="gantt-toolbar">
        <div className="gantt-filter-group">
          <span className="gantt-filter-label"><Filter size={12} /> Filter:</span>
          {['ALL', 'TMS', 'SMMS', 'TDMS'].map((dept) => (
            <button
              key={dept}
              className={`gantt-dept-chip ${selectedDepartment === dept ? 'active' : ''}`}
              onClick={() => setSelectedDepartment(dept)}
            >
              {dept === 'ALL' ? 'All Blocks' : dept === 'TMS' ? 'TMS Track' : dept === 'SMMS' ? 'SMMS Signal' : 'TDMS OHE'}
            </button>
          ))}
        </div>

        <div className="gantt-search-box">
          <Search size={13} className="search-icon" />
          <input
            type="text"
            placeholder="Search sector or corridor..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="gantt-search-input"
          />
          {searchQuery && (
            <button className="clear-search" onClick={() => setSearchQuery('')}>×</button>
          )}
        </div>
      </div>

      {/* Main Gantt Visual Container */}
      <motion.div
        className="gantt-container"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.1, duration: 0.5 }}
      >
        {/* Timeline Header with Hours */}
        <div className="gantt-header-row">
          <div className="gantt-sidebar-col">
            <span className="gantt-col-title">TRACK SECTOR / CORRIDOR</span>
          </div>
          <div className="gantt-timeline-ticks">
            {hours.map((h) => (
              <div key={h} className="gantt-tick">
                <span>{String(h).padStart(2, '0')}:00</span>
              </div>
            ))}
          </div>
        </div>

        {/* Gantt Rows per Sector */}
        <div className="gantt-body">
          {sectors.length === 0 ? (
            <div className="gantt-empty">
              <ShieldCheck size={28} />
              <p>No maintenance blocks match your active filter.</p>
              <button className="gantt-reset-btn" onClick={() => { setSelectedDepartment('ALL'); setSearchQuery(''); }}>
                Reset Filters
              </button>
            </div>
          ) : (
            sectors.map((sector) => {
              const sectorTasks = sectorsMap[sector];
              const isPiggybackedSector = sectorTasks.some((t) => t.status === 'Piggybacked');

              return (
                <div key={sector} className="gantt-row">
                  {/* Sector Info Sidebar Cell */}
                  <div className="gantt-sidebar-cell">
                    <div className="sector-info">
                      <span className="sector-name">{sector}</span>
                      <div className="sector-badges-row">
                        {isPiggybackedSector ? (
                          <span className="piggyback-chip" title="Multi-department co-located block">
                            <Zap size={10} /> Co-located
                          </span>
                        ) : (
                          <span className="single-chip">
                            {sectorTasks.length} {sectorTasks.length > 1 ? 'blocks' : 'block'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Timeline Grid Track Cell */}
                  <div className="gantt-track-cell">
                    {/* Vertical Hour Grid Lines */}
                    <div className="gantt-grid-lines">
                      {hours.map((h) => (
                        <div key={h} className="gantt-grid-line" />
                      ))}
                    </div>

                    {/* LIVE "NOW" LASER INDICATOR */}
                    <div className="gantt-now-marker" style={{ left: `${nowLeftPct}%` }}>
                      <span className="now-badge">NOW · 04:30</span>
                      <div className="now-line" />
                    </div>

                    {/* Task Bars in this Sector */}
                    {sectorTasks.map((task, idx) => {
                      const offsetMins = taskOffsets[task.id] || 0;
                      const rawWindow = parseWindow(task.time);
                      const startMin = rawWindow.startMin + offsetMins;
                      const durationMin = rawWindow.durationMin;
                      const endMin = startMin + durationMin;
                      
                      const shiftedDisplay = offsetMins !== 0 
                        ? `${minutesToTime(startMin)} - ${minutesToTime(endMin)}` 
                        : rawWindow.display;

                      const leftPct = (startMin / (24 * 60)) * 100;
                      const widthPct = Math.min((durationMin / (24 * 60)) * 100, 100 - leftPct);

                      // Check for collision with Rajdhani/Vande Bharat peak window (07:00 AM - 09:30 AM = 420m to 570m)
                      const isPeakConflict = (startMin < 570 && endMin > 420);

                      const isPiggy = task.status === 'Piggybacked';
                      const isPending = task.status === 'Pending Approval';
                      const isApproved = task.status === 'Approved';

                      let themeClass = 'bar-scheduled';
                      if (isPeakConflict) themeClass = 'bar-conflict';
                      else if (isPending) themeClass = 'bar-pending';
                      else if (isPiggy) themeClass = 'bar-piggybacked';
                      else if (isApproved) themeClass = 'bar-approved';

                      const topOffset = sectorTasks.length > 1 ? 8 + (idx % 2) * 26 : 13;
                      const barHeight = sectorTasks.length > 1 ? 24 : 40;

                      return (
                        <motion.div
                          key={task.id}
                          className={`gantt-bar-wrap ${themeClass}`}
                          style={{
                            left: `${Math.max(0, Math.min(leftPct, 94))}%`,
                            width: `${Math.max(widthPct, 7)}%`,
                            top: `${topOffset}px`,
                            height: `${barHeight}px`,
                          }}
                          onMouseEnter={() => setHoveredTask(task)}
                          onMouseLeave={() => setHoveredTask(null)}
                          whileHover={{ scaleY: 1.05 }}
                        >
                          <div className="gantt-bar-content">
                            <div className="bar-title">
                              <span className="task-type-badge">{task.type}</span>
                              {isPeakConflict && (
                                <span className="conflict-icon" title="⚠️ High Corridor Train Collision Warning!">
                                  <AlertOctagon size={12} className="spin-pulse" />
                                </span>
                              )}
                              {isPiggy && <span className="piggy-icon" title="Co-located Piggyback"><Layers size={11} /></span>}
                              {isPending && <span className="pending-icon" title="Pending Approval"><AlertTriangle size={11} /></span>}
                              {isApproved && <span className="approved-icon"><CheckCircle2 size={11} /></span>}
                            </div>
                            {barHeight > 28 && (
                              <div className="bar-meta">
                                <Clock size={10} /> {shiftedDisplay} {offsetMins !== 0 && <span className="shifted-tag">({offsetMins > 0 ? `+${offsetMins}` : offsetMins}m)</span>}
                              </div>
                            )}
                          </div>

                          {/* Floating Rich Tooltip with Drag & Reschedule Controls */}
                          <AnimatePresence>
                            {hoveredTask && hoveredTask.id === task.id && (
                              <motion.div
                                className="gantt-tooltip"
                                initial={{ opacity: 0, y: 8, scale: 0.95 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 8, scale: 0.95 }}
                                transition={{ duration: 0.15 }}
                                style={{
                                  left: leftPct > 70 ? 'auto' : '0',
                                  right: leftPct > 70 ? '0' : 'auto',
                                }}
                              >
                                <div className="tooltip-header">
                                  <div>
                                    <span className="tooltip-dept">{task.department || 'Railway Ops'}</span>
                                    <h4 className="tooltip-title">{task.type}</h4>
                                  </div>
                                  <span className={`priority-tag priority-${(task.priority || 'low').toLowerCase()}`}>
                                    {task.priority}
                                  </span>
                                </div>

                                <div className="tooltip-details">
                                  <div className="tooltip-row">
                                    <span className="t-label"><Clock size={11} /> Window:</span>
                                    <b className="t-val">{shiftedDisplay}</b>
                                  </div>
                                  <div className="tooltip-row">
                                    <span className="t-label">Location:</span>
                                    <b className="t-val">{task.location}</b>
                                  </div>
                                  {isPeakConflict && (
                                    <div className="tooltip-row conflict-alert-row">
                                      <AlertOctagon size={13} color="#ef4444" />
                                      <span className="conflict-text">Warning: Overlaps Rajdhani Peak Express Schedule!</span>
                                    </div>
                                  )}
                                  <div className="tooltip-row shift-controls-row">
                                    <span className="t-label"><MoveHorizontal size={11} /> Reschedule:</span>
                                    <div className="shift-btn-group">
                                      <button className="shift-btn" onClick={() => handleShiftWindow(task.id, -30)}>-30m</button>
                                      <button className="shift-btn" onClick={() => handleShiftWindow(task.id, 30)}>+30m</button>
                                      <button className="shift-btn" onClick={() => handleShiftWindow(task.id, 60)}>+1h</button>
                                      {offsetMins !== 0 && (
                                        <button className="shift-reset-btn" onClick={() => handleShiftWindow(task.id, -offsetMins)}>Reset</button>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {isPending && (
                                  <button
                                    className="tooltip-approve-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onApprove(task.id);
                                    }}
                                    disabled={isApproving === task.id}
                                  >
                                    <CheckCircle2 size={13} />
                                    {isApproving === task.id ? 'Approving Block…' : 'Approve Block Access'}
                                  </button>
                                )}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </motion.div>
    </div>
  );
}
