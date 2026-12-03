// The onboarding pitch (problem + solution), three screens, three taps.
// Shared by the real onboarding and the Test tab's Official Onboarding Act 1
// (OnboardingPitch.jsx renders them). Edit the words here.
export const PITCH_SCREENS = [
  {
    // "A trip built around you", drawn in vector (TripBuiltAroundYou.jsx).
    // It replaced the owner's raster infographic, which read as childish
    // (owner, 2026-12-03). `alt` is the drawing's screen-reader label.
    vector: 'trip-built-around-you',
    alt: 'A trip built around you: your interests, your time and your adventure go into Mapr, which turns them into your personalized itinerary.',
    say: "Hi, I'm Mapr, your personal travel planner and guide. Together, we'll create a trip built around you, your interests, your time, and your sense of adventure. Let's do it!",
    button: 'Next',
  },
  {
    // The owner's photo of a young traveler lost in a city (owner, 2026-11-14).
    image: '/onboarding/onboarding-confused-traveler.jpg',
    alt: 'A young traveler in a city street, holding a paper map and a phone, unsure where to go.',
    photo: true,
    say: 'You land somewhere new and waste hours figuring out where to go, and still end up at the tourist traps.',
    button: 'Next',
  },
  {
    // The real Landmark Hunters map with a real route (owner, 2026-11-14).
    map: true,
    say: "I build your day from what you like. Tell me what you're into, I'll line up the places.",
    button: "Let's build my day",
  },
];
