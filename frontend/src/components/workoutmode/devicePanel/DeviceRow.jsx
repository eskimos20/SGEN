import { Bike, Gamepad2, Heart, Loader2, Radio, Trash2, Zap } from 'lucide-react';

export const ROLE_META = {
  trainer: { icon: Bike, label: 'Trainer', color: 'text-orange-600', bg: 'bg-orange-100' },
  controller: { icon: Gamepad2, label: 'Controller', color: 'text-blue-600', bg: 'bg-blue-100' },
  hr: { icon: Heart, label: 'Heart Rate', color: 'text-red-600', bg: 'bg-red-100' },
  power: { icon: Zap, label: 'Power Meter', color: 'text-yellow-600', bg: 'bg-yellow-100' },
  unknown: { icon: Radio, label: 'Device', color: 'text-gray-600', bg: 'bg-gray-100' },
};

/** One device row. Lives at module level — a component created inside
 *  the panel's render remounts on every telemetry tick and its buttons
 *  visibly flicker under the cursor. */
const DeviceRow = ({ d, connected, showConnect, busy, onConnect, onForget }) => {
  const meta = ROLE_META[d.role] || ROLE_META.unknown;
  const Icon = meta.icon;
  return (
    <div className={`flex items-center gap-4 p-4 rounded-xl border transition ${
      connected ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200 hover:border-gray-300'
    }`}>
      <div className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${connected ? meta.bg : 'bg-gray-100'}`}>
        <Icon size={22} className={connected ? meta.color : 'text-gray-400'} />
      </div>
      <div className="flex-1 min-w-0">
        <div className={`font-medium truncate ${connected ? 'text-gray-900' : 'text-gray-600'}`}>{d.name}</div>
        <div className="text-xs text-gray-500">
          {meta.label}{d.side && d.side !== 'NONE' ? ` · ${d.side === 'LEFT' ? 'Left' : 'Right'}` : ''}
        </div>
      </div>
      {busy && <Loader2 size={18} className="animate-spin text-primary-500" />}
      {connected ? (
        <>
          <span className="flex items-center gap-1.5 text-xs font-medium text-green-700 bg-green-100 px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" /> Connected
          </span>
          <button onClick={() => onForget(d)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Disconnect & forget">
            <Trash2 size={16} />
          </button>
        </>
      ) : showConnect && (
        <>
          {!busy && (
            <button
              onClick={() => onConnect(d)}
              className="px-3 py-1.5 text-sm font-medium text-primary-600 hover:bg-primary-50 rounded-lg transition"
            >
              Connect
            </button>
          )}
          <button onClick={() => onForget(d)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Forget">
            <Trash2 size={16} />
          </button>
        </>
      )}
    </div>
  );
};

export default DeviceRow;
