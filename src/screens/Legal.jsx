import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { goBack } from '../lib/goBack';
import { CONTACT_EMAIL } from '../lib/support';
import { CRASH_REPORTING_ON } from '../lib/featureFlags';
import { afterVisit, legalCheckinLine } from '../lib/visitProof';

const EFFECTIVE_DATE = 'December 31, 2026';

// The Privacy Policy and Terms of Service (owner, 2026-11-29, for the App
// Store launch). Keep them in step with the App Privacy answers in App Store
// Connect and ios/App/App/PrivacyInfo.xcprivacy: Apple compares all three.
//
// Each section is a heading plus blocks: a string is a paragraph, { label,
// text } is a paragraph with a bold lead-in, and an array is a bullet list.
// Any mention of CONTACT_EMAIL becomes a mailto link.
// Crash reports (D7, 2026-12-31): listed only while CRASH_REPORTING_ON is on
// (src/lib/featureFlags.js, docs/crash-reporting.md). Keep it in step with
// the CrashData entry in PrivacyInfo.xcprivacy.
const CRASH_REPORTS_BLOCK = {
  label: 'Crash reports.',
  text: "If the iPhone app crashes or a screen fails to load, Firebase Crashlytics (Google) receives a report with the type of error, where in the app's code it happened, the app version, your device model and iOS version, and a random ID for this install of the app that isn't tied to your account. It never includes your name, email, account ID or anything you typed.",
};

