import { describe, expect, it } from "vitest";
import {
  calculateDeliveryEtaMinutes,
  calculateHaversineDistanceKm,
  estimateTravelMinutes
} from "./eta.js";

describe("Haversine distance and delivery ETA", () => {
  it("computes 0 km and minimum 5-minute travel time for identical coordinates", () => {
    const distance = calculateHaversineDistanceKm(18.5204, 73.8567, 18.5204, 73.8567);
    expect(distance).toBe(0);
    expect(estimateTravelMinutes(distance)).toBe(5);

    const eta = calculateDeliveryEtaMinutes(15, 18.5204, 73.8567, 18.5204, 73.8567);
    expect(eta.etaMinutes).toBe(20);
  });

  it("increases travel time and total ETA deterministically with distance", () => {
    // ~3.5 km in Pune
    const shortEta = calculateDeliveryEtaMinutes(12, 18.5204, 73.8567, 18.55, 73.86);
    // ~14 km across Pune
    const longEta = calculateDeliveryEtaMinutes(12, 18.5204, 73.8567, 18.64, 73.89);

    expect(shortEta.distanceKm).toBeGreaterThan(2);
    expect(longEta.distanceKm).toBeGreaterThan(shortEta.distanceKm);
    expect(longEta.travelMinutes).toBeGreaterThan(shortEta.travelMinutes);
    expect(longEta.etaMinutes).toBe(12 + longEta.travelMinutes);
    expect(longEta.etaMinutes).toBeGreaterThan(shortEta.etaMinutes);
  });
});
