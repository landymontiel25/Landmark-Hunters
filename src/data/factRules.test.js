import { describe, expect, it } from 'vitest';
import { checkPlace, checkText, problems, standAlone } from './factRules.js';

// The shared fact rules (src/data/factRules.js). Every case is a real line
// from a city's data, taken from the cross-city audit (2026-12-09): lines
// the old per-city rules flagged by mistake must pass, and the lines they
// were meant to catch must still fail.
const has = (text, rule, kind = 'fact') => checkText(text, kind).includes(rule);

describe('fact rules: bug fixes', () => {
  it('reads "Alcázar" as a name, not the ZAR currency, and still catches rands', () => {
    for (const f of [
      'The Royal Palace of Madrid was built between 1738 and 1755 after a fire destroyed the old Alcázar in 1734.',
      'The Royal Palace of Madrid stands on the site of the old Alcázar, built over a 9th-century Muslim-era fortress.',
      'A passageway once linked the Real Monasterio de la Encarnación to the royal Alcázar, letting the monarchs enter its church directly.',
    ])
      expect(problems(f), f).toEqual([]);
    for (const f of ['Entry is R50 for adults.', 'Entry is 200 ZAR.', 'Entry is ten rands.']) expect(problems(f), f).toContain('price');
  });

  it('keeps "-free" foods, "free land", "free-press" and "to free" but catches free as a cost', () => {
    for (const f of [
      'Offers a dedicated gluten-free menu.',
      'Its white pizza is made with mozzarella, ricotta and homemade nut-free pesto.',
      'Offers pickup as well as delivery, including a contact-free delivery option.',
      'Redesigned as a car-free promenade by architect Morris Lapidus in 1960.',
      'Spans about 750 acres in a cageless, free-range style.',
      'Tuttle gave Henry Flagler free land for a hotel and railroad station.',
      'His campaign to free New Granada included the Battle of Boyaca in 1819.',
      'Dan Paul won the Supreme Court free-press case Miami Herald Publishing Co. v. Tornillo.',
      "The butterflies it overlooks fly free in Fairchild's 25,000-square-foot Clinton Family Conservatory.",
    ])
      expect(problems(f), f).not.toContain('price');
    for (const f of [
      'Children 13 and under are free, and the audio tour is narrated by co-founder Ket.',
      "FIU's free art museum, with Latin American and Caribbean contemporary art, printmaking and pre-Columbian objects.",
      'A neighborhood tavern in a 1920s Florida cottage with free live music most nights.',
    ])
      expect(problems(f), f).toContain('price');
  });

  it('accepts a period inside a closing quote as the end of a sentence', () => {
    for (const f of [
      'Yuki Yama Sushi takes its name from the Japanese for "snowy mountain."',
      "Yuki Yama Sushi takes its name from the Japanese for 'snowy mountain.'",
      'Yuki Yama Sushi takes its name from the Japanese for “snowy mountain.”',
      'Madrid\'s Edificio Carrión is also known as the Edificio Capitol.',
    ])
      expect(has(f, 'end'), f).toBe(false);
    for (const f of ['Spans about 750 acres in a cageless, free-range style', 'Yuki Yama Sushi takes its name from the Japanese for "snowy mountain"'])
      expect(has(f, 'end'), f).toBe(true);
  });

  it('reads "grand opening", the World Baseball Classic and menu "classic" as plain, but not praise', () => {
    for (const f of [
      'Held its grand opening on December 15, 2022.',
      'Also hosts the World Baseball Classic and concerts',
      'Classic French dishes include Quiche Lorraine, Steak Frites and Croque Monsieur.',
      'Bar Cock serves classic cocktails.',
      'Café Central serves classic cocktails, wines and homemade desserts during its jazz concerts.',
      'The shop sells its own cigar lines, including the 310 Classic Series, DUO Series and Untouchable Gold Label.',
    ])
      expect(problems(f), f).not.toContain('opinion');
    for (const f of [
      'A waterfront restaurant on the causeway with a classic Miami skyline view.',
      'Order the classic Cubano, and get there before the lunch rush.',
      'A grand Mediterranean-style mansion on Ocean Drive once owned by designer Gianni Versace, now run as a boutique hotel and restaurant.',
    ])
      expect(problems(f), f).toContain('opinion');
  });

  it('reads the Romantic period as art history, not opinion', () => {
    for (const f of [
      'Museo del Romanticismo displays items connected with the Romantic writer Mariano José de Larra.',
      'El Capricho in Madrid is a historic garden of the Romantic period, with works carried out from 1785.',
      'Architect Emilio Alemagna designed Sempione Park, built between 1888 and 1894 on the romantic model of English parks.',
    ])
      expect(problems(f), f).toEqual([]);
  });

  it('reads Circo Price and Thomas Price as names, and a ticket window as a counter', () => {
    for (const f of [
      'Teatro Circo Price revives the Circo Price, founded in Madrid in 1853 by equestrian performer Thomas Price.',
      'Teatro Circo Price is owned and run by the city of Madrid.',
      'The ring at Teatro Circo Price can be widened from 13 to 21 meters in diameter.',
      'At Casa Labra, tapas are ordered at a separate ticket-window counter while drinks are served at the bar.',
    ])
      expect(problems(f), f).toEqual([]);
    expect(problems('A contemporary art museum in the Design District known for cutting-edge exhibitions and free general admission.')).toContain('price');
  });

  it('keeps "also known as", "also called" and The Sun Also Rises, but not a leaning "also"', () => {
    for (const f of [
      'La Latina occupies much of Madrid\'s historic center, also known as the Madrid de los Austrias.',
      "Madrid's Barrio de las Letras is also called the Barrio de los Literatos and the Barrio de las Musas.",
      "Sobrino de Botín and its roast suckling pig are mentioned in the closing pages of Hemingway's The Sun Also Rises.",
      'Casa Lucio serves egg dishes, including huevos rotos, also called huevos estrellados.',
    ])
      expect(checkText(f), f).toEqual([]);
    for (const f of [
      'Maison Glacée also sells bambas, sweet buns filled with cream or artisan ice cream.',
      'Teatro Kapital also works as a concert venue and hosted a date of Loreen\'s tour in 2012.',
      'Estadio Alfredo Di Stéfano is also the home ground of Real Madrid\'s women\'s team, Real Madrid Femenino.',
    ])
      expect(has(f, 'also'), f).toBe(true);
    // A sentence that opens "Also known as" still names nothing.
    expect(has('Also known as Claughton Island.', 'dangling')).toBe(true);
  });

  it('reads "under the will of" as a noun, not a plan', () => {
    expect(problems('The Museo Sorolla opened in 1932 under the will of Clotilde, the widow of painter Joaquín Sorolla.')).toEqual([]);
    for (const f of ['Through its Fresh Catch program, the kitchen will cook fish that guests bring in.', 'Visitors will find bike racks and parking at the park.'])
      expect(problems(f), f).toContain('future');
  });

  it('keeps a historic "led by", and catches staffing lines', () => {
    for (const f of [
      'A 21 year restoration of The Last Supper led by Pinin Brambilla Barcilon ended in 1999.',
      "Fondazione Prada's Milan venue was conceived by the architecture firm OMA, led by Rem Koolhaas.",
      'The preservation movement was led by activist Barbara Baer Capitman.',
      'Before Twisted Fern, Adam Ross spent 10 years as head chef at Bistro 412 on Main Street.',
    ])
      expect(problems(f), f).not.toContain('staff');
    for (const f of [
      'Twisted Fern serves New American cuisine and is led by Chef and Owner Adam Ross.',
      "The Nelson Cottage's kitchen has been led by Chef de Cuisine Julia Sorroche for the past three years.",
      "KANEO's culinary team is led by Executive Chef Maja Atanasova.",
      "Courchevel Bistro's executive chef is Clement Gelas.",
      'The Hirsch wine program is led by Wine Director Natalie Hamilton.',
      'Omakase-inspired tasting menu led by chef Phillip Frankland Lee.',
    ])
      expect(problems(f), f).toContain('staff');
  });

  it('keeps "run by the University" as an owner fact, and catches chain lines', () => {
    for (const f of ['A botanical garden behind Palazzo Brera, established in 1774 and run by the University of Milan.', 'Run by University of Miami'])
      expect(problems(f), f).not.toContain('chain');
    for (const f of [
      'Big Dipper also has a location in Salt Lake City.',
      'Freshies Lobster Co. also has locations in Salt Lake City and Boise, Idaho.',
      "Bartolo's is owned by Alex and Rhea Bartolo, who also run locations in Sugar House and at Station Park in Farmington.",
      "Five5eeds owner Ian Pope also owns Matilda, located next door, and Tilly's Charcoal Chicken.",
    ])
      expect(problems(f), f).toContain('chain');
  });

  it('keeps a participle that opens before a named subject, but not a bare fragment', () => {
    expect(has("Built in the Fascist era, the Arengario on Piazza del Duomo now houses Milan's museum of 20th century art.", 'fragment')).toBe(false);
    expect(has('Opened in 1904.', 'fragment')).toBe(true);
    expect(has('Is run by the city of Madrid.', 'fragment')).toBe(true);
  });
});