const PRIVACY = [
  {
    blocks: [
      `Orlando Montiel ("we," "us") runs Landmark Hunters, a location game and trip planner. This policy covers the iPhone app and landmarkhunters.com. If you have questions, email ${CONTACT_EMAIL}.`,
    ],
  },
  {
    h: 'What we collect',
    blocks: [
      {
        label: 'Account info.',
        text: "Your email address, display name and username. If you sign in with Google on our website, we get the name and email Google shares with us. Firebase Authentication (Google) handles your password, and we never see it.",
      },
      {
        label: 'Phone number.',
        text: 'A new account confirms a phone number with a texted code. Firebase Authentication (Google) sends the text and keeps the number with your account. We use it only to confirm the account is real, and we never show it to anyone.',
      },
      { label: 'Profile picture.', text: 'If you add one, we store it with your account.' },
      {
        label: 'Location.',
        text: "With your permission, the app reads your device's precise location only while you're using it. We use it to show landmarks and picks near you, plan routes and trips, give directions, and confirm you're close to a landmark when you check in. A check-in stores the landmark, the time, how far you were from it and how accurate your GPS was. The app never reads your location in the background. You can turn location off anytime in iOS Settings, and you can still browse and plan trips without it.",
      },
      {
        label: 'Home address.',
        text: 'If you add a home address for trip planning, we keep it in a private part of your account that only you can read.',
      },
      {
        label: 'Photos.',
        text: "The camera and your photo library open only when you tap to add a photo. We store the photos you attach to check-ins, reviews or landmarks you submit. A photo you take with the camera in the app also saves to your iPhone's photo library. We don't read the rest of your library.",
      },
      {
        label: 'Content you create.',
        text: "Ratings, reviews, tips, comments, landmark submissions, trips and itineraries, group trips, friends and follows, your answers to Mapr's taste questions, and your Mapr chats and projects.",
      },
      {
        label: 'Activity in the app.',
        text: 'Check-ins, points, streaks, badges, and the picks you open, save, skip or rate. Mapr uses this to learn what you like. We also look at activity in aggregate to understand how the app is used. If you tell us how you heard about the app, we keep that answer.',
      },
      {
        label: 'Device info.',
        text: "If you turn on notifications, we store your device's push token so we can send them. Apple's App Attest and Firebase App Check confirm that requests come from the real app. That check doesn't identify you. Like any web service, our servers and providers receive your IP address when the app connects to them.",
      },
      // Only while crash reporting is on (CRASH_REPORTING_ON, D7).
      ...(CRASH_REPORTING_ON ? [CRASH_REPORTS_BLOCK] : []),
    ],
  },
  {
    h: "What we don't do",
    blocks: [
      "We don't sell your data. We don't show ads. We don't track you across other companies' apps or websites, and we don't share your data with data brokers or ad networks.",
    ],
  },
  {
    h: 'How Mapr, our AI assistant, uses your data',
    blocks: [
      "Mapr recommends places on the Map tab, in chat, in the trip planner and in the landmark list. It learns from your ratings, taste answers, check-ins and the picks you act on. Mapr also compares your ratings with other people's to find places that people with similar taste liked (\"Found by people like you\"). Nobody sees who those people are, and they don't see you. That ranking runs on our own servers.",
      {
        label: 'Mapr AI asks first.',
        text: 'The first time you open Mapr, the app asks before anything goes to an AI provider. If you choose Not now, or turn Mapr AI off later in Settings, Privacy, nothing of yours is sent to them: Mapr chat, AI pick reasons, smart search, photo bonuses and photo checks stay off (an offline check-in still saves, just not verified by its photo), and the map, check-ins, guides and your itinerary work the same.',
      },
      'With Mapr AI on, these features send what they need to an AI provider:',
      [
        'Mapr chat and the trip planner: your message and any picture you add, your precise location while you use them, your taste (ratings, saved interests, taste answers), your trips and itinerary stops, and the places near you or in the city you ask about.',
        'Place suggestions near a spot you visit often (Habit Tracking): that place, its location and your saved interests.',
        'Reasons on picks, "why go" lines on itinerary stops, smart search and interest matching: the places involved and your search or interest text.',
        "Adding a place and the photo checks for photo bonuses, photo missions and offline check-ins: the place name, its location, your notes and your photo, so the AI can confirm it's a real place or that the photo shows it.",
      ],
      {
        label: 'Third-party AI providers.',
        text: "Mapr's chat and trip plans run on Meta Platforms' Muse Spark model or Anthropic's Claude models, whichever we're running at the time. Everything else above runs on Anthropic's Claude. Both providers may run a web search with your question to find current information. They process the data to answer you under their own API terms and privacy policies.",
      },
      "Mapr's replies are labeled AI in the app. Mapr can be wrong, so check hours, access and safety yourself.",
    ],
  },
  {
    h: 'Who sees your content',
    blocks: [
      [
        `Tips you share ${afterVisit()} are public to signed-in users. They show your username and the month of your visit, never the day, time or your location.`,
        'Your friends and followers can see your profile and activity, unless you make your profile private (Settings, Privacy).',
        "If you add them in Edit Profile, your bio, link, home city (the city only, never an address) and travel preferences show on your profile while it's public.",
        'Check-ins count toward the leaderboard.',
        'Your email, home address and push tokens stay private to you.',
      ],
    ],
  },
  {
    h: 'Service providers',
    blocks: [
      'We use a few providers to run the app, and each one gets only the data its job needs:',
      [
        { label: 'Google Firebase:', text: 'sign-in, database, photo storage, push notifications and App Check.' },
        ...(CRASH_REPORTING_ON ? [{ label: 'Firebase Crashlytics (Google):', text: 'crash reports from the iPhone app.' }] : []),
        {
          label: 'Google Maps Platform:',
          text: 'address search, place details and photos, directions and map tiles. It receives your search text and the map area or route you ask for.',
        },
        { label: 'Meta Platforms:', text: "Mapr's AI chat replies and trip plans (Muse Spark), with Mapr AI on. See How Mapr uses your data." },
        { label: 'Anthropic:', text: "Mapr's AI chat replies and trip plans (Claude), pick reasons, smart search, place checks and photo checks (photo bonuses, photo missions, offline check-ins), with Mapr AI on. See How Mapr uses your data." },
        { label: 'Vercel:', text: 'hosts the website and our server functions.' },
        {
          label: 'OpenStreetMap Nominatim, Esri and CARTO:',
          text: 'address lookups and map tiles. They receive the address text or map area and your IP address.',
        },
        { label: 'Apple:', text: 'App Attest, push delivery and App Store purchases.' },
      ],
      'Place facts come from OpenStreetMap contributors (Open Database License, ODbL), from Wikidata (CC0) and from web pages we link next to individual facts. Photos credited to an author come from Wikimedia Commons, under the license shown with each photo. Photos marked "via Google Maps" load from Google each time, and we don\'t store them.',
      "We may disclose data when the law requires it, or to protect people's safety.",
    ],
  },
  {
    h: 'Cookies and storage on your device',
    blocks: [
      "We don't use advertising or analytics cookies, and we don't set cookies of our own. The app and website keep some data on your device so they work quickly and offline:",
      [
        { label: 'Local storage:', text: 'your settings (theme, units, haptics, Mapr AI on or off), drafts, recent searches, your current trip, cached place data and Mapr text, and what the app has already shown you.' },
        { label: 'Session storage:', text: 'where you were in a list, so Back returns you to the same spot. It clears when you close the tab or app.' },
        { label: 'IndexedDB:', text: 'your sign-in session (Firebase Authentication) and check-ins and photos waiting to upload while you are offline.' },
        { label: 'Offline maps:', text: 'map tiles you save for offline use, on the website and in the app.' },
      ],
      'On the website, Google reCAPTCHA (used by Firebase App Check and phone sign-in to stop abuse) may set its own security cookie. Clearing your browser data or deleting the app removes everything above from your device.',
    ],
  },
  {
    h: 'Reporting and blocking',
    blocks: [
      "Under any tip, tap Report and pick a reason. Once two different people report a tip, it's hidden until we review it, and we never tell anyone who reported. Tap Block to hide that person's tips and reviews from you, and yours from them.",
    ],
  },
  {
    h: 'Deleting your account',
    blocks: [
      'You can delete your account in the app at Settings, Delete Account. That deletes:',
      [
        'your profile, profile picture, ratings, reviews, tips and photos',
        'your friends and follows, streaks, trips, Mapr chats and projects',
        'your home address, push tokens and the landmarks you submitted',
      ],
      "To keep scores fair, your check-ins stay on the leaderboard, but we strip your name, photos and location details from them. A tip that was reported or removed stays hidden until we review it, and then we delete it. A nightly job removes anything the deletion couldn't reach right away. You can also email us to ask for deletion.",
    ],
  },
  {
    h: 'Keeping data',
    blocks: [
      'We keep your data while your account is open and delete it as described above when you close it. Our providers keep server logs for their own limited periods.',
    ],
  },
  {
    h: 'Security',
    blocks: [
      'All traffic between the app and our servers uses HTTPS. Database rules let only you read your private data. No system is perfectly secure, so use a strong password and tell us right away if you think someone got into your account.',
    ],
  },
  {
    h: 'Your choices and rights',
    blocks: [
      [
        'You can turn off location, camera, photos or notifications anytime in iOS Settings.',
        'You can turn Mapr AI off or on anytime in Settings, Privacy. Off means nothing of yours goes to an AI provider.',
        "You can make your profile private and edit or delete what you've posted.",
        "Email us to ask for a copy of your data or to fix it. Depending on where you live, you may have more rights under local law, and we'll honor them.",
      ],
    ],
  },
  {
    h: 'Children',
    blocks: [
      "Landmark Hunters isn't for children under 13, and we don't knowingly collect their data. If you think a child under 13 has an account, email us and we'll delete it.",
    ],
  },
  {
    h: 'Changes',
    blocks: ["If we make a meaningful change to this policy, we'll update the effective date and tell you in the app."],
  },
  {
    h: 'Accessibility',
    blocks: [
      `We want everyone to be able to use Landmark Hunters. We build for VoiceOver, larger text sizes, dark mode and Reduce Motion, and we keep improving. If anything in the app or on the website gets in your way, email ${CONTACT_EMAIL} and tell us what happened, and we'll work to fix it.`,
    ],
  },
  { h: 'Contact', blocks: [`Landmark Hunters is run by Orlando Montiel. For support, privacy requests or anything else, email ${CONTACT_EMAIL}.`] },
];

