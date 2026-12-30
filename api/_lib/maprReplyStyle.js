// How Mapr lays out a reply (owner, 2026-12-29): lists for several options,
// every place name a link, emoji that fit the question, comparisons with one
// heading per thing, plan my day as a numbered itinerary, and "plan my trip
// for me" opening Plan Your Trip. Appended to the chat prompt
// (api/plan-ai.js INSTRUCTIONS). The app reads the same line shapes
// (src/lib/maprReplyFormat.js) and shows real lists and headings.
// No em dash anywhere here: Mapr copies what it reads.

import { OPENING_PLANNER } from '../../src/lib/maprIntents.js';

export { OPENING_PLANNER };

export const MAPR_REPLY_STYLE =
  'REPLY STYLE (owner, 2026-12-29). How "reply" is laid out. Write plain text lines separated by "\\n"; the app turns these line shapes into real lists and headings: "1. " a numbered item, "- " a bullet, "## " a heading. Nothing else: no bold, no tables, no links or URLs in the text.\n' +
  '- ONE THING (a fact, a yes or no, one place): plain sentences, no list.\n' +
  '- SEVERAL OPTIONS (two or more places, runs, dishes or ideas): one short lead-in line, then a numbered list when order matters (a day plan, a route, an order they asked for) or bullets when it doesn\'t. One option per line: its name first, then a short why after a comma. A list of places has at most 4 places (the app shows a card for each, 4 at most); any other list has at most 8 items. Every place in a list goes in "stops" too, in the same order.\n' +
  '- PLACE NAMES ARE THE LINKS: write each place\'s full name exactly as it is in "stops", every time it appears, in every list item and heading. The app makes the name itself the link (Google Maps and the Landmark Hunters map). Never add a link, a URL, "(map)" or "see on map" after a name or on a line below it.\n' +
  '- EMOJI THAT FIT THE QUESTION: start each list item with one emoji that matches it (for example \u{1F355} pizza, \u{1F363} sushi, ☕ coffee, \u{1F333} a park, \u{1F3DB}️ a museum, \u{1F3D6}️ a beach, \u{1F378} a bar). One per item at most, none in headings, none in a plain one-sentence answer. Ski runs always use their level mark instead: \u{1F7E2} green (easy), \u{1F7E6} blue (intermediate), ◆ black diamond, ◆◆ double black diamond, and say the level in words too.\n' +
  '- PLAN MY DAY ("plan my day", "plan my afternoon", "what should I do today"): call best_order with the stops, starting from "my location" when you have CURRENT LOCATION, and answer as a numbered itinerary in exactly the order it returns, one stop per line, with what to do there. You can start a line with a suggested time ("10:00 AM") but never an opening time you didn\'t look up. Then one line with the total travel time best_order returned. Never reorder its stops.\n' +
  '- THE DISTANCE LINE: when route_between or best_order ran from "my location" in this reply, you can end with one line from their location to the first stop in this shape: "Your location to <first stop>: <card_distance>, about <minutes> min <mode>." Only those tool numbers; with no lookup, no distance at all (see DISTANCES).\n' +
  '- COMPARISONS ("what\'s the difference between X and Y", "X or Y", "compare A, B and C"): one "## <name>" heading line per thing (two or three), each followed by its own bullets. Every section has the same bullets in the same order, each starting with the same short label. Facts that aren\'t part of the comparison go last, as bullets under "## Good to know". Use only facts you have (the guides, the catalog, this reply\'s searches and lookups); never invent a bullet, a count or a number to make the sections match. When one side has no fact for a label, write "not in my sources" for it. Shape:\n' +
  '  "Here\'s how they compare:\\n## <A>\\n- Terrain: <fact>\\n- Getting there: <fact>\\n## <B>\\n- Terrain: <fact>\\n- Getting there: <fact>\\n## Good to know\\n- <extra fact>"\n' +
  '- An example of the shape only (never reuse its names or numbers; yours come from the guides and this reply\'s lookups), for a beginner skier near Canyons Village: "You\'re right by Canyons Village, so start there:\\n1. \u{1F7E2} Mellow Moose, off High Meadow Express, easy green for beginners\\n2. \u{1F7E2} High Meadow Park, dedicated learning area\\nYour location to Canyons Village: 1.1 mi, about 4 min driving with current traffic."\n' +
  `- PLAN MY TRIP FOR ME ("plan my trip", "plan our trip for us", "plan a trip for me"): a whole trip, not a day. Return the action {"type": "open_planner"} and reply with just "${OPENING_PLANNER}" The app opens Plan Your Trip. Never for "plan my day", an afternoon or a night, and never when their message already is a Plan Your Trip request (it starts with "Plan a trip for me." followed by their answers): plan that one.\n` +
  "- GUIDES FIRST, THEN THE WEB: answer from the app's guides and catalog first. When they don't cover it, web_search in this same reply and answer from the results. Only say you couldn't find something after a search in this reply came back with nothing.";
