export const CITY_CENTERS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: 'Indiranagar 100ft Rd, Bengaluru' },
  Mumbai: { lat: 19.0760, lng: 72.8777, defaultAddress: 'Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.2090, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.3850, lng: 78.4867, defaultAddress: 'Jubilee Hills, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: 'T. Nagar, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: 'Koregaon Park, Pune' },
};

export function getCityCenter(city: string): { lat: number; lng: number; defaultAddress: string } {
  const match = Object.keys(CITY_CENTERS).find(
    (k) => k.toLowerCase() === city.trim().toLowerCase()
  );
  return match ? CITY_CENTERS[match] : CITY_CENTERS.Bengaluru;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function computeDeliveryEta(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number
): { etaMinutes: number; distanceKm: number } {
  const distanceKm = Math.round(haversineKm(restLat, restLng, userLat, userLng) * 10) / 10;
  // ~2.5 min per km in city traffic, minimum 5 min travel time
  const travelMinutes = Math.max(5, Math.round(distanceKm * 2.5));
  return {
    etaMinutes: prepMinutes + travelMinutes,
    distanceKm,
  };
}
