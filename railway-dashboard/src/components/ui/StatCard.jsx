import { motion } from 'framer-motion';

/**
 * Reusable telemetry statistic card component with animated sparklines.
 * Props:
 *   - icon: React component (Lucide icon) to display.
 *   - label: string – label of the stat.
 *   - value: string | number – metric value.
 *   - detail: string – small trend / context badge text.
 *   - tone: string – one of "mint", "blue", "violet", "coral".
 */
export default function StatCard({ icon: Icon, label, value, detail, tone = 'blue' }) {
  const toneClass = `stat-${tone}`;
  return (
    <motion.article
      className={`stat-card ${toneClass}`}
      whileHover={{ scale: 1.028, y: -4 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
    >
      <div className="stat-card-top">
        <span className="stat-icon" aria-hidden="true">
          <Icon size={18} />
        </span>
        <span className="stat-detail">{detail}</span>
      </div>
      <p className="stat-label">{label}</p>
      <strong className="stat-value">{value}</strong>
      
      <div className="stat-sparkline" aria-hidden="true">
        <span className="stat-bar" style={{ height: '35%' }} />
        <span className="stat-bar" style={{ height: '65%' }} />
        <span className="stat-bar" style={{ height: '50%' }} />
        <span className="stat-bar" style={{ height: '80%' }} />
        <span className="stat-bar" style={{ height: '60%' }} />
        <span className="stat-bar" style={{ height: '95%' }} />
        <span className="stat-bar" style={{ height: '75%' }} />
      </div>
    </motion.article>
  );
}
