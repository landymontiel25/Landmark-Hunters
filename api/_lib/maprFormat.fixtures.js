// The run proof's two replies (owner, 2026-12-29): the owner's ski sample
// and a comparison, as the model writes them (High Meadow Park has no card,
// so the model wraps it as {{placeq:...}}). Used by the server test
// (api/plan-ai.format.test.js) and the app test (src/screens/Mapr.replyText.test.jsx).
export const SKI_ASK = "I'm a beginner skier, which runs should I start on?";
export const SKI_REPLY = [
  "You're right by Canyons Village, so start there:",
  '1. \u{1F7E2} Mellow Moose, off High Meadow Express, easy green for beginners',
  '2. \u{1F7E2} {{placeq:High Meadow Park|Canyons Village, Park City}}, dedicated learning area',
  'Your location to Canyons Village at Park City Mountain: 1.1 mi, about 4 min driving with current traffic.',
].join('\n');
export const COMPARE_ASK = "What's the difference between Elbow Reef Lighthouse and Wyannie Malone Historical Museum?";
export const COMPARE_REPLY = [
  "Here's how they compare:",
  '## Elbow Reef Lighthouse',
  '- What it is: a lighthouse',
  '- Inside: stairs to the top',
  '## Wyannie Malone Historical Museum',
  '- What it is: a history museum',
  '- Inside: local history exhibits',
  '## Good to know',
  '- Both are in Hope Town.',
].join('\n');

// What the server sends the app for each (api/plan-ai.format.test.js proves
// it), and what the app renders from it (Mapr.replyText.test.jsx).
export const SKI_SERVER_REPLY = [
  "You're right by {{place:2}}, so start there:",
  '1. \u{1F7E2} {{place:1}}, off {{place:3}}, easy green for beginners',
  '2. \u{1F7E2} {{placeq:High Meadow Park|Canyons Village, Park City}}, dedicated learning area',
  'Your location to {{place:2}}: 1.1 mi, about 4 min driving with current traffic.',
].join('\n');
export const SKI_STOPS = [
  { region: 'park-city', id: 'mellow-moose-canyons', name: 'Mellow Moose', lat: 40.677952, lng: -111.578483 },
  { region: 'park-city', id: 'canyons-village-park-city', name: 'Canyons Village at Park City Mountain', lat: 40.685397, lng: -111.556316 },
  { region: 'park-city', id: 'high-meadow-express-canyons', name: 'High Meadow Express', lat: 40.677345, lng: -111.577988 },
];
export const COMPARE_SERVER_REPLY = COMPARE_REPLY.replace('## Elbow Reef Lighthouse', '## {{place:1}}').replace('## Wyannie Malone Historical Museum', '## {{place:2}}');
export const COMPARE_STOPS = [
  { region: 'abacos', id: 'elbow-reef-lighthouse', name: 'Elbow Reef Lighthouse', lat: 26.5397438, lng: -76.9621486 },
  { region: 'abacos', id: 'wyannie-malone-historical-museum', name: 'Wyannie Malone Historical Museum', lat: 26.5376054, lng: -76.9571668 },
];
