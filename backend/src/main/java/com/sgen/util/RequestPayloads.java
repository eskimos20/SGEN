package com.sgen.util;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Boundary validation for untyped request bodies. A {@code Map<String, Object>}
 * request body is genuinely untyped JSON — these helpers validate the shape
 * element by element and throw {@link IllegalArgumentException} with a useful
 * message instead of relying on unchecked casts that fail far from the cause.
 */
public final class RequestPayloads {

    private RequestPayloads() {}

    /** The value at {@code key} as a list of string-keyed maps, or null when absent. */
    @SuppressWarnings("unchecked")
    public static List<Map<String, Object>> listOfMaps(Map<String, Object> body, String key) {
        Object value = body.get(key);
        if (value == null) return null;
        if (!(value instanceof List<?> raw)) {
            throw new IllegalArgumentException("'" + key + "' must be an array");
        }
        var out = new ArrayList<Map<String, Object>>(raw.size());
        for (int i = 0; i < raw.size(); i++) {
            Object el = raw.get(i);
            if (!(el instanceof Map)) {
                throw new IllegalArgumentException("'" + key + "[" + i + "]' must be an object");
            }
            // Jackson only ever deserializes JSON objects to string-keyed maps,
            // so this cast is safe once the element is known to be a Map.
            out.add((Map<String, Object>) el);
        }
        return out;
    }

    /** The value at {@code key} as a string-keyed map, or null when absent. */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> mapAt(Map<String, Object> body, String key) {
        Object value = body.get(key);
        if (value == null) return null;
        if (!(value instanceof Map)) {
            throw new IllegalArgumentException("'" + key + "' must be an object");
        }
        return (Map<String, Object>) value;
    }

    /** The value at {@code key} as a plain list, or null when absent. */
    public static List<Object> listAt(Map<String, Object> body, String key) {
        Object value = body.get(key);
        if (value == null) return null;
        if (!(value instanceof List<?> raw)) {
            throw new IllegalArgumentException("'" + key + "' must be an array");
        }
        return new ArrayList<>(raw);
    }

    /** The value at {@code key} as a list of string-to-string maps, or null when absent. */
    public static List<Map<String, String>> listOfStringMaps(Map<String, Object> body, String key) {
        List<Map<String, Object>> raw = listOfMaps(body, key);
        if (raw == null) return null;
        var out = new ArrayList<Map<String, String>>(raw.size());
        for (int i = 0; i < raw.size(); i++) {
            var m = raw.get(i);
            var sm = new java.util.HashMap<String, String>();
            for (var e : m.entrySet()) {
                if (!(e.getValue() instanceof String s)) {
                    throw new IllegalArgumentException("'" + key + "[" + i + "]." + e.getKey() + "' must be a string");
                }
                sm.put(e.getKey(), s);
            }
            out.add(sm);
        }
        return out;
    }
}
