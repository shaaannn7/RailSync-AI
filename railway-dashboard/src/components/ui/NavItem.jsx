import { motion } from 'framer-motion';

/**
 * Navigation item for the sidebar.
 * Props:
 *   - id: string – identifier used for active tab selection.
 *   - label: string – visible label.
 *   - Icon: React component – icon to render.
 *   - active: boolean – whether this item is currently selected.
 *   - onClick: function – click handler.
 */
export default function NavItem({ label, Icon, active, onClick }) {
  const className = `nav-item ${active ? 'nav-active' : ''}`;
  return (
    <motion.button
      className={className}
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
    >
      <Icon size={18} />
      <span>{label}</span>
      {active && <span className="nav-pip" />}
    </motion.button>
  );
}
