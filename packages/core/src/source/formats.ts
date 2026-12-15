import {
  type Amenity,
  distinctFormats,
  type Format,
  type Presentation,
} from "../domain/catalogue.js";
import { isRecord } from "./json.js";

const labels = <Name extends string>(entries: readonly [string, Name][]) =>
  new Map(entries.map(([key, value]) => [key.toLowerCase(), value]));

const COMFORT = labels<Amenity>([
  ["Accessibility devices available", "Accessibility Devices"],
  ["Closed caption", "Closed Captioning"],
  ["Closed Captioning", "Closed Captioning"],
  ["Dine-In", "Dine-In"],
  ["Dine-In Delivery to Seat", "Dine-In"],
  ["Luxury Lounge Recliners", "Recliners"],
  ["Luxury Recliners", "Recliners"],
  ["Recliner Seats", "Recliners"],
]);

const ALIASES = labels<Format>([
  ["Cinemark XD", "XD"],
  ["D-Box", "D-BOX"],
  ["Digital 3D", "3D"],
  ["Dolby Cinema @ AMC", "Dolby Cinema"],
  ["HDR By Barco", "HDR by Barco"],
  ["Laser at AMC", "Laser"],
  ["Laser Projection", "Laser"],
  ["RealD 3D", "3D"],
  ["Sony Digital Cinema", "Sony Digital"],
  ["XL at AMC", "XL"],
]);

const OTHER_DETAILS = new Set(
  [
    "Ad Free Preshow",
    "Alternative Content",
    "Cinepolis Luxury Experience",
    "Fathom Features",
    "Digital",
    "No passes",
    "No wheelchair access",
    "Upstairs",
    "Sensory Friendly",
    "Standard",
  ].map((name) => name.toLowerCase()),
);

const isFeature = (name: string) =>
  !OTHER_DETAILS.has(name.toLowerCase()) &&
  !/\b(seating|caption(s|ing)?|language|dubbed|subtitle[ds]?|wheelchair)\b|\d+\+ only/i.test(
    name,
  );

const formatNames = (field: unknown): readonly string[] =>
  Array.isArray(field)
    ? field.flatMap((item: unknown) =>
        isRecord(item) && typeof item["filterName"] === "string"
          ? [item["filterName"].trim()]
          : [],
      )
    : [];

const formatOf = (name: string) => {
  const clean = name
    .replace(/[®™]/g, "")
    .replace(/(\d+)\s*mm(?: film)?$/i, "$1mm")
    .trim();
  return ALIASES.get(clean.toLowerCase()) ?? clean;
};

const formatsOf = (names: readonly string[]) =>
  distinctFormats(names.map(formatOf).filter(Boolean));

export const featuresOf = (
  labels: readonly { readonly name: string }[],
): Pick<Presentation, "formats" | "amenities"> => {
  const amenities = new Set<Amenity>();
  const formats: string[] = [];
  for (const label of labels) {
    const name = label.name.trim();
    const comfort = COMFORT.get(name.toLowerCase());
    if (comfort) amenities.add(comfort);
    else if (isFeature(name)) formats.push(name);
  }
  return {
    formats: formatsOf(formats),
    amenities: [...amenities].sort(),
  };
};

export const withFormats = (
  presentation: Presentation,
  field: unknown,
): Presentation => {
  const names = formatNames(field);
  return names.length === 0
    ? presentation
    : {
        ...presentation,
        formats: formatsOf([...presentation.formats, ...names]),
      };
};
