/**
 * ToneVault Inspection Rubric V1.0, as agreed by the team. Display copy only:
 * the server calculates and saves every score (see issue #50). Weights and
 * ratings must not change here without a team decision; if Member 4 publishes a
 * shared server rubric module, import these values from it instead.
 */
export const RUBRIC_VERSION = "1.0";

export const INSPECTION_RATINGS = [
  { value: 4, label: "Excellent" },
  { value: 3, label: "Good" },
  { value: 2, label: "Fair" },
  { value: 1, label: "Poor" },
  { value: 0, label: "Unsatisfactory" },
] as const;

export type InspectionRating = (typeof INSPECTION_RATINGS)[number]["value"];

export const CRITERION_FIELDS = [
  "originality",
  "structural_integrity",
  "neck_condition",
  "fret_condition",
  "playability",
  "electronics",
  "hardware",
  "finish_wear",
  "dents_and_chips",
  "cleanliness",
] as const;

export type CriterionField = (typeof CRITERION_FIELDS)[number];

export type InspectionGroup = { id: string; label: string; fields: readonly CriterionField[] };

/** Layout grouping only; it does not affect weights or the calculation. */
export const INSPECTION_GROUPS: readonly InspectionGroup[] = [
  { id: "originality-structure", label: "Originality and structure", fields: ["originality", "structural_integrity"] },
  { id: "neck-playability", label: "Neck and playability", fields: ["neck_condition", "fret_condition", "playability"] },
  { id: "electronics-hardware", label: "Electronics and hardware", fields: ["electronics", "hardware"] },
  { id: "cosmetic", label: "Cosmetic condition", fields: ["finish_wear", "dents_and_chips", "cleanliness"] },
];

export type InspectionCriterion = {
  field: CriterionField;
  label: string;
  weight: number;
  /** One line on what the inspector examines. */
  assesses: string;
  /** What each rating means for this criterion. Draft wording for team approval. */
  ratings: Record<InspectionRating, string>;
};

