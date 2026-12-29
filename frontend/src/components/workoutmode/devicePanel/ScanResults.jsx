import { Loader2, SignalHigh, SignalMedium, SignalLow } from 'lucide-react';
import { classifyDevice } from '../../../workoutmode/devices/DeviceClassifier';
import { ROLE_META } from './DeviceRow';

const rssiIcon = (rssi) => {
  const v = rssi ?? -90;
  if (v > -60) return SignalHigh;
  if (v > -75) return SignalMedium;
  return SignalLow;
};

/** Devices the inline scan has heard, strongest signal first. */
const ScanResults = ({ scanning, found, connecting, onConnect }) => (
  <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
    <div className="flex items-center justify-between mb-4">
      <h2 className="text-lg font-semibold text-gray-900">Nearby devices</h2>
      {scanning && (
        <span className="flex items-center gap-1.5 text-xs font-medium text-primary-600">
          <Loader2 size={13} className="animate-spin" /> Scanning…
        </span>
      )}
    </div>
    <div className="space-y-2">
      {found.length === 0 ? (
        <div className="text-center py-6 text-gray-500 text-sm">
          Listening for advertisements — wake your trainer or press a controller button
        </div>
      ) : found.map((hit) => {
        const name = hit.device.name || 'Unknown';
        const role = classifyDevice(name, hit.device.uuids || []);
        const meta = ROLE_META[role] || ROLE_META.unknown;
        const Icon = meta.icon;
        const RssiIcon = rssiIcon(hit.rssi);
        const busy = connecting === hit.device.id;
        return (
          <div
            key={hit.device.id}
            className="flex items-center gap-4 p-4 rounded-xl border border-gray-200 hover:border-primary-300 transition"
          >
            <div className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${meta.bg}`}>
              <Icon size={22} className={meta.color} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-medium text-gray-900 truncate">{name}</div>
              <div className="text-xs text-gray-500 flex items-center gap-1.5">
                {meta.label} · <RssiIcon size={13} /> {hit.rssi ?? '—'} dBm
              </div>
            </div>
            {busy ? (
              <Loader2 size={18} className="animate-spin text-primary-500" />
            ) : (
              <button
                onClick={() => onConnect(hit)}
                className="px-3 py-1.5 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition"
              >
                Connect
              </button>
            )}
          </div>
        );
      })}
    </div>
  </div>
);

export default ScanResults;