describe('fact rules: names with opinion words', () => {
  it('reads a capitalized word inside a sentence as a name, not praise', () => {
    for (const f of [
      "Nathan's Famous serves hot dogs on Coney Island.",
      'Grand Central Terminal opened in 1913.',
      'Wally Amos founded Famous Amos in Los Angeles in 1975.',
      'The motel later became a Best Western hotel.',
      'Monza has hosted the Italian Grand Prix since 1922.',
      'The stadium was built for a Major League Baseball team.',
    ])
      expect(problems(f), f).not.toContain('opinion');
  });

  it('still catches lowercase opinion words and a capitalized one opening a sentence', () => {
    for (const f of [
      'The famous diner on Main Street opened in 1952.',
      'The terrace has the best view of the bay.',
      'Famous for its pastries, the bakery opened in 1920.',
      'Best known as a jazz club, the bar opened in 1949.',
      'The bakery opened in 1920. Famous for its pastries, it draws a line.',
    ])
      expect(problems(f), f).toContain('opinion');
  });

  it('keeps praise titles out, even capitalized', () => {
    for (const f of [
      "Named America's Best Rose Garden in 2010 by All-America Rose Selections",
      'Nicknamed "The World’s Most Famous Arena"',
      'Its cheesecake was named Best Cheesecake in Madrid in 2025',
    ])
      expect(problems(f), f).toContain('rating');
  });
});

