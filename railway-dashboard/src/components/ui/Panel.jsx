import { motion } from 'framer-motion';

/**
 * Generic container used for the dashboard panels.
 * Props:
 *   - title: string – main heading for the panel.
 *   - subtitle: string (optional) – secondary description.
 *   - icon: React component (optional) – icon shown beside the title.
 *   - actions: React node (optional) – anything rendered on the panel header’s right side (e.g., a refresh button).
 *   - children: React node – panel body content.
 */
export default function Panel({ title, subtitle, icon: Icon, actions, className = '', children }) {
  return (
    <motion.div
      className={`panel ${className}`.trim()}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
    >
      <motion.div
        className="panel-heading"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.1, duration: 0.5, type: 'spring' }}
      >
        <div>
          {Icon && (
            <motion.div
              className="panel-title-row"
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20 }}
            >
              <span className="section-icon"><Icon size={17} /></span>
              <h2>{title}</h2>
            </motion.div>
          )}
          {!Icon && <h2>{title}</h2>}
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div>{actions}</div>}
      </motion.div>
      <motion.div
        className="panel-content"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2, duration: 0.5, type: 'spring' }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
