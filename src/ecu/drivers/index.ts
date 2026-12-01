export * from "./demo.ts";
export * from "./bosch-m27.ts";

import type { Driver } from "../driver.ts";
import { boschM27PuntoGtDriver } from "./bosch-m27.ts";
import { demoDrivers } from "./demo.ts";

/**
 * Drivers tried in order by `matchDriver`. The real M2.7 driver comes first
 * because its identification marker is more specific than the demo magic.
 */
export const registeredDrivers: readonly Driver[] = [
  boschM27PuntoGtDriver,
  ...demoDrivers,
];
