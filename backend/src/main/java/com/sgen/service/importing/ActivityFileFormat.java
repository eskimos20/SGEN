package com.sgen.service.importing;

/**
 * Detects and parses activity files by content, not just extension —
 * exports inside zips occasionally carry wrong or missing suffixes.
 */
public enum ActivityFileFormat {
    FIT, TCX, GPX;

    /** Null when the bytes are not a recognized activity file. */
    public static ActivityFileFormat detect(String filename, byte[] bytes) {
        if (FitFileParser.looksLikeFit(bytes)) return FIT;
        if (TcxFileParser.looksLikeTcx(bytes)) return TCX;
        if (GpxFileParser.looksLikeGpx(bytes)) return GPX;
        // Content sniffing failed — fall back to the extension, since a
        // minimal or oddly-encoded file can still parse by format rules.
        String lower = filename != null ? filename.toLowerCase() : "";
        if (lower.endsWith(".fit")) return FIT;
        if (lower.endsWith(".tcx")) return TCX;
        if (lower.endsWith(".gpx")) return GPX;
        return null;
    }

    public ParsedActivity parse(byte[] bytes) {
        return switch (this) {
            case FIT -> FitFileParser.parse(bytes);
            case TCX -> TcxFileParser.parse(bytes);
            case GPX -> GpxFileParser.parse(bytes);
        };
    }
}
