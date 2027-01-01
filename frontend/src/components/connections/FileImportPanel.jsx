import { useState, useRef, useCallback } from 'react';
import api from '../../api/axios';
import { Upload, Loader2, CheckCircle, FileUp } from 'lucide-react';

/**
 * Import activity files (Strava/Garmin exports) into SGEN: the user picks
 * zip/fit/tcx/gpx files, they upload in one batch and the backend job
 * parses them locally, saves them to the activity history and then
 * uploads each file to Intervals.icu. Progress is polled while running.
 */
export default function FileImportPanel() {
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const pollStatus = useCallback(async () => {
    try {
      const res = await api.get('/import/files/status');
      setJob(res.data);
      if (res.data.state === 'RUNNING') {
        setTimeout(pollStatus, 2000);
      }
    } catch (e) { /* status is best-effort */ }
  }, []);

  const handleFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;

    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      files.forEach(f => form.append('files', f));
      await api.post('/import/files', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000
      });
      setJob({ state: 'RUNNING', processed: 0, totalFiles: 0, imported: 0, duplicates: 0, failed: 0, skipped: 0, files: [] });
      pollStatus();
    } catch (e) {
      setError(e.response?.data?.error || 'Could not start the import.');
    } finally {
      setUploading(false);
    }
  };

  const running = job?.state === 'RUNNING';
  const done = job?.state === 'DONE';

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
      <p className="text-sm font-medium text-gray-800 mb-1">Import files</p>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".zip,.fit,.tcx,.gpx,.gz"
        className="hidden"
        onChange={handleFiles}
      />

      {running ? (
        <div className="space-y-1">
          <p className="text-sm text-blue-700 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Importing… {job.processed}/{job.totalFiles || '?'} files
          </p>
          <p className="text-xs text-gray-500">
            {job.imported} imported · {job.duplicates} duplicates · {job.failed} failed
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {done && (
            <div className="text-sm space-y-1">
              <p className="text-green-700 flex items-center gap-2">
                <CheckCircle className="h-4 w-4" />
                Import complete — {job.imported} imported
                {job.duplicates > 0 && ` · ${job.duplicates} already existed`}
                {job.failed > 0 && ` · ${job.failed} failed`}
              </p>
              {job.files?.filter(f => f.status === 'failed').slice(0, 5).map(f => (
                <p key={f.filename} className="text-xs text-red-600">
                  {f.filename}: {f.detail}
                </p>
              ))}
            </div>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center justify-center gap-2 px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-700 text-white hover:bg-gray-800 disabled:opacity-50 whitespace-nowrap"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              Browse import files
            </button>
            <p className="text-xs text-gray-500">
              Import activity files from Strava or Garmin Connect exports — zip archives,
              .fit, .tcx or .gpx (also gzipped). Files are imported into SGEN first,
              then uploaded to Intervals.icu.
            </p>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
    </div>
  );
}
