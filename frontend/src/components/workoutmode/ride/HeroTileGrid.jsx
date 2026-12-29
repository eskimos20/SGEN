import { Heart, Zap, RotateCw, Gauge } from 'lucide-react';
import HeroTile from './HeroTile';

/** The four big ride metrics (HR / power / cadence / speed) with
 *  ride avg/max underneath. */
const HeroTileGrid = ({ telemetry, powerZone, avgSpeedKmh, immersive }) => (
  <div className="grid grid-cols-4 gap-1.5 sm:gap-2 flex-shrink-0">
    <HeroTile icon={Heart} label="Heart Rate" value={telemetry.heartRate} unit="bpm" accent="text-red-600"
      avg={telemetry.avgHeartRate} max={telemetry.maxHeartRate} flat={immersive} />
    <HeroTile icon={Zap} label="Power" value={telemetry.powerWatts != null ? Math.round(telemetry.powerWatts) : null} unit="W" big
      valueStyle={powerZone ? { color: powerZone.color } : undefined}
      avg={telemetry.avgPowerWatts} max={telemetry.maxPowerWatts} flat={immersive} />
    <HeroTile icon={RotateCw} label="Cadence" value={telemetry.cadenceRpm != null ? Math.round(telemetry.cadenceRpm) : null} unit="rpm"
      avg={telemetry.avgCadenceRpm} max={telemetry.maxCadenceRpm} flat={immersive} />
    <HeroTile icon={Gauge} label="Speed" value={telemetry.speedKmh != null ? Math.round(telemetry.speedKmh * 10) / 10 : null} unit="km/h"
      sub={`${avgSpeedKmh != null ? avgSpeedKmh.toFixed(1) : '—'} km/h · ${telemetry.distanceMeters != null ? (telemetry.distanceMeters / 1000).toFixed(1) : '0.0'} km`} flat={immersive} />
  </div>
);

export default HeroTileGrid;