describe('fact rules: street abbreviations, numbered locations, meal times', () => {
  it('catches abbreviated and US street addresses, but not a street named without a number', () => {
    for (const f of [
      'Tupelo opened on Historic Main Street in 2015 and later moved to 1500 Kearns Blvd.',
      "Ruth's Chris Steak House in Park City is located in the lobby of the Hotel Park City at 2001 Park Avenue.",
      "Sammy's Bistro was opened in January 2011 at 1890 Bonanza Drive by Sam Harris, who has lived in Park City since he was four.",
      'The shop sits at 227 Main St in Park City.',
      'The cafe is at 1890 Bonanza Dr.',
      'The office moved to 6699 N Landmark Ave.',
      'The lodge sits at 2100 Frostwood Drive.',
      'The trailhead is at 9000 Ranch Way.',
    ])
      expect(problems(f), f).toContain('address');
    for (const f of [
      'Tupelo opened on Historic Main Street in 2015 and later moved to Kearns Boulevard.',
      'A New American restaurant with Southern roots on Kearns Boulevard.',
      'Big Dipper sits on the Star Hotel property on Main Street, which began as a small cottage in 1889.',
      'Construction of Madrid\'s Plaza Mayor began in 1617 under King Philip III and was completed in 1619.',
    ])
      expect(problems(f), f).not.toContain('address');
  });

  it('catches numbered locations as chain lines', () => {
    for (const f of [
      'Vessel Kitchen opened its Kimball Junction location in the summer of 2016 and opened its ninth Utah location, in Orem, in 2025.',
      'Baan Thai has a second location at the Traverse Mountain Outlets in Lehi.',
      "Hearth and Hill opened a second location in Salt Lake City's Sugar House neighborhood in 2025.",
      'It is the third South Florida location of Café Bastille.',
      'The chain opened its 12th location in 2024.',
    ])
      expect(problems(f), f).toContain('chain');
    expect(problems('Vessel Kitchen was founded in Park City in 2016.')).toEqual([]);
  });

  it('catches meal times, but not a dish named for a meal', () => {
    for (const f of [
      'A breakfast and lunch eatery on Prospector Avenue.',
      'Saltbox is an eatery and catering kitchen that serves breakfast and lunch.',
      "Bartolo's serves breakfast, brunch, lunch and dinner, with house-made pasta and freshly baked focaccia.",
      'The diner serves breakfast, lunch and dinner.',
      'The bistro is open for lunch and dinner.',
      'A breakfast spot on Main Street.',
    ])
      expect(problems(f), f).toContain('hours');
    for (const f of [
      'An eatery and catering kitchen on Prospector Avenue.',
      'The menu includes breakfast burritos and green chile.',
      'Saltbox is an eatery and catering kitchen.',
    ])
      expect(problems(f), f).toEqual([]);
  });
});