export const INSPECTION_CRITERIA: readonly InspectionCriterion[] = [
  {
    field: "originality", label: "Original components and finish", weight: 20,
    assesses: "Pickups, pots, hardware, plastics and finish compared with factory specification.",
    ratings: {
      4: "All components and the finish are original. No replaced parts or refinish.",
      3: "Original finish. One minor or reversible part replaced, such as tuner buttons or strap pins.",
      2: "Several non-original parts or a professional touch-up. Major components are original.",
      1: "Major parts replaced, such as pickups, bridge or tuners, or a partial refinish.",
      0: "Refinished or heavily modified. Originality cannot be supported.",
    },
  },
  {
    field: "structural_integrity", label: "Body and structural integrity", weight: 15,
    assesses: "Body, neck joint and headstock for cracks, separations and repairs.",
    ratings: {
      4: "No cracks, repairs or separations. Body and joints are solid.",
      3: "Stable finish checking or a cosmetic repair with no structural effect.",
      2: "A professionally repaired crack or minor joint separation that is now stable.",
      1: "An unrepaired crack, or a headstock or neck-joint repair that affects value.",
      0: "Active structural damage. Not safe to string at pitch.",
    },
  },
  {
    field: "neck_condition", label: "Neck alignment and truss rod", weight: 10,
    assesses: "Relief, twist and truss rod adjustment range.",
    ratings: {
      4: "Straight neck. Relief adjusts fully and the truss rod has room in both directions.",
      3: "Slight relief or twist within adjustment. The truss rod works.",
      2: "Noticeable bow or twist, or the truss rod is near the end of its travel.",
      1: "Bow or twist that adjustment cannot correct.",
      0: "The truss rod does not work or the neck is unusable.",
    },
  },
  {
    field: "fret_condition", label: "Frets and fingerboard", weight: 10,
    assesses: "Fret height and wear, seating and fingerboard condition.",
    ratings: {
      4: "Even frets at full height. Clean, sound fingerboard.",
      3: "Light wear in the first positions. No grooves that affect playing.",
      2: "Visible grooves or an earlier level and crown. Plays cleanly at normal action.",
      1: "Deep wear, lifting frets or fingerboard damage. Needs fret work.",
      0: "Frets unplayable, or the fingerboard is cracked or separating.",
    },
  },
  {
    field: "playability", label: "Action, intonation and fret buzz", weight: 10,
    assesses: "Action height, intonation at the 12th fret and buzz across the neck.",
    ratings: {
      4: "Low action, accurate intonation and no buzz anywhere on the neck.",
      3: "Comfortable action. Small intonation offset or buzz that a setup will correct.",
      2: "High action or buzz at several positions. Needs a full setup.",
      1: "Intonation cannot be set, or buzz remains after a setup.",
      0: "Cannot be played in tune.",
    },
  },
  {
    field: "electronics", label: "Electronics and functionality", weight: 15,
    assesses: "Pickups, switching, controls, jack and wiring under amplification.",
    ratings: {
      4: "All pickups, controls and the jack work quietly.",
      3: "Everything works. Minor pot noise or a loose jack.",
      2: "One control or switch position cuts out.",
      1: "A pickup or control does not work.",
      0: "No output, or the wiring is unsafe.",
    },
  },
  {
    field: "hardware", label: "Tuners, bridge and hardware", weight: 5,
    assesses: "Tuners, bridge, saddles, tremolo and strap hardware.",
    ratings: {
      4: "All hardware works smoothly with no corrosion.",
      3: "Light wear. Every part works.",
      2: "A stiff or slipping tuner, or bridge parts that need adjustment.",
      1: "Broken or missing hardware that affects tuning or playing.",
      0: "Hardware failure prevents stringing or tuning.",
    },
  },
  {
    field: "finish_wear", label: "Scratches and finish wear", weight: 5,
    assesses: "Scratches, checking and wear across the finish.",
    ratings: {
      4: "Near-mint finish. Faint marks visible only under direct light.",
      3: "Light scratches or playwear consistent with age.",
      2: "Moderate wear through to the undercoat in normal contact areas.",
      1: "Heavy wear, or bare wood over large areas.",
      0: "Finish largely worn away or flaking.",
    },
  },
  {
    field: "dents_and_chips", label: "Dents, chips and buckle rash", weight: 5,
    assesses: "Impact damage on the body, edges, back and headstock.",
    ratings: {
      4: "No dents or chips.",
      3: "A few small dents or chips, none through to bare wood.",
      2: "Several dents or chips, some through to bare wood.",
      1: "Large or numerous chips, or heavy buckle rash.",
      0: "Damage that breaks the finish and the wood edges.",
    },
  },
  {
    field: "cleanliness", label: "Cleanliness and surface corrosion", weight: 5,
    assesses: "Grime, residue and corrosion on wood and metal parts.",
    ratings: {
      4: "Clean throughout. No corrosion.",
      3: "Light grime or tarnish that cleans off.",
      2: "Noticeable grime or light pitting on metal parts.",
      1: "Heavy grime, or corrosion on hardware or frets.",
      0: "Corrosion or contamination that requires replacing parts.",
    },
  },
];

export const AUTHENTICITY_OPTIONS = [
  { value: "supported", label: "Supported", description: "Serial, construction and components are consistent with the stated make, model and year." },
  { value: "inconclusive", label: "Inconclusive", description: "Evidence is incomplete or mixed. Authenticity cannot be confirmed." },
  { value: "contradicted", label: "Contradicted", description: "Evidence conflicts with the stated make, model or year. ToneVault will not verify this instrument." },
] as const;

export type Authenticity = (typeof AUTHENTICITY_OPTIONS)[number]["value"];

export const PUBLIC_NOTES_MAX_LENGTH = 600;

const criterionByField = new Map(INSPECTION_CRITERIA.map((criterion) => [criterion.field, criterion]));

export function criterionFor(field: CriterionField): InspectionCriterion {
  const criterion = criterionByField.get(field);
  if (!criterion) throw new Error(`Unknown inspection criterion: ${field}`);
  return criterion;
}

export function ratingLabel(rating: InspectionRating): string {
  return INSPECTION_RATINGS.find((option) => option.value === rating)?.label ?? "Unrated";
}

export function authenticityLabel(value: Authenticity): string {
  return AUTHENTICITY_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

/** Formats server-provided criterion points, e.g. 7.5 or 15. */
export function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(2).replace(/0$/, "");
}
