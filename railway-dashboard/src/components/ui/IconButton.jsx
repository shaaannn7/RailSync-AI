/**
 * Interactive icon button with optional unread badge count.
 * Props:
 *   - icon: React component – the icon to display.
 *   - onClick: function (optional) – click handler.
 *   - ariaLabel: string – accessible label for screen readers.
 *   - badgeCount: number (optional) – count shown in glowing badge.
 */
export default function IconButton({ icon: Icon, onClick, ariaLabel, badgeCount = 0 }) {
  return (
    <button className="icon-button" onClick={onClick} aria-label={ariaLabel}>
      <Icon size={18} />
      {badgeCount > 0 && (
        <span className="icon-badge" aria-hidden="true">
          {badgeCount > 9 ? '9+' : badgeCount}
        </span>
      )}
    </button>
  );
}