const TERMS = [
  {
    blocks: [
      'These terms are an agreement between you and Orlando Montiel ("we," "us"), who runs Landmark Hunters. By creating an account or using the app, you agree to them and to our Privacy Policy.',
    ],
  },
  {
    h: 'Who can use it',
    blocks: [
      "You must be at least 13. If you're under the age of majority where you live, a parent or guardian must agree to these terms for you.",
    ],
  },
  {
    h: 'Your account',
    blocks: [
      "Give accurate info and keep your login secure. You're responsible for activity on your account. One person per account.",
    ],
  },
  {
    h: 'Your content',
    blocks: [
      "You own the photos, reviews, tips, ratings and submissions you post. You give us a worldwide, non-exclusive, royalty-free license to host, show, adapt for display and share that content inside Landmark Hunters for as long as it's on the service. Only post content you have the right to share.",
    ],
  },
  {
    h: "What you can't post or do",
    blocks: [
      [
        "Content that's illegal, hateful, harassing, threatening, sexual, violent or invasive of someone's privacy.",
        "Photos of other people that you don't have the right to share.",
        'Spam, ads, or tips and reviews that someone paid for or that you wrote about your own business.',
        'Fake check-ins, faked locations, multiple accounts used to farm points, or abuse of referrals.',
        'Scraping the app, breaking it, getting around its limits or security, or reverse engineering it.',
        'Using Mapr to produce harmful or illegal content.',
      ],
      "We don't tolerate objectionable content or abusive users. We may remove content and suspend or close accounts that break these terms, with or without notice. Report content with the Report button, block people with the Block button, or email us. We review reports and act on valid ones.",
    ],
  },
  {
    h: 'Stay safe out there',
    blocks: [
      "Landmark Hunters sends you to real places. Obey the law and posted rules, respect private property, and don't trespass. Pay attention to where you are, and don't use the app while driving. You're responsible for your own safety on every trip.",
    ],
  },
  {
    h: 'Mapr and place info',
    blocks: [
      "Mapr is an AI assistant, and its replies are labeled AI. It can be wrong. Place facts, distances, routes and directions can be out of date or incorrect. Check hours, access, prices and safety with the place itself before you go. Mapr's suggestions aren't professional travel, legal or safety advice.",
    ],
  },
  {
    h: 'Purchases and refunds',
    blocks: [
      "Mapr Pro and Trip Pass are bought in the iPhone app through Apple's App Store and billed to your Apple account. A Mapr Pro subscription renews automatically until you cancel it in iOS Settings, under your name, Subscriptions. Cancel at least 24 hours before it renews to avoid the next charge.",
      'Apple handles all App Store refunds. To ask for one, go to reportaproblem.apple.com or use Report a Problem in the App Store. We can\'t issue refunds for App Store purchases ourselves.',
      `If something you bought isn't working, use Restore purchases in the app first, then email ${CONTACT_EMAIL}.`,
    ],
  },
  {
    h: 'Points and badges',
    blocks: [
      // The check-in line follows the check-in radius (visitProof.js): honor
      // system while it's off.
      `Points, streaks, badges and leaderboard ranks are for fun. They have no cash value, you can't sell or transfer them, and we may adjust them to fix errors or cheating. ${legalCheckinLine()} Leaderboards are visible to signed-in users only.`,
    ],
  },
  {
    h: 'Third-party services and links',
    blocks: [
      "The app uses and links to services we don't run, such as Google Maps, Apple Maps and websites for places. Their own terms apply, and we aren't responsible for them.",
    ],
  },
  {
    h: 'Our app',
    blocks: [
      'We own the Landmark Hunters name, logo, design and software. We give you a personal, non-transferable license to use the app as these terms allow. Place facts come from OpenStreetMap contributors (ODbL), from Wikidata (CC0) and from web pages we link next to individual facts. Photos credited to an author come from Wikimedia Commons, under the license shown with each photo. Photos marked "via Google Maps" come from Google and carry the credit Google requires.',
    ],
  },
  {
    h: 'Changes and ending',
    blocks: [
      'We may change or stop features at any time. You can stop using the app and delete your account anytime in Settings. We may suspend or end your access if you break these terms. The sections on content license, disclaimers, liability and disputes survive after your account ends.',
    ],
  },
  {
    h: 'Disclaimers',
    blocks: [
      'The app is provided "as is" and "as available," without warranties of any kind, to the extent the law allows. We don\'t promise it\'ll be error-free, uninterrupted or accurate.',
    ],
  },
  {
    h: 'Limit of liability',
    blocks: [
      "To the extent the law allows, we aren't liable for indirect, incidental, special or consequential damages, or for injury, loss or damage that comes from visiting places the app shows you. Our total liability is limited to $50 or what you paid us in the past 12 months, whichever is more.",
    ],
  },
  {
    h: 'Indemnity',
    blocks: [
      "If your content or your breaking these terms leads to a claim against us, you'll cover our reasonable costs from that claim.",
    ],
  },
  {
    h: 'Law',
    blocks: [
      'These terms follow the laws of the State of Florida, USA. Disputes go to the state or federal courts in Miami-Dade County, Florida, unless your local law gives you the right to sue where you live.',
    ],
  },
  {
    h: 'Apple',
    blocks: [
      "These terms are between you and us, not Apple. Apple isn't responsible for the app or its content, and it has no duty to provide maintenance or support. If the app fails a warranty that applies to it, you can tell Apple, and Apple may refund the purchase price, if any. Beyond that, Apple has no warranty obligation. Apple isn't responsible for product claims, legal compliance claims, consumer protection claims or intellectual property claims about the app. You confirm you aren't in a country under a U.S. embargo and aren't on a U.S. government list of prohibited or restricted parties. Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them against you.",
    ],
  },
  {
    h: 'Changes to these terms',
    blocks: [
      "If we make a meaningful change, we'll update the effective date and tell you in the app. If you keep using the app after that, you accept the new terms.",
    ],
  },
  { h: 'Contact', blocks: [CONTACT_EMAIL] },
];

