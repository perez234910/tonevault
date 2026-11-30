import {
  INSPECTION_CRITERIA_RULES,
  MAX_INSPECTION_RATING,
  type InspectionRatings,
} from "./rules";

export function calculateInspectionScore(ratings: InspectionRatings) {
  const criteria = INSPECTION_CRITERIA_RULES.map(({ field, weight }) => {
    const rating = ratings[field];

    if (!Number.isInteger(rating) || rating < 0 || rating > MAX_INSPECTION_RATING) {
      throw new RangeError(`${field} must be an integer from 0 to ${MAX_INSPECTION_RATING}.`);
    }

    const points = (rating * weight) / MAX_INSPECTION_RATING;
    return { field, rating, weight, points };
  });

  // Each contribution is exact to a quarter point. Round the sum only once.
  const totalPoints = criteria.reduce((total, criterion) => total + criterion.points, 0);
  const conditionScore = Math.round(totalPoints);

  return { conditionScore, scoreIfPublished: Math.max(1, conditionScore), criteria };
}
