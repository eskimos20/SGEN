package com.sgen.service.importing;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.zip.GZIPOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

class ArchiveExpanderTest {

    private byte[] zip(String name, byte[] content) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry(name));
            zip.write(content);
            zip.closeEntry();
        }
        return out.toByteArray();
    }

    private byte[] gzip(byte[] content) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (GZIPOutputStream gz = new GZIPOutputStream(out)) {
            gz.write(content);
        }
        return out.toByteArray();
    }

    @Test
    void plainFilePassesThrough() {
        byte[] content = "data".getBytes();
        List<ArchiveExpander.ImportFile> files = ArchiveExpander.expand("ride.fit", content);
        assertEquals(1, files.size());
        assertEquals("ride.fit", files.get(0).filename());
        assertArrayEquals(content, files.get(0).bytes());
    }

    @Test
    void zipEntriesAreFlattened() throws Exception {
        byte[] content = "fit-bytes".getBytes();
        byte[] archive = zip("activities/2026/ride.fit", content);
        List<ArchiveExpander.ImportFile> files = ArchiveExpander.expand("export.zip", archive);
        assertEquals(1, files.size());
        assertEquals("ride.fit", files.get(0).filename(), "directories flattened");
        assertArrayEquals(content, files.get(0).bytes());
    }

    @Test
    void gzipInsideZipIsInflatedAndRenamed() throws Exception {
        // Strava exports hold .fit.gz entries inside the zip.
        byte[] fitContent = "fit-bytes".getBytes();
        byte[] archive = zip("activities/123.fit.gz", gzip(fitContent));
        List<ArchiveExpander.ImportFile> files = ArchiveExpander.expand("strava.zip", archive);
        assertEquals(1, files.size());
        assertEquals("123.fit", files.get(0).filename());
        assertArrayEquals(fitContent, files.get(0).bytes());
    }

    @Test
    void standaloneGzipIsInflated() throws Exception {
        byte[] content = "fit-bytes".getBytes();
        List<ArchiveExpander.ImportFile> files = ArchiveExpander.expand("ride.fit.gz", gzip(content));
        assertEquals("ride.fit", files.get(0).filename());
        assertArrayEquals(content, files.get(0).bytes());
    }

    @Test
    void hiddenFilesAreSkipped() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry("__MACOSX/._ride.fit"));
            zip.write("junk".getBytes());
            zip.closeEntry();
            zip.putNextEntry(new ZipEntry("ride.fit"));
            zip.write("real".getBytes());
            zip.closeEntry();
        }
        List<ArchiveExpander.ImportFile> files = ArchiveExpander.expand("export.zip", out.toByteArray());
        assertEquals(1, files.size());
        assertEquals("ride.fit", files.get(0).filename());
    }
}
