package com.sgen.service;

import com.sgen.dto.WeatherForecastResponse;
import com.sgen.dto.WeatherLocationRequest;
import com.sgen.dto.WeatherStationInfo;
import com.sgen.entity.User;
import com.sgen.entity.WeatherForecast;
import com.sgen.entity.WeatherLocation;
import com.sgen.repository.UserRepository;
import com.sgen.repository.WeatherForecastRepository;
import com.sgen.repository.WeatherLocationRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class WeatherService {

    // Cache weather data for 1 hour (SMHI updates approximately hourly)
    private static final long WEATHER_CACHE_HOURS = 1;

    // Fallback location for users who never picked one — Luleå, Sweden.
    private static final double FALLBACK_LATITUDE = 65.58415;
    private static final double FALLBACK_LONGITUDE = 22.15465;
    private static final String FALLBACK_CITY = "Luleå";
    private static final String FALLBACK_COUNTRY = "Sweden";
    private static final String FALLBACK_TIMEZONE = "Europe/Stockholm";

    private final WeatherLocationRepository weatherLocationRepository;
    private final WeatherForecastRepository weatherForecastRepository;
    private final UserRepository userRepository;
    private final com.sgen.service.UserLookupService userLookupService;
    private final SmhiForecastService smhiForecastService;
    private final OpenMeteoForecastService openMeteoForecastService;
    private final SmhiStationService smhiStationService;
    private final OpenMeteoStationService openMeteoStationService;

    @Transactional
    public WeatherLocation saveUserWeatherLocation(Long userId, WeatherLocationRequest request) {
        // If this is set as default, remove default flag from other locations
        if (Boolean.TRUE.equals(request.getIsDefault())) {
            weatherLocationRepository.findByUserIdAndIsDefaultTrue(userId)
                .ifPresent(existing -> {
                    existing.setIsDefault(false);
                    weatherLocationRepository.save(existing);
                });
        }

        WeatherLocation location = WeatherLocation.builder()
            .user(User.builder().id(userId).build())
            .latitude(request.getLatitude())
            .longitude(request.getLongitude())
            .cityName(request.getCityName())
            .countryName(request.getCountryName())
            .timezone(request.getTimezone())
            .isDefault(Optional.ofNullable(request.getIsDefault()).orElse(true))
            .build();

        return weatherLocationRepository.save(location);
    }

    @Transactional
    public List<WeatherForecastResponse> getWeatherForecastForUser(Long userId, String username) {
        WeatherLocation location = resolveDefaultLocation(userId);
        boolean openMeteo = isOpenMeteoEnabled(userId);
        log.debug("Fetching weather forecast for user {} using {}", userLookupService.usernameOf(userId), openMeteo ? "OpenMeteo" : "SMHI");

        LocalDateTime futureCutoff = LocalDateTime.now().minusDays(1); // include today's forecasts
        List<WeatherForecast> cachedForecasts = weatherForecastRepository
                .findByUserIdAndForecastDateAfterOrderByForecastDateAsc(userId, futureCutoff);

        List<WeatherForecastResponse> fresh = freshCacheOrNull(userId, cachedForecasts, openMeteo);
        if (fresh != null) return fresh;

        return fetchAndCache(userId, location, openMeteo, cachedForecasts);
    }

    /** The user's default location — created from the fallback when none
     *  exists, duplicates cleaned up as a side effect. */
    private WeatherLocation resolveDefaultLocation(Long userId) {
        List<WeatherLocation> locations = weatherLocationRepository.findAllByUserIdAndIsDefaultTrue(userId);
        if (locations.isEmpty()) {
            log.info("No default weather location found for user {}, using Luleå, Sweden as default", userId);
            return weatherLocationRepository.save(fallbackLocation(userId));
        }
        if (locations.size() > 1) {
            log.warn("Cleaning up {} duplicate default locations for user {}", locations.size() - 1, userId);
            for (int i = 1; i < locations.size(); i++) {
                WeatherLocation duplicate = locations.get(i);
                duplicate.setIsDefault(false);
                weatherLocationRepository.save(duplicate);
                log.info("Marked duplicate location ID {} as non-default", duplicate.getId());
            }
        }
        return locations.get(0);
    }

    private WeatherLocation fallbackLocation(Long userId) {
        return WeatherLocation.builder()
            .user(User.builder().id(userId).build())
            .latitude(FALLBACK_LATITUDE)
            .longitude(FALLBACK_LONGITUDE)
            .cityName(FALLBACK_CITY)
            .countryName(FALLBACK_COUNTRY)
            .timezone(FALLBACK_TIMEZONE)
            .isDefault(true)
            .build();
    }

    /** Cached forecasts when they are fresh enough (< 1h since the API
     *  fetch), carry current wind, and match the active provider. Null
     *  means the cache must be refreshed. */
    private List<WeatherForecastResponse> freshCacheOrNull(Long userId, List<WeatherForecast> cachedForecasts,
                                                           boolean openMeteo) {
        if (cachedForecasts.isEmpty()) return null;
        LocalDateTime oldestCreatedAt = cachedForecasts.stream()
                .map(WeatherForecast::getCreatedAt)
                .filter(t -> t != null)
                .min(LocalDateTime::compareTo)
                .orElse(null);
        if (oldestCreatedAt == null) return null;

        long hoursSinceFetch = ChronoUnit.HOURS.between(oldestCreatedAt, LocalDateTime.now());
        boolean hasCurrentWind = cachedForecasts.stream()
                .anyMatch(forecast -> forecast.getCurrentWindSpeed() != null);
        boolean hasSunriseAndSunset = cachedForecasts.stream()
                .anyMatch(forecast -> forecast.getSunrise() != null && forecast.getSunset() != null);
        boolean cacheMatchesProvider = !openMeteo || hasSunriseAndSunset;
        if (hoursSinceFetch < WEATHER_CACHE_HOURS && hasCurrentWind && cacheMatchesProvider) {
            log.debug("Returning cached weather data for user {} (fetched {} hours ago, {} days)",
                    userId, hoursSinceFetch, cachedForecasts.size());
            return cachedForecasts.stream()
                    .map(this::convertToResponse)
                    .collect(Collectors.toList());
        }
        if (openMeteo && !hasSunriseAndSunset) {
            log.debug("Refreshing Open-Meteo cache for user {} because sunrise/sunset data is missing", userId);
        }
        return null;
    }

    /** Provider fetch + cache rewrite. Stale cache is the fallback when
     *  the provider fails. */
    private List<WeatherForecastResponse> fetchAndCache(Long userId, WeatherLocation location,
                                                        boolean openMeteo, List<WeatherForecast> cachedForecasts) {
        try {
            List<WeatherForecastResponse> newForecasts = openMeteo
                ? openMeteoForecastService.getWeatherForecast(
                    location.getLatitude(), location.getLongitude(),
                    location.getCityName(), location.getCountryName())
                : smhiForecastService.getWeatherForecast(
                    location.getLatitude(), location.getLongitude(),
                    location.getCityName(), location.getCountryName());

            if (!newForecasts.isEmpty()) {
                replaceCache(userId, newForecasts, openMeteo, location);
            }
            return newForecasts;

        } catch (Exception e) {
            log.error("Failed to fetch weather data for user {}: {}", userId, e.getMessage(), e);
            if (!cachedForecasts.isEmpty()) {
                log.warn("Returning stale cached weather data for user {} due to API failure", userId);
                return cachedForecasts.stream()
                        .map(this::convertToResponse)
                        .collect(Collectors.toList());
            }
            return List.of();
        }
    }

    private void replaceCache(Long userId, List<WeatherForecastResponse> newForecasts,
                              boolean openMeteo, WeatherLocation location) {
        try {
            weatherForecastRepository.deleteByUserId(userId);
            weatherForecastRepository.flush();

            List<WeatherForecast> forecastEntities = newForecasts.stream()
                .map(response -> convertToEntity(response, userId))
                .collect(Collectors.toList());
            weatherForecastRepository.saveAll(forecastEntities);

            log.info("{} successfully fetched weather data for '{}'",
                    openMeteo ? "OpenMeteo" : "SMHI", location.getCityName());
        } catch (org.springframework.orm.ObjectOptimisticLockingFailureException e) {
            // Race condition - another request already updated the data.
            // The fresh API data is still returned to the caller.
            log.warn("Concurrent weather update detected for user {}, returning fresh API data", userId);
        }
    }


    @Transactional
    public Optional<WeatherLocation> getUserDefaultLocation(Long userId) {
        List<WeatherLocation> locations = weatherLocationRepository.findAllByUserIdAndIsDefaultTrue(userId);

        if (locations.isEmpty()) {
            return Optional.of(weatherLocationRepository.save(fallbackLocation(userId)));
        }
        return Optional.of(locations.get(0));
    }

    @Transactional
    public List<WeatherStationInfo> searchStations(Long userId, String query) {
        boolean openMeteo = isOpenMeteoEnabled(userId);
        log.info("Searching weather stations for user {} using {}", userId, openMeteo ? "OpenMeteo" : "SMHI");
        return openMeteo
            ? openMeteoStationService.searchStations(query)
            : smhiStationService.searchStations(query);
    }

    @Transactional
    public void deleteUserWeatherData(Long userId) {
        weatherForecastRepository.deleteByUserId(userId);
        weatherLocationRepository.deleteByUserId(userId);
    }

    @Transactional
    public void setOpenMeteoEnabled(Long userId, Boolean enabled) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new RuntimeException("User not found"));
        user.setOpenMeteoEnabled(Boolean.TRUE.equals(enabled));
        userRepository.save(user);
    }

    public boolean getOpenMeteoEnabled(Long userId) {
        return isOpenMeteoEnabled(userId);
    }

    private boolean isOpenMeteoEnabled(Long userId) {
        return userRepository.findById(userId)
                .map(User::getOpenMeteoEnabled)
                .orElse(false);
    }

    private WeatherForecast convertToEntity(WeatherForecastResponse response, Long userId) {
        return WeatherForecast.builder()
            .user(User.builder().id(userId).build())
            .forecastDate(response.getForecastDate())
            .temperatureMax(response.getTemperatureMax())
            .temperatureMin(response.getTemperatureMin())
            .sunrise(response.getSunrise())
            .sunset(response.getSunset())
            .weatherCode(response.getWeatherCode())
            .weatherDescription(response.getWeatherDescription())
            .windSpeed(response.getWindSpeed())
            .windDirection(response.getWindDirection())
            .windGust(response.getWindGust())
            .currentWindSpeed(response.getCurrentWindSpeed())
            .currentWindDirection(response.getCurrentWindDirection())
            .currentWindGust(response.getCurrentWindGust())
            .precipitationSum(response.getPrecipitationSum())
            .precipitationMin(response.getPrecipitationMin())
            .precipitationMax(response.getPrecipitationMax())
            .precipitationProbability(response.getPrecipitationProbability())
            .cloudCover(response.getCloudCover())
            .thunderstormProbability(response.getThunderstormProbability())
            .symbolCode(response.getSymbolCode())
            .build();
    }

    private WeatherForecastResponse convertToResponse(WeatherForecast forecast) {
        return WeatherForecastResponse.builder()
            .forecastDate(forecast.getForecastDate())
            .temperatureMax(forecast.getTemperatureMax())
            .temperatureMin(forecast.getTemperatureMin())
            .sunrise(forecast.getSunrise())
            .sunset(forecast.getSunset())
            .weatherDescription(forecast.getWeatherDescription())
            .windSpeed(forecast.getWindSpeed())
            .windDirection(forecast.getWindDirection())
            .windGust(forecast.getWindGust())
            .currentWindSpeed(forecast.getCurrentWindSpeed())
            .currentWindDirection(forecast.getCurrentWindDirection())
            .currentWindGust(forecast.getCurrentWindGust())
            .precipitationSum(forecast.getPrecipitationSum())
            .precipitationMin(forecast.getPrecipitationMin())
            .precipitationMax(forecast.getPrecipitationMax())
            .precipitationProbability(forecast.getPrecipitationProbability())
            .cloudCover(forecast.getCloudCover())
            .thunderstormProbability(forecast.getThunderstormProbability())
            .symbolCode(forecast.getSymbolCode())
            .build();
    }

}
