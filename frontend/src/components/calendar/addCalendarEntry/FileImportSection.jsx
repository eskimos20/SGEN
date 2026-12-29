import { useEffect, useRef } from 'react';
import { CheckCircle, FileUp } from 'lucide-react';
import { ACCEPTED_EXTENSIONS } from './entryCategories';

/** Optional FIT/TCX/GPX dropzone for workout and race entries. */
const FileImportSection = ({ file, onFile }) => {
  const fileInputRef = useRef(null);

  // Clearing the file must also clear the input value — otherwise the
  // browser won't fire onChange when the same file is picked again.
  useEffect(() => {
    if (!file && fileInputRef.current) fileInputRef.current.value = '';
  }, [file]);

  return (
    <div className="space-y-3 border border-blue-200 rounded-xl p-4 bg-blue-50">
      <div>
        <p className="text-xs font-medium text-blue-700">Import activity file (FIT, TCX, GPX)</p>
        <p className="text-xs text-blue-600 mt-1">
          💡 Optional: Add an activity file (FIT, TCX, GPX) for structured workout data
        </p>
      </div>
      <div
        onDrop={(e) => {
          e.preventDefault();
          const dropped = e.dataTransfer.files[0];
          if (dropped) onFile(dropped);
        }}
        onDragOver={(e) => e.preventDefault()}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
          file ? 'border-green-300 bg-green-50' : 'border-blue-300 hover:border-blue-400 hover:bg-blue-100/50'
        }`}
      >
        {file ? (
          <div className="flex flex-col items-center gap-1.5">
            <CheckCircle className="h-7 w-7 text-green-500" />
            <p className="text-sm font-medium text-green-700">{file.name}</p>
            <p className="text-xs text-gray-500">{(file.size / 1024).toFixed(1)} KB — Click to change</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <FileUp className="h-7 w-7 text-blue-400" />
            <p className="text-sm font-medium text-gray-600">Drag & drop or click to select</p>
            <p className="text-xs text-gray-400">Supported: .fit, .tcx, .gpx, .zip, .gz</p>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          onChange={(e) => {
            const selected = e.target.files[0];
            if (selected) onFile(selected);
          }}
          className="hidden"
        />
      </div>
    </div>
  );
};

export default FileImportSection;