describe('fact rules: what they catch', () => {
  it('catches yearly events, brunch, ratings and awards', () => {
    expect(problems('The Plaza Mayor in Madrid hosts an annual Christmas market.')).toContain('hours');
    expect(problems('The Plaza Mayor in Madrid hosts a Christmas market.')).toEqual([]);
    expect(problems('A Brazilian-American breakfast and brunch cafe at the Town Lift.')).toContain('hours');
    expect(problems('Vessel Kitchen is a fast casual restaurant that cooks its menu from scratch and sources local ingredients each season when possible.')).toContain('hours');
    expect(problems('Matilda was named MICHELIN Recommended in the inaugural 2026 MICHELIN Guide American Southwest.')).toContain('rating');
    expect(problems('Tupelo chef Matt Harris was a 2025 James Beard Awards semifinalist.')).toContain('rating');
  });

  it('checks summaries for dangling openers only, and taglines for content only', () => {
    expect(checkText('Its gilded red interior takes inspiration from the opera houses of Europe and Old Hollywood.', 'summary')).toEqual(['dangling']);
    expect(checkText('An Italian kitchen in Kimball Junction', 'summary')).toEqual([]);
    expect(checkText('It is here', 'tagline')).toEqual([]);
  });

  it('lists every broken line on a place', () => {
    const l = {
      id: 'x',
      summary: 'A Brazilian-American breakfast and brunch cafe at the Town Lift.',
      facts: ['Big Dipper also has a location in Salt Lake City.', 'The Bridge Cafe & Grill serves American food with a Brazilian flair.'],
    };
    expect(checkPlace(l)).toEqual([
      'x fact [chain,also]: Big Dipper also has a location in Salt Lake City.',
      expect.stringMatching(/^x summary \[hours.*\]: A Brazilian-American breakfast/),
    ]);
  });
});