// Turns each mention of the contact email into a mailto link.
function withEmailLinks(text) {
  const parts = text.split(CONTACT_EMAIL);
  return parts.flatMap((part, i) =>
    i === 0
      ? [part]
      : [
          <a key={i} href={`mailto:${CONTACT_EMAIL}`} style={{ color: 'var(--color-brass)' }}>
            {CONTACT_EMAIL}
          </a>,
          part,
        ]
  );
}

function Inline({ item }) {
  if (typeof item === 'string') return withEmailLinks(item);
  return (
    <>
      <strong>{item.label}</strong> {withEmailLinks(item.text)}
    </>
  );
}

function Section({ h, blocks }) {
  return (
    <>
      {h && <h3>{h}</h3>}
      {blocks.map((block, i) =>
        Array.isArray(block) ? (
          <ul key={i}>
            {block.map((item, j) => (
              <li key={j}>
                <Inline item={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Inline item={block} />
          </p>
        )
      )}
    </>
  );
}

// Clears the floating header and the sticky Back button when a section is
// scrolled to.
const SECTION_STYLE = { scrollMarginTop: 'calc(var(--header-h, 64px) + 56px)' };

// Reachable with no sign-in required -- App Store Connect needs a public
// URL for this before a build can even be submitted for review, and a
// reviewer or a real visitor should never have to log in to read it.
export default function Legal() {
  const navigate = useNavigate();
  const location = useLocation();
  // Settings' "Terms of Service" and "Privacy Policy" rows open
  // /legal?section=terms or ?section=privacy. The app uses a HashRouter, so a
  // raw #anchor can't be used; this scrolls to the section once on open.
  const section = new URLSearchParams(location.search).get('section');
  useEffect(() => {
    if (section !== 'terms' && section !== 'privacy') return;
    document.getElementById(`legal-${section}`)?.scrollIntoView?.({ block: 'start' });
  }, [section]);

  return (
    <div>
      <button className="btn btn-ghost btn-sm back-sticky" onClick={() => goBack(navigate, location)} style={{ marginBottom: 16 }}>
        {'← Back'}
      </button>

      <h1 className="screen-title">Privacy Policy & Terms of Service</h1>
      <p className="screen-subtitle">Landmark Hunters, effective {EFFECTIVE_DATE}</p>

      <div className="card section" id="legal-privacy" style={SECTION_STYLE}>
        <h2 style={{ marginTop: 0 }}>Privacy Policy</h2>
        {PRIVACY.map((s, i) => (
          <Section key={i} {...s} />
        ))}
      </div>

      <div className="card section" id="legal-terms" style={SECTION_STYLE}>
        <h2 style={{ marginTop: 0 }}>Terms of Service</h2>
        {TERMS.map((s, i) => (
          <Section key={i} {...s} />
        ))}
      </div>
    </div>
  );
}
