import { useState } from 'react';

/** Hover tooltip used by the stat cards. */
export const Tooltip = ({ text, children }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative inline-block w-full" onMouseEnter={() => setVisible(true)} onMouseLeave={() => setVisible(false)}>
      {children}
      {visible && (
        <div className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 bg-gray-900 text-white text-xs rounded-lg px-3 py-2 shadow-xl pointer-events-none text-left leading-relaxed">
          {text}
          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900" />
        </div>
      )}
    </div>
  );
};

/**
 * One metric card in the activity stats grid: icon, value and label
 * inside a tooltip with the metric's explanation.
 */
const StatCard = ({ icon: Icon, iconCls, value, label, tooltip }) => (
  <Tooltip text={tooltip}>
    <div className="bg-white rounded-lg p-3 text-center shadow-sm cursor-default">
      <Icon className={`h-5 w-5 mx-auto mb-1 ${iconCls}`} />
      <div className="text-lg font-bold text-gray-900">{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  </Tooltip>
);

export default StatCard;