// Review (2026-12-09): an adversarial set against the shared rules, so the
// fixes above don't let through what the old per-city rules caught.
describe('fact rules: review set', () => {
  const all = (s) => [...problems(s), ...standAlone(s)];

  it('fails every line that breaks a rule', () => {
    for (const f of [
      'Joe Bloggs runs a TikTok-famous bakery on the square.',
      'The bar serves an Instagram-famous cocktail.',
      'Romantic views over the Seine draw couples at dusk.',
      'The museum switched to free entry in 2019.',
      'The gallery offers free-entry days for students.',
      'Entry to the garden is free-of-charge.',
      'The hotel occupies 12 and 14 Bree Street.',
      'The deli moved from 108 Shortmarket Street in 2015.',
      'The kitchen, led by owner Adam Ross, serves Utah trout.',
      'Opened in 1904 in Madrid, Spain.',
      'Located on Calle Mayor, Madrid.',
      'The bar pours the city\'s Best margarita.',
      'Café X serves the Finest croissants in town.',
      'The restaurant will open a patio in 2027.',
      'Matilda is a famous bakery.',
      'Famous for its pastries, the shop opened in 1890.',
      'Tickets cost R50 at the gate.',
      'The Alcázar charges 10 euros for entry.',
      'The site was voted Most Romantic Spot in Spain.',
      'The bar opens at 5 pm on weekdays.',
      'Head chef Ana Ruiz runs the kitchen.',
      'Riverhorse also runs a location in Salt Lake City.',
      'Its sister restaurant is Matilda.',
      'The gelateria is a classic of the Brera district.',
      'It was built in 1650.',
    ])
      expect(all(f), f).not.toEqual([]);
  });

  it('passes every plain line', () => {
    for (const f of [
      'The Alcázar of Toledo was rebuilt after 1936.',
      'The bakery makes gluten-free bread.',
      'The bar serves classic cocktails.',
      'Circo Price opened in 1880 under Thomas Price.',
      'The Teatro Real hosted a grand opening in 1850.',
      'Nathan\'s Famous opened its first stand in 1916.',
      'The palace opened under the will of Clotilde.',
      'The Last Supper restoration was led by Pinin Brambilla Barcilon.',
      'The garden is run by the University of Milan.',
      'Built in the Fascist era, the Arengario now holds the Museo del Novecento.',
      'The bridge is also known as the Iron Bridge.',
      'The name means "snowy mountain."',
      'The station opened on Calle Mayor in 1906.',
      'Kearns Blvd was paved in 1985.',
      'The hall covers 14,000 square metres.',
      'Mardi Gras floats were built in the shed.',
      'The Romantic period shaped the garden.',
    ])
      expect(all(f), f).toEqual([]);
  });
});

describe('fact rules: Park City lines the review caught', () => {
  it('catches sister locations, parent companies, shared creators, partners, owners and state firsts', () => {
    for (const [f, rule] of [
      ['Kuchu Shabu has a sister location in the Sugar House neighborhood of Salt Lake City.', 'chain'],
      ["Sammy's Bistro has a sister location, Sammy's Express, in Kimball Junction.", 'chain'],
      ['Grappa is part of Bill White Enterprises, which runs several restaurants, a bakery and a farm.', 'chain'],
      ['Saltbox comes from the same creators as Riverhorse on Main.', 'chain'],
      ['Matilda was created by the team behind Five5eeds.', 'chain'],
      ['The cafe was opened by the people behind Riverhorse on Main.', 'chain'],
      ["Fletcher's chef Scott Boberek is a partner in the restaurant.", 'staff'],
      ['Tupelo is a farm-to-table restaurant from Chef and Owner Matthew Harris.', 'staff'],
      [
        'The Nelson Cottage is run by High West, which was founded in 2009 by Jane and David Perkins as the first legal distillery in Utah since 1870.',
        'ranking',
      ],
    ])
      expect(problems(f), f).toContain(rule);
    for (const f of ['Tupelo is a farm-to-table restaurant.', 'The Nelson Cottage is run by High West, which was founded in 2009 by Jane and David Perkins.'])
      expect(problems(f), f).toEqual([]);
  });
});
