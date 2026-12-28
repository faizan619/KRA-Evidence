// Templates added on the first `npm run db:setup`: the presets from the KPI library.
import { PRESETS, expandPreset } from "./kpiLibrary.js";

export const SEED_TEMPLATES = PRESETS.map(expandPreset);
