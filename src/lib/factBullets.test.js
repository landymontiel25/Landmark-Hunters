import { describe, it, expect } from 'vitest';
import { factBullets, isCleanFact, bulletText, startsWithName } from './factBullets';

const FULL = {
  facts: [
    'The house was finished in 1916.',
    'It sits on Biscayne Bay.',
    'The gardens cover 10 acres.',
    'It became a museum in 1952.',
    'The estate has 34 decorated rooms.',
    'It was named a National Historic Landmark in 1994.',
  ],
};

describe('factBullets (owner, 2026-12-09)', () => {
  it('gives 5 bullets for a place with plenty of facts', () => {
    expect(factBullets(FULL, { min: 3, max: 5 })).toEqual(FULL.facts.slice(0, 5));
  });

  it('gives exactly the 2 facts a thin place has, never padding', () => {
    const thin = { facts: ['It opened in 1925.', 'It sits on the river.'] };
    expect(factBullets(thin, { min: 3, max: 5 })).toEqual(['It opened in 1925.', 'It sits on the river.']);
    expect(factBullets({})).toEqual([]);
    expect(factBullets(null)).toEqual([]);
  });

  it('skips facts that break the copy rules', () => {
    const bad = [
      'The most famous beach in town.',
      'An iconic must-see stop.',
      'A hidden gem for locals.',
      'The pier — built in 1920.',
      'The pier – built in 1920.',
      'Tickets cost $25.',
      'Address: 1 Main St',
      'Open daily from 9 to 5.',
      'Hours: 10 am to 6 pm.',
      "A local favorite since 1990.",
      'The best view of the bay.',
      'Open Sunday through Friday and closed on Saturdays.',
      'Closed on Mondays and most holidays.',
      'Holds a jazz night on Thursdays.',
      'Friday nights are salsa nights.',
      'Friday is House Party Friday with cover bands',
      "Sunday farmers' and antique markets are regular fixtures",
      'Hosts live flamenco on Friday and Saturday nights.',
      'Trivia runs every Tuesday.',
      'A market fills the plaza on the first Friday of each month.',
      'Fishing and parking cost extra.',
      'Entry costs less for students.',
      'There is a small parking fee.',
    ];
    for (const f of bad) expect(isCleanFact(f), f).toBe(false);
    const out = factBullets({ facts: [...bad, 'It was built in 1920.'] });
    expect(out).toEqual(['It was built in 1920.']);
    for (const f of ['Part of the TGI Fridays chain', 'Brews its own coffee.', 'Good Friday is marked with a procession.', 'Black Friday sales are held at the mall.', 'Pastas include Sunday Night Lasagna.', 'Sunday Night Lasagna is on the menu.'])
      expect(isCleanFact(f), f).toBe(true);
  });

  it('skips street addresses, brunch and weekly runs, chain and brand lines, guide sites and paid admission (review, 2026-12-09)', () => {
    const bad = [
      'Located at 285 Aragon Avenue',
      'The gallery sits at 442 Lincoln Road.',
      'Opened at 830 Brickell Plaza on May 29, 2025.',
      'The museum stands at 301 and 311 Washington Avenue in Miami Beach.',
      'Located at 1220 16th Street in South Beach.',
      "The museum's address is 980 MacArthur Causeway on Watson Island.",
      'Located on the second floor at 401 Biscayne Blvd in Bayside.',
      'Offers a plant-based Sunday brunch.',
      'Hosts a Saturday and Sunday bottomless brunch.',
      'Offers weekday breakfast and a patio.',
      'Local bands play on weekends.',
      'Hosts weekly open mic nights.',
      'The store hosts pop-ups every month.',
      'Hosts live music every day and night.',
      'Music venue hosting ticketed Friday night events.',
      "The chain's menu lists more than 250 items.",
      "Its gelato follows the brand's original recipe from 1969.",
      'The brand bills itself as Mexican street food.',
      'Brickell outpost of Felice, an Italian restaurant from New York.',
      'Downtown Miami branch of La Granja.',
      'Opened as a counter with sister company George Stone Crab.',
      'Run by franchisee Lizzeth Benvides.',
      'Its concept comes from V&E Restaurant Group.',
      'Created with Grove Bay Hospitality Group.',
      'Where CVI.CHE 105 began before growing to seven locations.',
      'Listed in the Michelin Guide.',
      'Named a Bib Gourmand in the 2026 MICHELIN Guide USA.',
      'Listed on Yelp as Los Jarritos.',
      'An award-winning cancer researcher.',
      'Paid admission',
      'Hosts ticketed concerts, so admission varies by event.',
      // Owner: no prices, free ones included (same as NYC).
      'Admission is free.',
      'Free admission on the first Sunday.',
      'Offers free general admission',
      'Free to visit, on Meridian Avenue in Miami Beach',
      'Weekend brunch features Cuban classics.',
      'Local bands play on weekends, and a pool table draws a crowd on weeknights.',
      'Opened as a Crazy Flamingo franchise in 1994.',
      'Run by franchisee Lizzeth Benvides.',
    ];
    for (const f of bad) expect(isCleanFact(f), f).toBe(false);
    const good = [
      'The museum is on Watson Island.',
      'Stands in Mary Brickell Park on Brickell Avenue.',
      'The Brickell Avenue bridge opened in 1929.',
      'In 1947 Rickenbacker Causeway opened to traffic.',
      'Covers about 515 acres in Hialeah.',
      'Its 2,150-square-foot gallery hosts up to seven exhibits.',
      'Hops across a chain of man-made islands in Biscayne Bay.',
      'Pastas include Sunday Night Lasagna.',
      'Gelato is made fresh daily.',
      'A public library branch named for Virrick was added in 2006.',
      'Opened in December 2015 on Bay Road in Sunset Harbour.',
      // Other cities (review, 2026-12-09): a number, a site name or a word
      // in a fact about something else.
      'The 1908 Astor Court buildings are Beaux-Arts landmarks.',
      'Its alumni, the PayPal Mafia, went on to found Tesla, LinkedIn, YouTube, Yelp and Palantir.',
      'Houses the Office of Undergraduate Admission.',
      'The Friends of Fairview Park formed in 2018 and removed the chain-link fencing.',
      'Started as a weekend hobby by friends Patrick Coyne and John Riley.',
      'Nate Wiley and the Crowd Pleasers played live music on weekends for decades.',
      'The Grateful Dead lived at 710 Ashbury Street in 1966 and 1967.',
      'The HP garage at 367 Addison Avenue is called the birthplace of Silicon Valley.',
      'Facebook has been headquartered at 1 Hacker Way since 2011.',
      'The address, 24 Willie Mays Plaza, also honors his number 24.',
      'The Eagles franchise has played here since 2003.',
      'The team joined the league as an expansion franchise in 1995.',
      'This downtown cafe at 240 North Miami Avenue opened in 2024.',
      'Filmed at several locations around the city.',
      // A height, not an address.
      'The pass stands at 9,717 feet on the Wasatch Crest.',
      'Stands at 3,089 meters above sea level',
    ];
    for (const f of good) expect(isCleanFact(f), f).toBe(true);
  });

  it('puts sourced facts first, keeps order within each group, and drops repeats', () => {
    const lm = {
      facts: ['A plain fact.', 'Sourced one.', 'Another plain fact.', 'Sourced two.', 'Sourced one.', 'a  plain fact.'],
      factSources: { 'Sourced one.': 'https://a.example', 'Sourced two.': 'https://b.example' },
    };
    expect(factBullets(lm)).toEqual(['Sourced one.', 'Sourced two.', 'A plain fact.', 'Another plain fact.']);
  });
});

