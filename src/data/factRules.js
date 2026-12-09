import { isCleanFact } from '../lib/factBullets.js';

// Shared fact rules (owner, 2026-12-09): one strictest set for every city's
// facts test (Madrid, Milan, Paris, Cape Town, Park City), so a rule fixed
// for one city is fixed for all. A landmark page shows plain facts: no
// opinion words, rankings, prices, opening hours or schedules, ratings or
// awards, street addresses, chain or parent-group lines, future plans,
// staffing, comparisons or em/en dashes. Each fact also stands on its own as
// a full sentence. City tests keep their own counts and place checks.

// Opinion words. "Classic" only as praise ("a classic", "the classic",
// "classic example"): "classic cocktails", "Classic French dishes" and the
// "World Baseball Classic" are menu words and names.
const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|reputation|dramatic|scenic|bohemian|authoritative|affectionately|pioneering|distinguished|sensation|celebrated)\b|\bknown for\b|\bwell known\b|\bnoted for\b/i;
// Romance as a mood is opinion ("Romantic views over the Seine"); the
// Romantic period, a Romantic-style garden, a Romantic writer or the romantic
// model of English parks are art history.
const ROMANCE =
  /\bromance\b|\bromantic\b(?![- ](?:style|model|period|era|movement|garden|park|writer|poet|painter|composer|architecture|literature)s?\b)/i;
