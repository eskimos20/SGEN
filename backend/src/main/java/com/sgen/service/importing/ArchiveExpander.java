package com.sgen.service.importing;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.GZIPInputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Expands uploaded containers into individual activity files: zip archives
 * (Strava/Garmin exports — one level deep, directories flattened) and
 * gzipped singles (.fit.gz/.gpx.gz, the classic Strava export shape).
 * Guarded against zip bombs by a total-size cap.
 */
public final class ArchiveExpander {

    private ArchiveExpander() {}

    /** Expanded files never exceed this combined size — a zip bomb guard. */
    private static final long MAX_EXPANDED_BYTES = 512L * 1024 * 1024;
    private static final int MAX_FILES = 5000;

    public record ImportFile(String filename, byte[] bytes) {}

    public static boolean isZip(byte[] bytes) {
        return bytes != null && bytes.length > 4 && bytes[0] == 'P' && bytes[1] == 'K'
                && bytes[2] == 3 && bytes[3] == 4;
    }

    public static boolean isGzip(byte[] bytes) {
        return bytes != null && bytes.length > 2 && bytes[0] == (byte) 0x1f && bytes[1] == (byte) 0x8b;
    }

    /** One uploaded file → zero or more activity files. */
    public static List<ImportFile> expand(String filename, byte[] bytes) {
        List<ImportFile> out = new ArrayList<>();
        if (isZip(bytes)) {
            unzip(bytes, out);
        } else if (isGzip(bytes)) {
            byte[] inner = gunzip(bytes);
            String innerName = filename != null && filename.toLowerCase().endsWith(".gz")
                    ? filename.substring(0, filename.length() - 3) : filename;
            out.add(new ImportFile(innerName, inner));
        } else {
            out.add(new ImportFile(filename, bytes));
        }
        return out;
    }

    private static void unzip(byte[] bytes, List<ImportFile> out) {
        long total = 0;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            byte[] buffer = new byte[64 * 1024];
            while ((entry = zip.getNextEntry()) != null) {
                if (out.size() >= MAX_FILES) break;
                if (entry.isDirectory()) continue;
                String name = entry.getName();
                // Flatten directories — keep only the file name, skip hidden/osx cruft.
                int slash = name.lastIndexOf('/');
                if (slash >= 0) name = name.substring(slash + 1);
                if (name.startsWith(".") || name.isBlank()) continue;

                ByteArrayOutputStream content = new ByteArrayOutputStream();
                int read;
                while ((read = zip.read(buffer)) > 0) {
                    total += read;
                    if (total > MAX_EXPANDED_BYTES) {
                        throw new IllegalArgumentException("Archive expands beyond the size limit");
                    }
                    content.write(buffer, 0, read);
                }
                byte[] fileBytes = content.toByteArray();
                // Nested gzip entries (.fit.gz inside the zip — Strava's shape).
                if (isGzip(fileBytes) && name.toLowerCase().endsWith(".gz")) {
                    out.add(new ImportFile(name.substring(0, name.length() - 3), gunzip(fileBytes)));
                } else {
                    out.add(new ImportFile(name, fileBytes));
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Could not read zip archive: " + e.getMessage());
        }
    }

    private static byte[] gunzip(byte[] bytes) {
        try (GZIPInputStream gz = new GZIPInputStream(new ByteArrayInputStream(bytes));
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            gz.transferTo(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalArgumentException("Could not decompress gzip file: " + e.getMessage());
        }
    }
}
