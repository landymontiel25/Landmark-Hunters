// The city picker's cards (onboarding and the trip planner). `regions` are
// the app cities a pick covers. Plain data, so lib code (tripNames.js) can
// read the labels without loading a screen; officialOnboardingSteps.js
// re-exports it.
export const CITIES = [
  { id: 'miami', label: 'Miami', regions: ['miami'] },
  { id: 'philly', label: 'Villanova / Philly', regions: ['villanova', 'philly'] },
  { id: 'milan', label: 'Milan / Monza', regions: ['milan'] },
  { id: 'lake-como', label: 'Lake Como', regions: ['lake-como'] },
  { id: 'abacos', label: 'Abacos', regions: ['abacos'] },
  { id: 'park-city', label: 'Park City', regions: ['park-city'] },
];
