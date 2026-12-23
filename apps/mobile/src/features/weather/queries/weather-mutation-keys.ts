export const WEATHER_MUTATION_KEYS = {
  all: ['weather', 'mutation'] as const,
  updateWeatherLocation: () => [...WEATHER_MUTATION_KEYS.all, 'update-weather-location'] as const,
  requestLocationPermission: () =>
    [...WEATHER_MUTATION_KEYS.all, 'request-location-permission'] as const,
  turnOnLocationServices: () =>
    [...WEATHER_MUTATION_KEYS.all, 'turn-on-location-services'] as const,
} as const;
