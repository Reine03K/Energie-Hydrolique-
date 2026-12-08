// Basic physical properties of water and the atmosphere.
// Every function is pure (no side effects) so it can be tested and explained.

export const G = 9.81; // gravitational acceleration, m/s²

/** Water density (kg/m³) as a function of temperature (°C). Kell-type fit, accurate to 0.1 % between 0 and 40 °C. */
export function waterDensity(tempC = 15) {
  const t = tempC;
  return 1000 * (1 - ((t + 288.9414) / (508929.2 * (t + 68.12963))) * (t - 3.9863) ** 2);
}

/** Kinematic viscosity of water (m²/s), Vogel-type fit. */
export function waterViscosity(tempC = 15) {
  const mu = 2.414e-5 * 10 ** (247.8 / (tempC + 273.15 - 140)); // dynamic viscosity, Pa·s
  return mu / waterDensity(tempC);
}

/** Vapour pressure of water expressed as metres of water column (Antoine equation). */
export function vapourHead(tempC = 15) {
  const pmmHg = 10 ** (8.07131 - 1730.63 / (233.426 + tempC));
  const pPa = pmmHg * 133.322;
  return pPa / (waterDensity(tempC) * G);
}

/** Atmospheric pressure expressed as metres of water column at a given altitude (barometric formula). */
export function atmosphericHead(altitude = 0, tempC = 15) {
  const pPa = 101325 * (1 - 2.25577e-5 * altitude) ** 5.25588;
  return pPa / (waterDensity(tempC) * G);
}
