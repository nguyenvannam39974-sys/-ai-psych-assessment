import { getScaleMetadata } from "@/engine/scale-registry-metadata";

export const UNVERIFIED_VERSION="未核实版本";
export const UNVERIFIED_UNIT="未核实单位";

export type StoredScoreProvenance={scaleVersion?:string|null;scoreUnit?:string|null};

export function storedScoreProvenance(a:StoredScoreProvenance) {
  const version=a.scaleVersion?.trim();
  return {version:version && version!=="1.0"?version:UNVERIFIED_VERSION,
    unit:a.scoreUnit?.trim()||UNVERIFIED_UNIT};
}

/** Current interpretation is only applicable when the stored record names both current conventions. */
export function usesCurrentScoreProvenance(scaleCode:string,a:StoredScoreProvenance) {
  const reference=getScaleMetadata(scaleCode), given=storedScoreProvenance(a);
  return !!reference && reference.versionCode===given.version && reference.scoreUnit===given.unit;
}
