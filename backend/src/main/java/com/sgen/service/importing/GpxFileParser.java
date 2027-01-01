package com.sgen.service.importing;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;

/**
 * GPX — the lowest-common-dominator export format. No laps or summary
 * fields; everything is derived from trackpoints. Heart rate/power live
 * in vendor extensions (gpxtpx:hr, gpxtpx:power or ns3 variants) — looked
 * up by local name since namespaces differ between exporters.
 */
public final class GpxFileParser {

    private GpxFileParser() {}

    public static boolean looksLikeGpx(byte[] bytes) {
        String head = new String(bytes, 0, Math.min(bytes.length, 2048));
        return head.contains("<gpx");
    }

    public static ParsedActivity parse(byte[] bytes) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setNamespaceAware(false);
            Document doc = factory.newDocumentBuilder().parse(new ByteArrayInputStream(bytes));

            ParsedActivity out = new ParsedActivity();
            NodeList names = doc.getElementsByTagName("name");
            if (names.getLength() > 0) out.name = names.item(0).getTextContent();

            long firstTs = -1;
            double hrSum = 0, powerSum = 0;
            int hrN = 0, powerN = 0, maxHr = 0, maxPower = 0;
            double totalDist = 0;
            double[] lastPos = null;

            NodeList points = doc.getElementsByTagName("trkpt");
            for (Node pNode : iterable(points)) {
                if (!(pNode instanceof Element tp)) continue;
                long ts = TcxFileParser.parseTime(text(tp, "time"));
                if (ts <= 0) continue;
                if (firstTs < 0) {
                    firstTs = ts;
                    out.startTimeSeconds = ts;
                }
                out.time.add((double) (ts - firstTs));

                double lat = attr(tp, "lat"), lng = attr(tp, "lon");
                out.latlng.add(new double[]{lat, lng});

                Double ele = TcxFileParser.dblOrNull(text(tp, "ele"));
                out.altitude.add(ele != null ? ele : 0);

                // Accumulate distance — GPX has no distance element.
                if (lastPos != null) {
                    totalDist += haversine(lastPos[0], lastPos[1], lat, lng);
                }
                lastPos = new double[]{lat, lng};
                out.distance.add(totalDist);

                Integer hr = extensionInt(tp, "hr");
                out.heartrate.add(hr != null ? hr : 0);
                if (hr != null && hr > 0) { hrSum += hr; hrN++; if (hr > maxHr) maxHr = hr; }

                Integer watts = extensionInt(tp, "power");
                out.watts.add(watts != null ? watts.doubleValue() : 0);
                if (watts != null && watts > 0) { powerSum += watts; powerN++; if (watts > maxPower) maxPower = watts; }

                Integer cad = extensionInt(tp, "cad");
                out.cadence.add(cad != null ? cad.doubleValue() : 0);

                // Speed: some exporters include it; most don't — derived later.
                Double speed = extensionDouble(tp, "speed");
                out.velocity.add(speed != null ? speed : 0);
            }

            if (out.time.isEmpty()) throw new IllegalArgumentException("No trackpoints in GPX");
            out.durationSeconds = (int) Math.round(out.time.get(out.time.size() - 1));
            out.distanceMeters = totalDist;
            if (out.durationSeconds > 0 && totalDist > 0) out.avgSpeed = totalDist / out.durationSeconds;

            // Derive velocity from distance when the file carries none.
            for (int i = 1; i < out.time.size(); i++) {
                if (out.velocity.get(i) == 0) {
                    double dt = out.time.get(i) - out.time.get(i - 1);
                    if (dt > 0) {
                        out.velocity.set(i, (out.distance.get(i) - out.distance.get(i - 1)) / dt);
                    }
                }
            }

            if (hrN > 0) out.avgHr = (int) Math.round(hrSum / hrN);
            if (maxHr > 0) out.maxHr = maxHr;
            if (powerN > 0) out.avgPower = powerSum / powerN;
            if (maxPower > 0) out.maxPower = (double) maxPower;
            TcxFileParser.computeElevationGainLoss(out);
            return out;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a valid GPX file: " + e.getMessage());
        }
    }

    /** Haversine distance in meters between two lat/lng points. */
    static double haversine(double lat1, double lng1, double lat2, double lng2) {
        double r = 6371000;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** Extension values appear under varying namespaces — match by local tag name. */
    private static Integer extensionInt(Element tp, String localName) {
        NodeList all = tp.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            Node n = all.item(i);
            String name = n.getLocalName() != null ? n.getLocalName() : n.getNodeName();
            if (name.toLowerCase().endsWith(localName.toLowerCase())
                    && !name.equalsIgnoreCase("heartrate")) {
                return TcxFileParser.intOrNull(n.getTextContent());
            }
        }
        return null;
    }

    private static Double extensionDouble(Element tp, String localName) {
        Integer asInt = extensionInt(tp, localName);
        if (asInt != null) return asInt.doubleValue();
        NodeList all = tp.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            Node n = all.item(i);
            String name = n.getLocalName() != null ? n.getLocalName() : n.getNodeName();
            if (name.equalsIgnoreCase(localName)) {
                return TcxFileParser.dblOrNull(n.getTextContent());
            }
        }
        return null;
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

    private static double attr(Element el, String name) {
        try {
            return Double.parseDouble(el.getAttribute(name));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