// Owner, 2026-12-14: the name is the card's title, so a bullet doesn't open
// with it. Display only: the stored fact is unchanged.
describe('bulletText: the name is not the subject', () => {
  const BAGGS = { name: 'Bill Baggs Cape Florida State Park' };
  const JOES = { name: "Joe's Stone Crab" };
  const t = (fact, lm) => bulletText(fact, lm);

  it('drops the subject from Bill Baggs and Joe’s facts', () => {
    expect(t('Bill Baggs Cape Florida State Park covers about 400 acres at the southern end of Key Biscayne.', BAGGS)).toBe(
      'Covers about 400 acres at the southern end of Key Biscayne.'
    );
    expect(t('Bill Baggs Cape Florida State Park is named for Bill Baggs, editor of The Miami News from 1957 until his death in 1969.', BAGGS)).toBe(
      'Named for Bill Baggs, editor of The Miami News from 1957 until his death in 1969.'
    );
    expect(t('Bill Baggs Cape Florida State Park is home to the historic Cape Florida Lighthouse.', BAGGS)).toBe('Home to the historic Cape Florida Lighthouse.');
    expect(t("Joe's Stone Crab is located in the South of Fifth neighborhood.", JOES)).toBe('Located in the South of Fifth neighborhood.');
    // Curly apostrophe in the fact, straight in the name.
    expect(t('Joe’s Stone Crab is a seafood restaurant.', JOES)).toBe('A seafood restaurant.');
  });

  it('handles each lead: named, home, located, sits, past participles, is a/an/the, verbs', () => {
    const lm = { name: 'Vizcaya' };
    expect(t('Vizcaya is named after a Basque province.', lm)).toBe('Named after a Basque province.');
    expect(t('Vizcaya sits on Biscayne Bay.', lm)).toBe('Sits on Biscayne Bay.');
    expect(t('Vizcaya was built between 1914 and 1922.', lm)).toBe('Built between 1914 and 1922.');
    expect(t('Vizcaya was designed by F. Burrall Hoffman.', lm)).toBe('Designed by F. Burrall Hoffman.');
    expect(t('Vizcaya was founded as a winter home.', lm)).toBe('Founded as a winter home.');
    expect(t('Vizcaya is also known as the Deering Estate.', lm)).toBe('Also known as the Deering Estate.');
    expect(t('Vizcaya is an estate with formal gardens.', lm)).toBe('An estate with formal gardens.');
    expect(t('Vizcaya is the former winter home of James Deering.', lm)).toBe('The former winter home of James Deering.');
    expect(t('Vizcaya opened in 1916 on the bay.', lm)).toBe('Opened in 1916 on the bay.');
    expect(t('Vizcaya has 34 decorated rooms.', lm)).toBe('Has 34 decorated rooms.');
    expect(t('Vizcaya offers guided tours of the house.', lm)).toBe('Offers guided tours of the house.');
    expect(t('Vizcaya features a stone barge in the bay.', lm)).toBe('Features a stone barge in the bay.');
    // Past tense "was a" keeps its tense, so it becomes "It was".
    expect(t('Vizcaya was a private home until 1952.', lm)).toBe('It was a private home until 1952.');
    // A second verb joined by "and" keeps the subject as It.
    expect(t('Vizcaya was completed in 1922 and was named a landmark in 1994.', lm)).toBe('It was completed in 1922 and was named a landmark in 1994.');
    // "is" before anything else keeps the verb with "It".
    expect(t('Vizcaya is wheelchair accessible.', lm)).toBe('It is wheelchair accessible.');
  });

  it("turns a possessive into Its, and a part of the place into Its part", () => {
    const lm = { name: 'The Biltmore Hotel' };
    expect(t("The Biltmore Hotel's tower was modeled on the Giralda in Seville.", lm)).toBe('Its tower was modeled on the Giralda in Seville.');
    expect(t('Robben Island tours include a visit to the prison.', { name: 'Robben Island' })).toBe('Its tours include a visit to the prison.');
  });

  it('matches the name with or without a leading The, and without a trailing (suffix)', () => {
    expect(t('The Transamerica Pyramid stands on the site of the Montgomery Block.', { name: 'Transamerica Pyramid' })).toBe(
      'Stands on the site of the Montgomery Block.'
    );
    expect(t('Presidio holds the Walt Disney Family Museum.', { name: 'The Presidio' })).toBe('Holds the Walt Disney Family Museum.');
    expect(t('Milan Cathedral took nearly six centuries to complete.', { name: 'Milan Cathedral (Duomo di Milano)' })).toBe(
      'Took nearly six centuries to complete.'
    );
  });

  it('moves an appositive to the front, with it or they after it', () => {
    expect(t('Pier 39, developed by entrepreneur Warren Simmons, opened on October 4, 1978.', { name: 'Pier 39' })).toBe(
      'Developed by entrepreneur Warren Simmons, it opened on October 4, 1978.'
    );
    expect(t('The Twin Peaks, known as Eureka and Noe, rise to about 925 feet.', { name: 'Twin Peaks' })).toBe(
      'Known as Eureka and Noe, they rise to about 925 feet.'
    );
    expect(t("The Galleria d'Arte Moderna, or GAM, is a modern art museum in Milan.", { name: "Galleria d'Arte Moderna" })).toBe(
      'It (GAM) is a modern art museum in Milan.'
    );
    expect(
      t('The Quadrilatero della moda, literally fashion square, is a luxury shopping district in the center of Milan.', { name: 'Quadrilatero della Moda' })
    ).toBe('Literally fashion square, it is a luxury shopping district in the center of Milan.');
  });

  it('makes a noun-phrase appositive "It is ... and", keeping the main verb (coordinator, 2026-12-14)', () => {
    const cases = [
      [
        'Salesforce Park',
        "Salesforce Park, the transit center's rooftop park, includes an amphitheater, a restaurant and water features.",
        "It is the transit center's rooftop park and includes an amphitheater, a restaurant and water features.",
      ],
      ['MUDEC (Museo delle Culture)', 'MUDEC, the Museo delle Culture, stands on Via Tortona in Milan.', 'It is the Museo delle Culture and stands on Via Tortona in Milan.'],
      ['MUDEC (Museo delle Culture)', "MUDEC, Milan's Museo delle Culture, opened in 2015.", "It is Milan's Museo delle Culture and opened in 2015."],
      [
        'New Plymouth',
        'New Plymouth, the main settlement on Green Turtle Cay, was founded in the 18th century.',
        'It is the main settlement on Green Turtle Cay and was founded in the 18th century.',
      ],
      [
        'Kunstmuseum Bern',
        'The Kunstmuseum Bern, the museum of fine arts of Bern, was established in 1879.',
        'It is the museum of fine arts of Bern and was established in 1879.',
      ],
    ];
    for (const [name, fact, shown] of cases) expect(t(fact, { name })).toBe(shown);
  });

  it('uses They for a plural name when the verb shows it', () => {
    const lm = { name: 'Twelve Apostles' };
    expect(t('The Twelve Apostles lie on the Atlantic side of the range.', lm)).toBe('They lie on the Atlantic side of the range.');
    expect(t('The Twelve Apostles are known in Afrikaans as the Gewelberge.', lm)).toBe('Known in Afrikaans as the Gewelberge.');
  });

  it('leaves a fact alone when the name is not its subject', () => {
    const lm = { name: 'Vizcaya' };
    for (const f of [
      'James Deering built Vizcaya as a winter home.',
      'In 1952 Vizcaya became a museum.',
      'Vizcaya Village sits across the road.',
      'Vizcayan stone lines the paths.',
      'It sits on Biscayne Bay.',
    ])
      expect(t(f, lm)).toBe(f);
    expect(t('The Village Pub in Woodside opened in 2001.', { name: 'The Village Pub' })).toBe('The Village Pub in Woodside opened in 2001.');
    expect(t('A fact.', {})).toBe('A fact.');
  });

  it('never leaves a bullet under 3 words: It first, then the fact as written', () => {
    const lm = { name: "Ben's Pizza" };
    expect(t("Ben's Pizza serves pizza.", lm)).toBe('It serves pizza.');
    expect(t('Ben’s Pizza has Wi-Fi.', lm)).toBe('It has Wi-Fi.');
    expect(t("Ben's Pizza.", lm)).toBe("Ben's Pizza.");
    expect(t("Ben's Pizza closed.", lm)).toBe("Ben's Pizza closed.");
  });

  it('applies to factBullets, keeps sourced-first by the stored text, and never hides a fact', () => {
    const lm = {
      name: 'Bill Baggs Cape Florida State Park',
      facts: [
        'Bill Baggs Cape Florida State Park covers about 400 acres.',
        'Bill Baggs Cape Florida State Park is home to the Cape Florida Lighthouse.',
        // Shown on the stored text's merits: the rewrite only rewords.
        'Reading Terminal Market stands at 12th and Arch Streets.',
      ],
      factSources: { 'Bill Baggs Cape Florida State Park is home to the Cape Florida Lighthouse.': 'https://example.com' },
    };
    expect(factBullets(lm)).toEqual(['Home to the Cape Florida Lighthouse.', 'Covers about 400 acres.', 'Reading Terminal Market stands at 12th and Arch Streets.']);
    const rtm = { name: 'Reading Terminal Market', facts: ['Reading Terminal Market stands at 12th and Arch Streets.'] };
    expect(factBullets(rtm)).toEqual(['Stands at 12th and Arch Streets.']);
    for (const b of factBullets(lm)) expect(startsWithName(b, lm.name)).toBe(false);
  });

  it('startsWithName spots the name as subject only', () => {
    expect(startsWithName('Vizcaya opened in 1916.', 'Vizcaya')).toBe(true);
    expect(startsWithName("Vizcaya's gardens", 'Vizcaya')).toBe(true);
    expect(startsWithName('The Vizcaya estate is huge.', 'Vizcaya')).toBe(false);
    expect(startsWithName('Opened in 1916.', 'Vizcaya')).toBe(false);
  });
});
