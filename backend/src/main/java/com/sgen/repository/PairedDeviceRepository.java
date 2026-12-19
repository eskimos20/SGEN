package com.sgen.repository;

import com.sgen.entity.PairedDevice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface PairedDeviceRepository extends JpaRepository<PairedDevice, Long> {

    List<PairedDevice> findByUserIdOrderByAddedAtAsc(Long userId);

    Optional<PairedDevice> findByUserIdAndAddress(Long userId, String address);

    void deleteByUserIdAndAddress(Long userId, String address);
}
