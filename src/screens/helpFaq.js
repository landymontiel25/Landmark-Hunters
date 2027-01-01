import { VISITS_PROVEN, checkinProofLine } from '../lib/visitProof';
// The Help screen's common questions (src/screens/Help.jsx). Every answer
// has to be true of the app as it ships: each one is drawn from APP_HELP
// (api/_lib/appHelp.js) and the code named beside it. When a feature
// changes, change its answer here in the same PR, the same as APP_HELP.
// Plain words, contractions, no em dashes (helpFaq.test.js checks).
export const HELP_FAQ = [
  {
    // APP_HELP "Check-ins", "One check-in per place per day", "Photos".
    id: 'check-in',
    q: 'How do I check in?',
    a: [
      "Open a place from the Map or the Landmarks tab and tap Check In. Add a rating, a comment and up to 3 photos if you like, then tap Post. Cancel saves nothing.",
      "You can check in at the same place again another day. Checking in again on the same day updates that day's visit instead of adding a second one.",
    ],
  },
  {
    // APP_HELP "Offline check-ins", "Offline", "Offline maps";
    // presence.js OFFLINE_FREE_PER_DAY.
    id: 'offline',
    q: 'Can I check in without internet?',
    a: [
      "Yes. Your phone saves the check-in with your GPS position, the time, your rating and your photos, and sends it on its own when you're back online. There's no retry button to press. The server checks it once it syncs, and points are only paid after that.",
      'Free accounts get 5 offline check-ins a day. To keep a city\'s map working without signal, open its itinerary and tap Download for Offline on the Offline Map card.',
    ],
  },
  {
    // checkinPoints.js, api/_lib/checkinPayout.js, api/_lib/photoBonus.js,
    // level.js; APP_HELP "Check-ins", "Levels".
    id: 'points',
    q: 'How do I earn points?',
    a: [
      `Check-in points are paid by the server${VISITS_PROVEN ? ' after it verifies your visit' : ''}: 100 for your first visit to a place, 20 for the second, 10 for the third, and none after that. Only one visit per place per day pays, and check-ins within half a mile of your saved home don't earn points.${VISITS_PROVEN ? '' : ` ${checkinProofLine(false)}`}`,
      'Your first photo at a place you checked in to earns 10 more, for up to 5 places a day. Points raise your level: level 2 at 100 points, level 3 at 400.',
    ],
  },
  {
    // APP_HELP "Solo Streak"; soloStreaks.js SOLO_FREEZES_PER_MONTH;
    // api/_lib/closeSoloStreakDay.js SOLO_MILESTONE_POINTS.
    id: 'streaks',
    q: 'How do streaks work?',
    a: [
      `Your streak grows by one each day you check in somewhere${VISITS_PROVEN ? ' and the visit is verified' : ''}, or answer 3 different places. Today's 3 cards on the Streaks page, your answers on Mapr's picks, check-ins and ratings all count toward the 3.`,
      "Open the Streaks page from Profile or the flame in the header. You get 1 freeze a month to hold a day you'd miss. Each day you keep earns 20 points, with a bonus at day 3, day 7 and day 30.",
    ],
  },
  {
    // APP_HELP "Building a trip with +", "Mapr can act on your itineraries".
    id: 'trips',
    q: 'How do I plan a trip?',
    a: [
      "On the Itinerary tab, tap the + at the top right. Pick a city, the kinds of places you like and the landmarks you want, and you'll get a plan with the stops in order and how long each one takes. Tap Start Your Visit to save it to your Itinerary.",
      'You can also ask Mapr to plan a day for you or to add a place to one of your trips.',
    ],
  },
  {
    // APP_HELP "Navigation", "Mapr", "How Mapr learns from you", "AI features".
    id: 'mapr',
    q: 'What is Mapr?',
    a: [
      "Mapr is the app's guide, on the middle tab. Ask it for places that fit your mood, your time or your taste, how to get somewhere, or how anything in the app works.",
      "It learns from your ratings, your answers on its picks (I'd go, Not sure, Not for me) and the comments you write. You need to be signed in to use it.",
    ],
  },
  {
    // APP_HELP "The Profile tab" (Friends row, See all), "Notifications
    // screen", "Guest start"; components/FriendsPanel.jsx.
    id: 'friends',
    q: 'How do I add friends?',
    a: [
      "On Profile, tap See all on the Friends row, type your friend's @username and tap Add. You'll need a username of your own first, which you pick on Edit Profile.",
      "They'll see your request in their Notifications and can accept it there. Guests can't send friend requests until they create an account.",
    ],
  },
  {
    // APP_HELP "Solo or shared trips", "Group Trips", "Group trip invitations".
    id: 'group-trips',
    q: 'How do group trips work?',
    a: [
      "Open a trip on the Itinerary tab and tap Add a friend. It becomes a group trip, and your friend joins once they accept the invite. Nobody is put in a trip without accepting. You can invite friends only, up to 20 invites a day and one a day to the same person.",
      "Everyone on the trip can see and edit its stops. Only the trip's owner can change who's a member.",
    ],
  },
  {
    // APP_HELP "Photos", "Photo bonus", "Check-ins" (photo bonus rules).
    id: 'photos',
    q: 'How do photos work?',
    a: [
      "Add up to 3 photos when you check in or rate a place. Once you've checked in, the place's page also has its own Add photo gallery. Big photos are shrunk before they upload.",
      "Your first photo at a place you checked in to earns 10 points if it shows the place or your visit there. Screenshots, blank images and photos of somewhere else don't count.",
    ],
  },
  {
    // APP_HELP "Rating", "Photos" (Remove my rating).
    id: 'ratings',
    q: 'How do ratings work?',
    a: [
      "Every rating is one of three answers: I loved it, Ok or Not for me. A comment on what you liked, or didn't, teaches Mapr the most.",
      "You can rate a place without checking in. It still teaches Mapr, but it doesn't count as a visit for your check-ins, cities or the leaderboard. To take a rating back, tap Remove my rating on the place's page.",
    ],
  },
  {
    // APP_HELP "Settings" (Privacy, Home Address), "The Profile tab";
    // Settings.jsx Public profile switch.
    id: 'privacy',
    q: 'Who can see my reviews and photos?',
    a: [
      'Go to Settings, then Privacy, then Public profile. On, your reviews and photos are visible to everyone. Off, only your friends see them.',
      "Your home address stays private and is only used to learn your taste. Your profile never shows your email. You can block someone from under their comment or tip.",
    ],
  },
  {
    // APP_HELP "Settings" (Delete Account); Settings.jsx canDelete;
    // api/_lib/accountWipe.js.
    id: 'delete-account',
    q: 'How do I delete my account?',
    a: [
      'Go to Settings, then Account, then Delete Account. Type DELETE and enter your password to confirm. Accounts that sign in with Google confirm with Google instead, and a guest needs no password.',
      "It erases your profile, reviews, photos, friends, streaks, Mapr chats, the trips you own and your tips, then signs you out. Your check-ins stay for scoring, without your name or photos. It can't be undone.",
      "Deleting your account doesn't cancel a Mapr Pro subscription bought in the App Store: Apple keeps billing you until you cancel it in the App Store's subscriptions page. Your Mapr Pro and any Trip Pass end when your account is deleted.",
    ],
  },
  {
    // APP_HELP "Guest start".
    id: 'guest',
    q: 'What is a guest account?',
    a: [
      "On the iPhone app you start as a guest, with no account yet. Your check-ins still count, and their points wait until you create an account. They're paid then, on the day of each visit.",
      "Until then a guest isn't on the leaderboards and can't pick a username, send friend requests, invite or tag friends, or post tips. If you sign up with an email or Google account that's already here, you sign into that account and the guest progress doesn't carry over.",
    ],
  },
  {
    // APP_HELP "Push Notifications", "Notifications screen", "Settings"
    // and "Notification switches" (a switch for every type).
    id: 'notifications',
    q: 'What notifications will I get?',
    a: [
      "Push notifications stay off until you turn them on in Settings, under Notifications. Then you can get streak warnings, your streak partner's updates, alerts about your tips and a note when an offline check-in syncs. Under them there's a switch for every kind of notification, grouped as Friends, Streaks, Your tips, Places and cities and Check-ins. With Push Notifications off they show in the app only. Turn one off and you won't get it as a push or in Notifications.",
      'Friend requests, group trip invites and other updates are also listed on the Notifications screen.',
    ],
  },
];
