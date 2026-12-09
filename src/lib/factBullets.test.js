import { describe, it, expect } from 'vitest';
import { factBullets, isCleanFact } from './factBullets';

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
