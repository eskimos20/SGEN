package com.sgen.util;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SportSettingsLookupTest {

    private static final ObjectMapper M = new ObjectMapper();

    private com.fasterxml.jackson.databind.JsonNode settings(String json) throws Exception {
        return M.readTree(json);
    }

    @Test
    void ftpLookupMatchesSportTypeCaseInsensitively() throws Exception {
        var s = settings("[{\"types\":[\"Ride\"],\"ftp\":300}]");
        assertEquals(300, SportSettingsLookup.getFtpForSport(s, "ride"));
        assertEquals(300, SportSettingsLookup.getFtpForSport(s, "RIDE"));
    }

    @Test
    void ftpLookupReturnsNullForUnknownSport() throws Exception {
        var s = settings("[{\"types\":[\"Ride\"],\"ftp\":300}]");
        assertNull(SportSettingsLookup.getFtpForSport(s, "Run"));
    }

    @Test
    void indoorFtpFallsBackToRegularFtp() throws Exception {
        var withIndoor = settings("[{\"types\":[\"Ride\"],\"ftp\":300,\"indoor_ftp\":280}]");
        assertEquals(280, SportSettingsLookup.getIndoorFtpForSport(withIndoor, "Ride"));

        var withoutIndoor = settings("[{\"types\":[\"Ride\"],\"ftp\":300}]");
        assertEquals(300, SportSettingsLookup.getIndoorFtpForSport(withoutIndoor, "Ride"));

        var zeroIndoor = settings("[{\"types\":[\"Ride\"],\"ftp\":300,\"indoor_ftp\":0}]");
        assertEquals(300, SportSettingsLookup.getIndoorFtpForSport(zeroIndoor, "Ride"));
    }

    @Test
    void maxHrFallsBackToFirstConfiguredAcrossSports() throws Exception {
        var s = settings("[{\"types\":[\"Ride\"]},{\"types\":[\"Run\"],\"max_hr\":185}]");
        assertEquals(185, SportSettingsLookup.getMaxHrForSport(s, "Ride"));
    }

    @Test
    void maxHrPrefersOwnSportWhenDefined() throws Exception {
        var s = settings("[{\"types\":[\"Ride\"],\"max_hr\":190},{\"types\":[\"Run\"],\"max_hr\":185}]");
        assertEquals(190, SportSettingsLookup.getMaxHrForSport(s, "Ride"));
    }

    @Test
    void zoneBoundsReturnNullWhenFieldMissing() throws Exception {
        var s = settings("[{\"types\":[\"Ride\"],\"power_zones\":[100,150,200]}]");
        assertNull(SportSettingsLookup.getZoneBoundsForSport(s, "Ride", "hr_zones"));
        assertNotNull(SportSettingsLookup.getZoneBoundsForSport(s, "Ride", "power_zones"));
    }

    @Test
    void zoneBoundsCopyValuesInOrder() throws Exception {
        var s = settings("[{\"types\":[\"Ride\"],\"power_zones\":[138,184,230,276,322,999]}]");
        double[] bounds = SportSettingsLookup.getZoneBoundsForSport(s, "Ride", "power_zones");
        assertArrayEquals(new double[]{138, 184, 230, 276, 322, 999}, bounds);
    }

    @Test
    void nullAndNonArrayInputYieldNull() {
        assertNull(SportSettingsLookup.getFtpForSport(null, "Ride"));
        assertNull(SportSettingsLookup.getLthrForSport(null, "Ride"));
        assertNull(SportSettingsLookup.getMaxHrForSport(null, "Ride"));
        assertNull(SportSettingsLookup.getZoneBoundsForSport(null, "Ride", "power_zones"));
    }

    @Test
    void multiTypeSettingsMatchAnyType() throws Exception {
        var s = settings("[{\"types\":[\"Ride\",\"VirtualRide\"],\"ftp\":310}]");
        assertEquals(310, SportSettingsLookup.getFtpForSport(s, "VirtualRide"));
    }
}
