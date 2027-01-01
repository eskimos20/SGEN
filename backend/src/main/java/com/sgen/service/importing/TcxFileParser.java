package com.sgen.service.importing;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.time.Instant;

/**
 * TCX (Training Center XML) — Garmin's older export format, still common
 * in Strava-era archives. Namespace-agnostic element lookup since TCX
 * dialects vary in their extension namespaces.
 */
public final class TcxFileParser {

    private TcxFileParser() {}

    public static boolean looksLikeTcx(byte[] bytes) {
        if (bytes == null || bytes.length > 2048 && false) return false;
        String head = new String(bytes, 0, Math.min(bytes.length, 2048));
        return head.contains("TrainingCenterDatabase");
    }

    public static ParsedActivity parse(byte[] bytes) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            // No external entities — TCX files are user-supplied input.
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setNamespaceAware(false);
            Document doc = factory.newDocumentBuilder().parse(new ByteArrayInputStream(bytes));

            ParsedActivity out = new ParsedActivity();
            NodeList activities = doc.getElementsByTagName("Activity");
            if (activities.getLength() == 0) throw new IllegalArgumentException("No Activity element in TCX");
            Element activity = (Element) activities.item(0);
            out.sportToken = activity.getAttribute("Sport");

            long firstTs = -1;
            double hrSum = 0, powerSum = 0, cadSum = 0;
            int hrN = 0, powerN = 0, cadN = 0;
            int maxHr = 0, maxPower = 0;

            NodeList laps = activity.getElementsByTagName("Lap");
            for (int li = 0; li < laps.getLength(); li++) {
                Element lap = (Element) laps.item(li);
                String lapStart = lap.getAttribute("StartTime");
                long lapStartEpoch = parseTime(lapStart);
                if (out.startTimeSeconds == null) out.startTimeSeconds = lapStartEpoch;
                if (firstTs < 0) firstTs = lapStartEpoch;
                if (lapStartEpoch > firstTs) out.lapStartTimes.add(lapStartEpoch);

                if (li == 0) {
                    // Lap 0 usually carries the session-level aggregates.
                    out.durationSeconds = intOrNull(text(lap, "TotalTimeSeconds"));
                    out.distanceMeters = dblOrNull(text(lap, "DistanceMeters"));
                    out.calories = intOrNull(text(lap, "Calories"));
                } else {
                    // Duration/distance accumulate across laps.
                    Integer lapDur = intOrNull(text(lap, "TotalTimeSeconds"));
                    Double lapDist = dblOrNull(text(lap, "DistanceMeters"));
                    if (lapDur != null && out.durationSeconds != null) out.durationSeconds += lapDur;
                    if (lapDist != null && out.distanceMeters != null) out.distanceMeters += lapDist;
                    Integer lapCal = intOrNull(text(lap, "Calories"));
                    if (lapCal != null && out.calories != null) out.calories += lapCal;
                }

                NodeList points = lap.getElementsByTagName("Trackpoint");
                for (Node pNode : iterable(points)) {
                    if (!(pNode instanceof Element tp)) continue;
                    long ts = parseTime(text(tp, "Time"));
                    if (ts <= 0) continue;
                    out.time.add((double) (ts - firstTs));

                    // HR sits in HeartRateBpm/Value — scoped so no TPX
                    // extension value can be mistaken for heart rate.
                    Integer hr = null;
                    NodeList hrBpm = tp.getElementsByTagName("HeartRateBpm");
                    if (hrBpm.getLength() > 0 && hrBpm.item(0) instanceof Element h) {
                        hr = intOrNull(text(h, "Value"));
                    }
                    out.heartrate.add(hr != null ? hr : 0);
                    if (hr != null && hr > 0) { hrSum += hr; hrN++; if (hr > maxHr) maxHr = hr; }

                    // Watts and Speed live in the TPX extension; both are
                    // simple tags within the trackpoint subtree.
                    Integer watts = null;
                    NodeList wattNodes = tp.getElementsByTagName("Watts");
                    if (wattNodes.getLength() > 0) watts = intOrNull(wattNodes.item(0).getTextContent());
                    out.watts.add(watts != null ? watts.doubleValue() : 0);
                    if (watts != null && watts > 0) { powerSum += watts; powerN++; if (watts > maxPower) maxPower = watts; }

                    Double speed = null;
                    NodeList speedNodes = tp.getElementsByTagName("Speed");
                    if (speedNodes.getLength() > 0) speed = dblOrNull(speedNodes.item(0).getTextContent());
                    out.velocity.add(speed != null ? speed : 0);

                    out.distance.add(dblOrNull(text(tp, "DistanceMeters")) != null
                            ? dblOrNull(text(tp, "DistanceMeters")) : 0);
                    out.altitude.add(dblOrNull(text(tp, "AltitudeMeters")) != null
                            ? dblOrNull(text(tp, "AltitudeMeters")) : 0);

                    Double lat = dblOrNull(text(tp, "LatitudeDegrees"));
                    Double lng = dblOrNull(text(tp, "LongitudeDegrees"));
                    out.latlng.add(lat != null && lng != null ? new double[]{lat, lng} : null);

                    Integer cad = intOrNull(text(tp, "Cadence"));
                    out.cadence.add(cad != null ? cad.doubleValue() : 0);
                    if (cad != null && cad > 0) { cadSum += cad; cadN++; }
                }
            }

            if (hrN > 0) out.avgHr = (int) Math.round(hrSum / hrN);
            if (maxHr > 0) out.maxHr = maxHr;
            if (powerN > 0) out.avgPower = powerSum / powerN;
            if (maxPower > 0) out.maxPower = (double) maxPower;
            if (cadN > 0) out.avgCadence = cadSum / cadN;
            if (out.durationSeconds != null && out.distanceMeters != null && out.durationSeconds > 0) {
                out.avgSpeed = out.distanceMeters / out.durationSeconds;
            }
            computeElevationGainLoss(out);
            return out;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a valid TCX file: " + e.getMessage());
        }
    }

    static void computeElevationGainLoss(ParsedActivity out) {
        double gain = 0, loss = 0;
        Double prev = null;
        for (Double alt : out.altitude) {
            if (alt != null && alt > 0) {
                if (prev != null) {
                    double d = alt - prev;
                    if (d > 0) gain += d; else loss -= d;
                }
                prev = alt;
            }
        }
        if (out.elevationGain == null && gain > 0) out.elevationGain = gain;
        if (out.elevationLoss == null && loss > 0) out.elevationLoss = loss;
    }

    private static Iterable<Node> iterable(NodeList list) {
        return () -> new java.util.Iterator<>() {
            private int i = 0;
            public boolean hasNext() { return i < list.getLength(); }
            public Node next() { return list.item(i++); }
        };
    }

    private static String text(Element parent, String tag) {
        NodeList nodes = parent.getElementsByTagName(tag);
        return nodes.getLength() > 0 ? nodes.item(0).getTextContent() : null;
    }

    static long parseTime(String iso) {
        if (iso == null || iso.isBlank()) return 0;
        try {
            return Instant.parse(iso.trim()).getEpochSecond();
        } catch (Exception e) {
            return 0;
        }
    }

    static Integer intOrNull(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return (int) Math.round(Double.parseDouble(s.trim()));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static Double dblOrNull(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return Double.parseDouble(s.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