const CLASSIC = /\b(?:[Aa]|[Tt]he) classic\b|\bclassic examples?\b/;
// Lowercase only: "Gran Vía", "Grand Parade", the "Grand Palais" and the
// "Spanish Grand Prix" are names; a "grand piano" or "grand opening" is not
// praise.
const GRAND = /\bgrand\b(?! (?:piano|opening))/;
// "A major shopping street", "every bullfighter's ambition".
const LEANING = /\bmajor\b|\bambition\b/i;
// A run of two or more capitalized words is a name, not praise: "Nathan's
// Famous", "a Best Western hotel", "Major League Baseball". The opinion
// checks run on the text with those runs taken out. A lone capitalized word
// stays ("the city's Best margarita"), and so does a hyphenated compound
// ("TikTok-famous"), lowercase "famous" and "best", and a run that opens a
// sentence with a praise word ("Famous Miami chef ...").
const CAP = "[\\p{Lu}][\\p{L}\\p{N}'’]*(?:-[\\p{Lu}][\\p{L}\\p{N}'’]*)*(?![\\p{L}\\p{N}-])";
const NAME_RUN = new RegExp(`(?<![\\p{L}\\p{N}'’-])${CAP}(?:\\s+${CAP})+`, 'gu');
export const withoutNames = (text) =>
  text.replace(NAME_RUN, (run, i) => {
    const opensSentence = !text.slice(0, i).trim() || /[.!?:]["”'’)]?\s*$/.test(text.slice(0, i));
    return opensSentence && OPINION.test(run.split(/\s+/)[0]) ? run : '';
  });

const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest|smallest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic|acclaimed)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first talking picture released in Spain", "the first legal distillery
// in Utah since 1870", "one of only four ...".
const RANKING_MORE = [
  /\bfirst\b[^.]*\bin (Spain|Italy|France|Paris|South Africa|Africa|Europe|Utah|the US|the U\.S\.|the United States|America|the state|the world)\b/i,
  /\bone of only\b/i,
  // "the first Chinese music studio in Philadelphia Chinatown", "the first
  // restaurant in the Wynwood arts district".
  // Not a ranking: a sequence ("The first Continental Congress met in
  // Carpenters' Hall", "The first phase was completed in Philadelphia",
  // "The first meeting was held in Independence Hall").
  /\b[Tt]he first (?!(?:Continental|phase|meeting|section|stage|session|season|game|issue|batch|floor|building|terminal)\b)(?:[\p{L}'’-]+ ){1,5}?in (?:the )?(?!(?:January|February|March|April|May|June|July|August|September|October|November|December)\b)\p{Lu}/u,
  // "as Wynwood's first sports bar", "one of Upper Darby's first movie
  // houses", "the county's first public park", "the town's first public
  // building", "billed as the area's first,". Only a venue or business
  // counts: "Benjamin Franklin's first printing press", "Grace Kelly's
  // first home" and "Andrew Wyeth's first solo show" are history.
  /['’]s first (?:[\p{L}-]+ ){0,2}?(?:bars?|pubs?|taverns?|restaurants?|caf[eé]s?|diners?|brewer(?:y|ies)|winer(?:y|ies)|distiller(?:y|ies)|museums?|theat(?:er|re)s?|cinemas?|movie houses?|galler(?:y|ies)|shops?|stores?|malls?|markets?|hotels?|inns?|parks?|schools?|colleges?|universit(?:y|ies)|studios?|clubs?|baker(?:y|ies)|taquerias?|librar(?:y|ies)|public buildings?|synagogues?|church(?:es)?|hospitals?|stadiums?|arenas?|venues?|centers?|centres?|airports?)\b/iu,
  /\b[Tt]he (?:area|city|county|state|region|country|nation|neighborhood|town|island|borough|village)['’]s first(?=[,.;])/,
  // "the first new park on the Miami River in nearly 20 years", a venue
  // only. "First opened on Flagler Street" and "first service on Christmas
  // Day" are history.
  /\b[Tt]he first (?:[\p{L}-]+ ){0,2}?(?:bars?|pubs?|restaurants?|caf[eé]s?|hotels?|inns?|parks?|museums?|theat(?:er|re)s?|shops?|stores?|markets?|malls?|schools?|stadiums?|venues?) on (?:the )?\p{Lu}/u,
  // "the sole surviving house", "Only intact building remaining".
  /\b(?:sole|only) (?:surviving|remaining|intact)\b/i,
  /\bonly\b[^.]*\bin the world\b/i,
];

// Prices, in any currency: "$12", "€8", "R50", "ZAR", "euros", "30 cents",
// tickets and admission. The u flag and letter lookarounds keep "ZAR" from
// matching the end of "Alcázar" (\b treats "á" as a break). A ticket-window
// counter is how a bar takes orders, not a price.
const PRICE =
  /[$€£]|(?<![\p{L}\p{N}])(?:ZAR|rands?)(?![\p{L}])|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(?:er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\beuros?\b|\b\d+ cents\b|\btickets?\b(?!-window)|\btoll\b/iu;
const RAND = /(?<![\p{L}\p{N}])R ?\d/u;
// Names, not prices: Madrid's Circo Price and its founder Thomas Price.
const PRICE_NAMES = /\b(?:Circo|Thomas) Price\b/g;
// "Free" as a cost ("free parking", "free entry", "free-entry days",
// "free-of-charge"). Other senses stay: diet and material compounds
// (gluten-free, nut-free, contact-free, car-free), free-range and
// free-standing, the "free-press" case, "free land" given in 1890s history,
// butterflies that "fly free", and "to free" as a verb ("to free New
// Granada", "to free slaves").
const FREE = /\bfree\b/i;
const FREE_OK = [
  /\b(?:gluten|dairy|nut|peanut|sugar|alcohol|smoke|plastic|contact|seed-oil|hormone|antibiotic|car|cage|lactose|egg|soy|meat)-free\b/gi,
  /\bfree-(?:range|standing|press)\b|\bfree (?:land|press)\b|\bfly free\b/gi,
  /\b[Tt]o free (?:the |its |his |her |their )?(?:[A-Z][\w'’-]*|slaves|prisoners|people|captives|hostages|the enslaved)\b/g,
  // Names: the Wagner Free Institute of Science, the Free Library.
  /\bFree (?:Institute|Library|Quaker)\b/g,
];
const freeIn = (s) => FREE.test(FREE_OK.reduce((t, r) => t.replace(r, ''), s));

// Meal times: "breakfast and lunch", "breakfast, brunch, lunch and
// dinner", "lunch and dinner", "a breakfast spot". "Breakfast burritos" is
// a dish.
const MEALS =
  /\bbreakfast(?:,| and| or) (?:brunch,? (?:and )?)?(?:brunch|lunch|dinner)\b|\blunch (?:and|or) dinner\b|\bbreakfast (?:spot|eatery|cafe|café|place|joint|restaurant|diner)s?\b/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly|hourly)\b|\bevery hour\b|\b\d{1,2}h\d{0,2}\b|\bheures?\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and Spanish, Italian, French and Afrikaans
// day names. "Mardi Gras" is a festival, not a Tuesday.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b` +
    `|(?<![\\p{L}])(?:lunes|martes|miércoles|jueves|viernes|sábados?|domingos?` +
    `|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabat[oi]|domenic(?:a|he)` +
    `|lundis?|mardis?(?! Gras)|mercredis?|jeudis?|vendredis?|samedis?|dimanches?` +
    `|sondae?|maandae?|dinsdae?|woensdae?|donderdae?|vrydae?|saterdae?)(?![\\p{L}])`,
  'iu'
);
// Timing that goes stale: "club nights", "a late-night club", "an annual
// fair", "every year", "each season", "a 15-minute visit", "350 concerts a
// year", "allow 3.5 hours", and yearly dates ("the season opens on 7
// December").
const TIMING =
  /\b(club|music|theme|themed) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) year\b|\bannual(ly)?\b|\bevery day\b|\beach (season|summer)\b|\bseason opens\b|\bopens on \d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b|\bnight lighting\b|\bafter dark\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b|\b(allow|takes?) (around |about |under )?(an? |\d+(\.\d+)? )?hours?\b|\bunder an hour\b|\bthroughout the evening\b|\bsundowners?\b|\bgolden hour\b/i;

// Ratings, guides and awards. A praise title stays out even as a name:
// "named America's Best Rose Garden", "named Best Cheesecake in Madrid",
// nicknamed "The World’s Most Famous Arena".
const TITLE = /\b(?:[Nn]amed|[Vv]oted|[Cc]rowned|[Nn]icknamed|[Dd]ubbed|[Bb]illed as|[Cc]alled)\b[^.]{0,40}?\b(?:Best|Most|Top|Greatest|Finest|Famous)\b/;
const RATING =
  /\bMichelin\b|\bJames Beard\b|\bRepsol\b|\bGambero Rosso\b|\bGault (et|&) Millau\b|\bEat Out\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\bBlue Flag\b|\bNew ?7 ?Wonders\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;

// A house number on a street, in English, Afrikaans, Spanish, Italian or
// French ("108 Shortmarket Street", "1500 Kearns Blvd", "Bree Street 12",
// "Calle Mayor, 61", "Via Santa Marta, 11", "2 bis avenue Foch"). Years
// ("Calle Mayor in 1906") and areas ("14,000 square metres") are not addresses.
const NOT_YEAR = '(?!1[0-9]\\d\\d\\b|20\\d\\d\\b)';
// A US house number can look like a year ("1500 Kearns Blvd"), so in the
// English pattern a number from 1000 to 2099 is read as a year only after a
// year word ("in 1890 Main Street was paved"); any other number before a
// street name is a house number ("12 and 14 Bree Street", "from 108
// Shortmarket Street"). A decade ("the 1920s") is never one.
const YEAR_WORD = '(?<!\\b(?:[Ii]n|[Ss]ince|[Uu]ntil|[Bb]y|[Ff]rom|[Oo]f|[Bb]efore|[Aa]fter|[Aa]round|[Cc]irca|[Aa]nd|[Bb]etween) )';
const HOUSE_NUMBER = `(?:(?!(?:1\\d|20)\\d\\d\\b)\\d{1,4}|${YEAR_WORD}(?:1\\d|20)\\d\\d)(?!0s\\b)`;
const ADDRESS = [
  new RegExp(`\\b${HOUSE_NUMBER}[A-Za-z]? (?:(?:[A-Z][\\w'-]*|\\d+(?:st|nd|rd|th)) ){0,3}(?:Street|Avenue|Place|Road|Boulevard|Drive|Lane|Highway|Parkway|Way|Court|Straat|Weg|Blvd|Ave|St|Rd|Dr|Ln|Hwy|Pkwy)\\b|\\b(?:Street|Road|Avenue|Boulevard|Straat),? ${NOT_YEAR}\\d{1,4}\\b`),
  new RegExp(
    `\\b(?:Calle|Plaza|Paseo|Avenida|Carrera|Costanilla|Glorieta|Ronda|Cava)(?: (?:de|del|de la|de los|de las))? [A-ZÁÉÍÓÚÑ][\\wáéíóúñü'-]*(?: (?:de |del |la |los |las )?[A-ZÁÉÍÓÚÑ][\\wáéíóúñü'-]*)*,? (?:n[º°o]\\.? ?)?${NOT_YEAR}\\d{1,4}\\b`
  ),
  new RegExp(
    `\\b(?:Via|Viale|Piazza|Piazzale|Corso|Largo|Vicolo|Ripa|Alzaia)(?: (?:de|del|della|dei|degli|delle|di|San|Santa|Sant'))? [A-ZÀÈÉÌÒÙ][\\wàèéìòù'-]*(?: (?:de |del |della |dei |degli |delle |di |e )?[A-ZÀÈÉÌÒÙ][\\wàèéìòù'-]*)*,? (?:n[º°o]\\.? ?)?${NOT_YEAR}\\d{1,4}\\b`
  ),
  new RegExp(
    `(?<![\\d,.])\\b${NOT_YEAR}\\d{1,4}(?: ?(?:bis|ter))?,? (?:[Rr]ue|[Aa]venue|[Bb]oulevard|[Pp]lace|[Qq]uai|[Ii]mpasse|[Pp]assage|[Cc]ours|[Aa]llée|[Ss]quare|[Vv]illa|[Cc]haussée|[Ff]aubourg) (?:de |du |des |de la |d')?[A-ZÀ-Ý]`
  ),
];

// Chain and owner lines: "other locations", "sister restaurant", "part of
// the Iziko group", "owned by LVMH", "its ninth Utah location", "also has a
// location in Salt Lake City", "also owns Matilda". "Run by the University
// of Milan" names the owner and stays. "A sister location", "part of Bill
// White Enterprises", "from the same creators as Riverhorse" and "runs
// several restaurants" are chain lines too, and so is "created by the team
// behind Five5eeds".
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\bfirst (?:[A-Z]\w+ )?shop\b|\b(?:part of|managed by) (?:the )?(?:Iziko|University)\b|\brun by (?:the )?Iziko\b|\bIziko (?:group|museums)\b|\bTest Kitchen\b|\bgroup of (?:restaurants|museums)\b|\bLVMH\b|\bCampari-owned\b|\b(?:has|have) (?:a )?locations? in\b|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)) (?:[\w&'.+-]+ ){0,4}?locations?\b|\balso owns?\b|\balso runs? (?:\w+ )?locations?\b|\bsister locations?\b|\bpart of (?:the )?(?:[\w'’&.-]+ ){1,4}(?:Enterprises|Hospitality|Restaurant Group|Restaurants)\b|\bfrom the same (?:creators|team|owners|people|folks) (?:as|behind)\b|\bruns? (?:several|other|\w+) restaurants\b|\b(?:created|opened|run|started|founded) by the (?:team|people|owners|folks|creators) behind\b|\bthe team behind\b/i;
// Philly lines (review, 2026-12-09): "is part of El Limon Taqueria, with
// other shops in Ambler", "part of Regal, a circuit of 393 theatres", "part
// of the global Museum of Illusions group", "operates shops in Ardmore",
// "runs cafes in Philadelphia", "The group runs locations in ...", "Same
// family runs Sam's Boardwalk", "a hospitality group". "Part of" alone
// stays: "is part of Fairmount Park", "part of the National Historic
// Landmark district", and so does "a group of families" or "community
// groups".
const CHAIN_MORE = [
  /\bpart of\b[^.]*?\b(?:other (?:shops|stores|cafes|cafés|restaurants|bars|locations)|circuit|chain|group(?! of\b))\b/i,
  /\b(?:runs?|running|operates?|operating) (?:other |\d+ |several |many )?(?:shops|stores|cafes|cafés|restaurants|locations|outlets)\b/i,
  /\bother (?:shops|stores|cafes|cafés|restaurants|bars|locations|outlets) in\b/i,
  /\bthe group (?:runs|operates|owns|has|opened)\b|\b(?:restaurant|hospitality|dining|coffee|café|cafe|bar) group\b/i,
  /\bsame (?:family|owners?|team) (?:runs?|owns?|operates?)\b/i,
  // "has sister shops in Ambler", "a second shop in Fishtown", "one of three
  // Lupe shops in the city", "the Starr Restaurants portfolio", "Versailles
  // outlets at MIA are run by Global Miami".
  /\bsister (?:shops|stores|cafes|cafés|bars|bakeries)\b|\bsecond (?:shop|store|location|outpost)\b|\b(?:restaurants?|hospitality|real estate|brand|group|company)(?:['’]s)? portfolio\b|\boutlets\b[^.]*\b(?:is|are) run by\b/i,
  /\bone of (?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\b[^.]*\b(?:shops|locations|restaurants|stores|cafes|cafés|outposts)\b/i,
  // "its sibling restaurant", "a sister spot in Fishtown", "Second taproom
  // of Wissahickon Brewing", "the second Papi Steak", "the Rittenhouse
  // location is the original", "The Wayne location opened in 2000", "the
  // Garcia family's second restaurant".
  /\bsibling (?:restaurants?|shops?|bars?|cafes?|locations?)\b|\bsister (?:spots?|bars?|restaurants?|cafes?|shops?|stores?)\b|\blocation is the original\b/i,
  // "Airport stall of Versailles", "lights from the original shop", "opened
  // its first bakery there", "the first restaurant in the Wynwood arts
  // district", "also runs Fergie's", "still runs it", "a dining empire",
  // "run independently by Brogue Hydroponics".
  /\bairport (?:stall|outlet|outpost|counter) of\b|\boriginal (?:shop|space|store)\b(?! of the\b)|\bopened its first (?!(?:phase|section|stage|wing|stand|market hall)\b)\w+|\bfirst restaurant (?:in|from)\b|(?<!\b(?:trail|creek|river|road|path|line|railway|street|avenue|canal|bridge|route)\b[^.]*)\b(?:also runs?|still runs)\b|\brun independently by\b/i,
  /(?<!\b(?:British|Roman|Ottoman|Spanish|Portuguese|Mughal|Byzantine|Persian|Holy Roman|French|German|Russian|Austro-Hungarian) )\bempire\b/,
  /\b[Ss]econd (?:taproom|brewery|bar|cafe|café|restaurant|bakery)\b|\bsecond (?!(?:Formula|World|Empire|Seminole|Vatican|Republic|Grand|Avenue|Street|Beach)\b)(?!(?:\p{Lu}[\p{L}'’.-]* )+(?:Hall|Church|Building|Cathedral|Temple|Meeting House|[Hh]all|[Cc]hurch|[Bb]uilding)\b)\p{Lu}|\b[Tt]he (?:\p{Lu}[\p{L}'’.-]+ )+location (?:opened|is|was)\b|\bfamily['’]s (?:second|third|fourth|fifth|newest|latest|\d+(?:st|nd|rd|th)) [\p{L}-]+/u,
];
// "Kung Fu Tea is part of Kung Fu Tea, founded in Queens": a place named
// for the brand it belongs to. A district or park named for it stays
// ("Elfreth's Alley is part of the Elfreth's Alley Historic District").
const SELF_PART =
  /^(?:[Tt]he )?(\p{Lu}[^,.]*?) is part of (?:[Tt]he )?\1(?![^,.]*\b(?:[Hh]istoric|[Dd]istrict|[Pp]ark|[Nn]eighbou?rhood|[Cc]ampus|[Cc]omplex|[Ss]ystem|[Ss]quare)\b)/u;
// Capitalized only: "school group visits" is not a company.
const GROUP = /\bGroup\b/;

// Plans go stale: "huts slated for replacement", "will host". The noun stays:
// "opened under the will of Clotilde", "free will". "Will" as a name is
// capitalized.
const FUTURE = /(?<!\b(?:the|his|her|their|its|a|free|own) )\bwill\b(?! of\b)|\bplans? to\b|\bslated\b|\b(?:is|are) (?:set|due|scheduled) to\b|\bunderway\b/i;

// A current owner or operator goes stale and is usually a person or a
// business behind the place: "is owned by Pete West", "The bakery, owned by
// Ana Ruiz, sells conchas", "Owned by Pete Fry", "a store run by Gabriela
// Silva", "Kraftwork is owned by Fishtown Hospitality". It stays when the
// owner is "the ..." ("run by the city", "owned by the National Park
// Service") or one of the organisations below, named in full, and when it
// is past ("was owned by", "owned by the Fisher family until 1868").
const OWNER_LINE =
  /(?:\b(?:is|are)(?: now| currently| still)? |\b(?:has|have) been |\b(?:still|now) |^|, |\b(?:store|shop|restaurant|bar|cafe|café|bakery|business|gallery|market) )(?:[Cc]o-)?(?:[Oo]wned|[Rr]un|[Oo]perated|[Mm]anaged)(?: and (?:operated|run))? by ([^,.;]*)/dgu;
// "operated by Ana Ruiz since 2010", wherever it sits.
const OWNER_SINCE = /\b(?:owned|run|operated|managed) by ((?!the\b)[^,.;]*?) since\b/dgu;
// Organisations that run places in the facts, by their full names.
export const OWNER_ORGS = [
  'Arden Theatre Company',
  'Barnes and Noble',
  'Center City District',
  'City of Coral Gables',
  'City of Miami',
  "City of Palo Alto's Open Space, Parks and Golf Administration",
  'City of Miami Beach',
  'City of Miami Beach Government',
  'City of South Miami',
  'City of West Miami',
  'Delta Air Lines',
  'Drexel University',
  'Evergreen Events',
  'Fair Food',
  'Farm to City Markets',
  'Follett',
  'Friends of Boone Park',
  'Greensgrow Farm & Nursery',
  'Herschend Family Entertainment',
  'High West',
  'INAEM',
  'Kimmel Center for the Performing Arts',
  'Live Nation',
  'Live Nation Entertainment',
  'Loews Hotels',
  'Lower Merion Township',
  'Menlo Park',
  'Miami Dade College',
  'Miami Hurricanes',
  'Miami-Dade Aviation Department (MDAD)',
  'Miami-Dade County',
  'Miami-Dade County Parks',
  'Mill Creek Urban Farm',
  'NASA',
  'Narberth Borough',
  'National Constitution Center',
  'National Park Service',
  'Natural Lands',
  'Ocean Cinemas',
  'Patrimonio Nacional',
  'Pennsylvania Historical and Museum Commission',
  'Philadelphia Museum of Art',
  'Philadelphia Parks & Recreation',
  'Philadelphia Parks & Recreation and Philadelphia Water Department',
  'Philadelphia Zoo',
  'Roxborough Manayunk Conservancy',
  'Rutgers University-Camden',
  "Saint Joseph's University",
  'San José Parks, Recreation and Neighborhood Services',
  'School District of Philadelphia',
  'SEPTA',
  'Sedgeley Club',
  "Spain's Ministry of Culture",
  "Spain's national performing arts institute",
  'Spruce Hill Community Association',
  'Team San Jose',
  'Temple University',
  'Tredyffrin Township',
  'University of Miami',
  'University of Pennsylvania',
  'University of the Arts',
  'Village of Key Biscayne',
  "Weaver's Way",
];
// The name is the whole owner. After it come only the end of the clause or
// a plain continuation ("Follett and sits on Stanford Drive", "Natural
// Lands since 1990"), never a person: "Miami-Dade County native Ana Ruiz",
// "Temple University graduate Ana Ruiz", "National Park Service ranger Ana
// Ruiz" and "Natural Lands and John Smith" are people.
const ORG_TAIL = /^(?:$|[.,;:)]| (?:since|until|as|in|from|on|at|with) | and \p{Ll})/u;
// A public body or institution counts by the shape of its name, not a list
// (Silicon Valley review, 2026-12-09): "City of Palo Alto", "University of
// California", "San José State University", "Santa Clara County". No comma
// joins words into a shape-matched name ("Ana Ruiz, Stanford University" is
// a person); a name with a comma counts only when listed. A prefix name
// stops at its place (one or two words), and "'s" leads only into a
// department, so "University of California Professor Ana Ruiz", "City of
// San Jose Councilmember Ana Ruiz" and "City of Palo Alto's Ana Ruiz" are
// people. An ending name has no "of" in it, so "Joe Smith of Santa Clara
// County" and "Ana Ruiz of Stanford University" are people too.
const ORG_WORD = String.raw`\p{Lu}[\p{L}'’.&-]*`;
const ORG_WORDS = String.raw`${ORG_WORD}(?: (?:(?:and|&|for|the|de|del|la|los|las) )?${ORG_WORD})*`;
const ORG_KEY = 'University|College|County|Township|Department|Services|Administration|Authority|Commission|Foundation|Society|Association|Trust|Conservancy|District';
// The place is one or two words ("Sunnyvale", "Palo Alto", "San José"), never
// a title: "City of Sunnyvale Mayor Ruiz" is a person. A three-word place
// ("East Palo Alto") goes in OWNER_ORGS.
const ORG_TITLE = 'Mayor|Councilmember|Council[Mm]ember|Councilman|Councilwoman|Supervisor|Professor|President|Director|Dean|Chancellor|Manager|Chief|Officer|Judge|Senator|Commissioner|Alumn(?:us|a|i|ae)|Resident|Native|Graduate|Student';
const ORG_PLACE_WORD = String.raw`(?!(?:${ORG_TITLE})\b)\p{Lu}[\p{L}.-]*`;
const ORG_PLACE = String.raw`${ORG_PLACE_WORD}(?: (?:(?:de|del|la|los|las) )?${ORG_PLACE_WORD})?`;
const ORG_DEPT = 'Open Space|Parks|Department|Administration|Services|Office|Recreation|Public|Community|Library|Water|Transportation|Arts';
const ORG_START = new RegExp(
  String.raw`^(?:City|County|Town|State|University) of ${ORG_PLACE}(?:['’]s (?=(?:${ORG_DEPT})\b)(?:${ORG_WORDS} )?(?:${ORG_KEY}|${ORG_DEPT}))?$`,
  'u'
);
const ORG_END = new RegExp(String.raw`^(?:${ORG_WORDS} )?(?:${ORG_KEY})$`, 'u');
// A family or a person's name before Foundation or Trust is a person's
// vehicle, not a public body: "Ruiz Family Trust", "Ana Ruiz Foundation".
// Such an organisation counts only when listed.
const PERSON_FUND = /(?:^|\s)Family\b.*\b(?:Foundation|Trust)$|^\p{Lu}[\p{L}'’.-]+ \p{Lu}[\p{L}'’.-]+ (?:Foundation|Trust)$/u;
// One organisation, named whole. A name that ends like an organisation but
// has "and" in it may be two owners ("Ana Ruiz and Temple University"), so
// it counts whole only when listed ("San José Parks, Recreation and
// Neighborhood Services") or when it starts like one ("City of ...").
const orgName = (n) => OWNER_ORGS.includes(n) || ORG_START.test(n) || (ORG_END.test(n) && !/ and /.test(n) && !PERSON_FUND.test(n));
const theOrg = (n) => /^the\b/i.test(n) && !thePerson(n);
// The owner is the text up to a clause end or plain continuation (ORG_TAIL).
// It passes as one organisation, or as several joined by "and" where every
// one is an organisation or "the ...": "Temple University and Joe Smith"
// and "Ana Ruiz and Temple University" are people too.
const isOrg = (rest) => {
  for (let i = 1; i <= rest.length; i++) {
    if (!ORG_TAIL.test(rest.slice(i))) continue;
    const name = rest.slice(0, i);
    if (orgName(name)) return true;
    const parts = name.split(/,? and /);
    if (parts.length > 1 && parts.every((n) => orgName(n) || theOrg(n))) return true;
  }
  return false;
};
// "The" is an institution ("run by the city", "the National Park Service"),
// except a person behind it: "the chef", "the founders' children", "the
// Gonzalez brothers".
const THE_PERSON = /^the (?:chefs?|founders?['’]?|owners?['’]?|(?:\p{Lu}[\p{L}'’-]+ )+(?:brothers|sisters|siblings|family|couple))(?:\b|\s|$)/iu;
// "the Smiths" is a family, a person part even inside an "and" list: "owned
// by the Smiths and the City of Palo Alto".
const THE_SURNAMES = /^the \p{Lu}[\p{L}'’-]*s(?=$|[ ,.;](?!(?:of|for)\b|\p{Lu}))/u;
// Religious orders and teams read like families but are institutions.
const THE_GROUPS = /^the (?:Jesuits|Franciscans|Benedictines|Giants|Sharks)\b/;
const thePerson = (n) => (THE_PERSON.test(n) || THE_SURNAMES.test(n)) && !THE_GROUPS.test(n);
// A bare name of two to four capitalised words with no organisation shape:
// "Ana Ruiz", "Joe Smith".
const BARE_NAME = /^\p{Lu}[\p{L}'’.-]+(?: \p{Lu}[\p{L}'’.-]+){1,3}$/u;
const OWNS = /(?<!\b[Tt]he )\b((?:\p{Lu}[\p{L}'’-]+ ){1,3}\p{Lu}[\p{L}'’-]+) (?:co-)?owns\b/gu;
// rest is the owner up to the end of its clause; after is the rest of the
// sentence from the owner on, so a name with a comma in it ("San José Parks,
// Recreation and Neighborhood Services") is read whole.
// An owner starting "the" is an institution unless a part of it, split at
// "and", is a family or a person: "the Smiths and the City of Palo Alto",
// "the City of Palo Alto and Ana Ruiz". "The Black Archives History and
// Research Foundation" and "the Department of Parks and Recreation" stay.
const theOwners = (rest) => {
  // "the FAI and used as a filming location for Star Wars and Casino Royale":
  // the owner ends where a verb takes over.
  const owners = rest.split(/ and (?!the\b)(?=\p{Ll})/u)[0];
  const [first, ...more] = owners.split(/,? and (?=the\b|\p{Lu})/u);
  return !thePerson(first) && !more.some((n) => (/^the\b/i.test(n) ? thePerson(n) : !orgName(n) && BARE_NAME.test(n)));
};
const orgOwner = (rest, after = rest) => (/^the\b/i.test(rest) && theOwners(rest)) || /^an? non-?profit\b/i.test(rest) || /\buntil\b/.test(rest) || isOrg(after);
const ownerAfter = (s, m) => s.slice(m.indices[1][0]);
// "owned and operated" is stale even by "the West Philadelphia Cultural
// Alliance"; only a public body by the shape of its name stays ("owned and
// operated by the University of California").
const OWNED_OPERATED = /\bowned and operated\b(?: by ([^.;]*))?/gi;

// Staffing goes stale: "is led by Chef and Owner Adam Ross", "led by Chef de
// Cuisine", "led by owner Adam Ross", "from Chef and Owner Matthew Harris",
// "executive chef", "wine director". History stays: "a restoration led by
// Pinin Brambilla Barcilon", "OMA, led by Rem Koolhaas".
const STAFF = [
  /\b(?:is|are|currently|has been|have been) led by\b|\bled by (?:the |its |an? )?(?:owners?|chef|chef-owner|founders?|co-founders?|head chef|executive chef|wine director|general manager)\b/i,
  /\bexecutive chef\b|\bchef de cuisine\b|\bwine director\b|\bchef and owner\b|\bchef-owner\b/i,
  // "Head chef Ana Ruiz", "chef Scott Boberek is a partner". A past post
  // stays: "spent 10 years as head chef at Bistro 412".
  /\b[Hh]ead [Cc]hef [A-Z]/,
  /\b[Cc]hef [A-Z][\w'’-]*(?: [A-Z][\w'’-]*)* (?:is|are) (?:a |an |the )?(?:co-)?(?:partner|owner|co-owner)s?\b/,
  // "From chef Drew DiTomo", "a Spanish tapas restaurant from Chef Jose
  // Garces", "a restaurant by chef Luke Dale Roberts", "Chef Volodymyr
  // Hyvel co-owns it", "Chef Partner at this location", "owners are Tommy
  // Joyner and Jamie Lokoff". A founding stays ("opened in 1686 by
  // Sicilian chef Francesco Procopio", "founded in 1855 by pastry chef
  // Dámaso de la Maza"), and so does a menu line ("Chef's specialties
  // include kor moo yang").
  /^(?![^.]*\b(?:[Oo]pened|[Ff]ounded|[Cc]reated|[Ee]stablished|[Ss]tarted|[Ll]aunched|[Bb]ought|[Aa]cquired|[Nn]amed|[Ii]nspired)\b(?:(?! is | are )[^.])*\b(?:from|by) (?:[\p{L}'’-]+ ){0,2}?[Cc]hef)[^]*\b(?:[Ff]rom|by) (?:[\p{L}'’-]+ ){0,2}?[Cc]hefs?(?: couple)? \p{Lu}/u,
  /\b[Cc]hef [A-Z][\w'’-]*(?: [A-Z][\w'’-]*)* (?:co-owns|owns|runs|leads|brought)\b|\b[Cc]hef [Pp]artner\b/,
  /\bowners? (?:is|are) [A-Z]/,
  // A current owner or operator who isn't "the ..." or a listed
  // organisation: "La Scala is owned by Chandra de Silva", "Owned by Pete
  // Fry", "a store run by Gabriela Silva", "is still run by", "has been
  // operated by Ana Ruiz", "operated by Ana Ruiz since 2010". "Owned by the
  // Fisher family until 1868" and "was owned by" are past and stay.
  { test: (s) => [...s.matchAll(OWNER_LINE), ...s.matchAll(OWNER_SINCE)].some((m) => !orgOwner(m[1], ownerAfter(s, m))) },
  { test: (s) => [...s.matchAll(OWNED_OPERATED)].some((m) => !(m[1] && isOrg(m[1].replace(/^the /, '')))) },
  // "<Name> owns": "Ana Ruiz owns Taqueria Lupe", "who owns Fergie's Pub".
  // A museum owning a painting and a county owning its land stay.
  { test: (s) => [...s.matchAll(OWNS)].some((m) => !isOrg(m[1]) && !/^(?:Museo|Museum|Musée|Museu)\b/.test(m[1])) || /\bwho (?:co-)?owns\b/.test(s) },
  // "Ana Ruiz and Juan Lopez own", "Ana Ruiz and her husband own".
  /\b\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)* and (?:(?:her|his|their) (?:husband|wife|partner|brother|sister|son|daughter|family)|\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)*) (?:co-)?own\b/u,
  // "Ana Ruiz has run Taqueria Lupe since 2010", "the Ruiz family has run
  // it", "Ana Ruiz runs the kitchen", "Nelson now runs the diner".
  /\b(?:[Hh]as|[Hh]ave) run (?:the |it\b|its |this |\p{Lu})|\b\p{Lu}[\p{L}'’-]+ \p{Lu}[\p{L}'’-]+ runs the\b|\b[Tt]he (?:\p{Lu}[\p{L}'’-]+ )+family (?:has|have) (?:operated|run|owned)\b/u,
  // "Casa Lupe's owner, Ana Ruiz", "restaurateur Nabin Chhantyal",
  // "family-owned", "family-run", "is overseen by",
  // "in the hands of", "the newest venture from", "proprietor", "under
  // owner", "still run by".
  /\bnow runs\b(?! as\b)|['’]s owners?\b|\bowners?,|\brestaurateurs?\b|\bfamily[- ](?:owned|run)\b|\bstill run by\b|\bis overseen by\b|\bin the hands of\b|\bnewest venture\b|\bproprietors?\b|\bunder (?:new )?owners?\b/i,
  // A family member, a regular or a new owner taking over goes stale; an
  // organisation taking over a building or its management is history ("AMC
  // took over management in September 2016", "The National Park Service
  // took over the property in 1978").
  /\b(?:family|sons?|daughters?|children|wife|husband|brothers?|sisters?|nephew|niece|grandsons?|granddaughters?|regular|waiter|employee|manager)\b[^.]*\btook over\b|\btook over (?:as (?:owner|chef)|the business|and still runs)\b/i,
  /\brun by the (?:\p{Lu}[\p{L}'’-]+ )+family\b/u,
  // "Chef Oscar del Rivero leads the restaurant", "chef Ana Ruiz runs its
  // kitchen", "Dale Palomino is the head chef", "Concept chef Jorge
  // Cabrera".
  /\b[Cc]hef [A-Z][\w'’-]*(?: (?:del |de |da |di |van |von |la )?[A-Z][\w'’-]*)* (?:now runs|runs|leads|owns|co-owns)\b|\b[Cc]hef\b[^.]*\bruns (?:its|the) kitchen\b|\bis the (?:head |executive )?chef\b|\bconcept chef\b/i,
];

// Claims and comparisons: "aims to", "as many as in the United Kingdom".
// Marketing: "drawing on over 25 years of culinary experience", "inspired
// by Nonna's recipes". A design "inspired by the Crystal Palace" or "by
// the Chinese character shang" is history and stays.
const REVIEW = [
  /\baims to\b/i,
  /\bas many as in\b/i,
  /\byears of (?:[\w-]+ )?experience\b/i,
  /\binspired by\b[^.]*\brecipes\b|\binspired by (?:[Nn]onna|[Gg]randma|[Gg]randmother)/,
];

const DASH = /[–—]/;

// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
// "Her husband ...", "His studio ...", "Their son ...", "The group runs ...".
export const DANGLING = /^(He|She|Her|His|It|Its|They|Their|This|That|These|Those|Also|The same|The group)\b/;
// Facts only: "was imprisoned here" needs the place's name.
export const HERE = /\bhere\b/i;
// "Also" leans on another fact ("Maison Glacée also serves coffee"). An
// alternative name ("also known as", "also called") and the title "The Sun
// Also Rises" stay.
const ALSO = /\balso\b/i;
const ALSO_OK = /\balso (?:known as|called)\b|\bThe Sun Also Rises\b/gi;
// A subject-less fragment ("Opened in 1904", "Is run by ...") names nothing.
// A participle that opens a clause before a named subject and its verb
// stays: "Built in the Fascist era, the Arengario now houses ...". "Opened in
// 1904 in Madrid, Spain." and "Located on Calle Mayor, Madrid." do not.
const SUBJECT_VERB =
  ", (?:[Tt]he )?[\\p{Lu}][\\p{L}'’-]*(?: [\\p{L}'’-]+){0,6}? (?:now |still |later |then |first )?(?:is|was|are|were|has|had|became|houses|holds|stands|sits|serves|opened|[a-z]+ed|[a-z]+s)\\b";
export const FRAGMENT = new RegExp(
  `^(?:Is|Was|Has|Had|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Features|Brings|Traces|Specializes|Home to|Part of|Lies|Sparkles|Rises|Stood)\\b|^(?:Opened|Founded|Designed|Completed|Named|Located|Built)\\b(?![^.]*?${SUBJECT_VERB})`,
  'u'
);
// A full sentence ends in . ! or ?, inside a closing quote or not:
// 'takes its name from "snowy mountain."'.
export const END = /[.!?]["'”’]?$/;

/** The content rules a fact, summary, tip or tagline breaks. */
export function problems(s) {
  const n = withoutNames(s);
  const opinion = OPINION.test(n) || ROMANCE.test(n) || CLASSIC.test(n) || GRAND.test(n) || LEANING.test(n);
  const ranking = RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
  const p = s.replace(PRICE_NAMES, '');
  const price = PRICE.test(p) || RAND.test(p) || freeIn(p);
  return [
    opinion && 'opinion',
    ranking && 'ranking',
    price && 'price',
    (HOURS.test(s) || MEALS.test(s) || SCHEDULE.test(s) || TIMING.test(s)) && 'hours',
    (RATING.test(s) || TITLE.test(s)) && 'rating',
    ADDRESS.some((r) => r.test(s)) && 'address',
    (CHAIN.test(s) || CHAIN_MORE.some((r) => r.test(s)) || SELF_PART.test(s) || GROUP.test(s)) && 'chain',
    FUTURE.test(s) && 'future',
    REVIEW.some((r) => r.test(s)) && 'review',
    STAFF.some((r) => r.test(s)) && 'staff',
    DASH.test(s) && 'dash',
  ].filter(Boolean);
}

/** The stand-alone checks a fact breaks: dangling, here, also, fragment, end. */
export function standAlone(text) {
  return [
    DANGLING.test(text) && 'dangling',
    HERE.test(text) && 'here',
    ALSO.test(text.replace(ALSO_OK, '')) && 'also',
    FRAGMENT.test(text) && 'fragment',
    !END.test(text) && 'end',
  ].filter(Boolean);
}

/**
 * Every rule a line breaks. kind 'fact' adds the stand-alone checks;
 * 'summary' and 'tip' add dangling; 'tagline' is content rules only.
 */
export function checkText(text, kind = 'fact') {
  const r = problems(text);
  if (kind === 'fact') return [...r, ...standAlone(text)];
  if (kind !== 'tagline' && DANGLING.test(text)) r.push('dangling');
  return r;
}

/**
 * Every broken rule on a landmark's facts, summary and tip, including the
 * fact bullets' own isCleanFact, as "id kind [rules]: text" lines.
 */
export function checkPlace(l) {
  const lines = [...(l.facts || []).map((f) => ['fact', f]), ['summary', l.summary], ['tip', l.tip]];
  const bad = [];
  for (const [kind, text] of lines) {
    if (!text) continue;
    const r = checkText(text, kind);
    if (!isCleanFact(text)) r.push('isCleanFact');
    if (r.length) bad.push(`${l.id} ${kind} [${r.join(',')}]: ${text}`);
  }
  return bad;
}
