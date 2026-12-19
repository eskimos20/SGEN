package com.sgen.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * A BLE/DirCon device the user chose to remember in Workout Mode.
 * The actual link lives in the browser (Web Bluetooth / GearLink WS);
 * this row is the cross-machine roster.
 */
@Entity
@Table(name = "paired_device",
        uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "address"}))
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PairedDevice {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** Transport-level identity — Web BLE id or MAC/DirCon address. */
    @Column(name = "address", nullable = false, length = 128)
    private String address;

    @Column(name = "name", length = 255)
    private String name;

    /** trainer | controller | hr | power | unknown */
    @Column(name = "role", length = 32)
    private String role;

    /** webble | dircon */
    @Column(name = "transport", length = 16)
    private String transport;

    /** Discovered service UUIDs — cached so reconnect skips discovery. */
    @Column(name = "services_json", columnDefinition = "TEXT")
    private String servicesJson;

    @Column(name = "added_at", nullable = false)
    private LocalDateTime addedAt;
}
