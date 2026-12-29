import { bleBlocker, adapterHint } from './bleEnvironment';

/** Environment warnings — insecure context, missing browser flags,
 *  adapter off. Only the blocker that actually applies renders. */
const BleWarnings = ({ adapterReady, bleOk }) => {
  const blocker = bleBlocker();
  return (
    <>
      {blocker === 'insecure' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          Web Bluetooth needs a secure context — open this page over <strong>HTTPS</strong> (or on localhost)
          to connect your trainer, Zwift Click/Play and sensors.
        </div>
      )}
      {blocker === 'linux-flag' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          On Linux, Chrome keeps Web Bluetooth behind a flag — enable <strong>Experimental Web Platform
          features</strong> in <code>chrome://flags</code>, restart the browser and reload this page.
        </div>
      )}
      {bleOk && !adapterReady && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          {adapterHint()}
        </div>
      )}
      {blocker === 'unsupported' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          Web Bluetooth is unavailable in this browser. Use <strong>Chrome or Edge over HTTPS</strong> to connect
          your trainer, Zwift Click/Play and sensors directly from the page.
        </div>
      )}
    </>
  );
};

export default BleWarnings;
