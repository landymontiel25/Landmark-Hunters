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

describe('fact rules: Philly lines the review caught', () => {
  it('catches parent-group, other-shop and same-family lines, but keeps a plain "part of"', () => {
    for (const f of [
      'El Limon is part of El Limon Taqueria, with other shops in Ambler and Malvern.',
      'El Limon is part of El Limon Taqueria, which operates shops in Ambler, Ardmore and Conshohocken.',
      'Regal UA Main Street Theatre is part of Regal, a circuit of 393 theatres in 41 states as of November 2025.',
      'Museum of Illusions Philadelphia is part of the global Museum of Illusions group.',
      'Gryphon Coffee Co runs cafes in Philadelphia and West Chester.',
      'The group runs locations in West Chester, Norristown and Royersford.',
      "Same family runs Sam's Boardwalk Style Pizzas & Dairy Bar in Drexel Hill.",
      'Kung Fu Tea is part of Kung Fu Tea, founded in Queens, New York in 2010.',
      "Nudy's Cafe is part of Nudy's Cafes, a family-owned business founded in Devon in 1979.",
      'The cafe is run by a local hospitality group.',
    ])
      expect(problems(f), f).toContain('chain');
    for (const f of [
      'City bought it from Burd\'s heirs in 1869, making it part of Fairmount Park.',
      'The building is part of the National Historic Landmark district.',
      'Austin Memorial Park is part of the Lower Merion Township park system.',
      "Elfreth's Alley is part of the Elfreth's Alley Historic District.",
      'Began when Montessori educator Portia Sperr gathered a group of families to create a hands-on museum.',
      'East Falls Farmers Market hosts farmers, musicians and community groups.',
      'Bonnie\'s Capistrano Bar has been run by the same family for more than 50 years.',
    ])
      expect(problems(f), f).not.toContain('chain');
  });

  it('catches lines that open on Her, His, Their or The group', () => {
    for (const f of ['Her husband, Ralph J. Roberts, founded Comcast.', 'His work features dream-like landscapes.', 'Their son Nelson now runs the diner.', 'The group runs locations in Ardmore.'])
      expect(has(f, 'dangling'), f).toBe(true);
    for (const f of ["Mary Wood's house was converted into a borough community center.", 'The Groupe Speciale building opened in 1920.'])
      expect(has(f, 'dangling'), f).toBe(false);
  });

  it('catches chef and owner lines, but keeps a founding by a chef and a menu line', () => {
    for (const f of [
      'Spanish tapas restaurant from Chef Jose Garces.',
      'From chef Drew DiTomo and partners Colin McFadden, Marty West and Keith Shore.',
      'The Pot Luck Club is a restaurant by chef Luke Dale Roberts in Woodstock, Cape Town.',
      "The Grape Ape's internationally inspired menu is by Miami chef Giorgio Rapicavoli.",
      'Chef Volodymyr Hyvel co-owns it with his brother-in-law, Igor Hanushchak.',
      'Chef Partner at this location is Hugo Martinez.',
      'Led by a head chef who is an alumnus of the Auguste Escoffier School of Culinary Arts.',
      "MilkBoy began as a music studio above Zapf's Music; owners are Tommy Joyner and Jamie Lokoff.",
    ])
      expect(problems(f), f).toContain('staff');
    for (const f of [
      'Le Procope was opened in 1686 by Sicilian chef Francesco Procopio dei Coltelli.',
      'Pastelería El Riojano was founded on Calle Mayor in 1855 by pastry chef Dámaso de la Maza.',
      "The name was inspired by chef Jeremy Ford's daughter.",
      "Chef's specialties include kor moo yang and crab fried rice.",
    ])
      expect(problems(f), f).not.toContain('staff');
  });

  it('catches experience, recipe-inspired and underway lines, but keeps a design "inspired by"', () => {
    expect(problems('Menu blends global influences and seasonal ingredients, drawing on over 25 years of culinary experience.')).toContain('review');
    expect(problems("Maggiano's cooks Italian dishes inspired by Nonna's recipes.")).toContain('review');
    expect(problems('Conshohocken borough memorial park, with a borough plaza project underway.')).toContain('future');
    for (const f of ['The Palacio de Cristal in Madrid\'s Retiro Park was inspired by the Crystal Palace in London.', 'The Saxbys cafe gives students leadership experience and college credit.'])
      expect(problems(f), f).toEqual([]);
  });
});

describe('fact rules: ordinal street addresses and person owners', () => {
  it('catches a house number on an ordinal street, but not the street named alone', () => {
    for (const f of [
      'Reinforced concrete building with brick facing, at 421 North 7th Street in Callowhill.',
      'Vietnamese restaurant serving pho and banh mi at 6 East 1st Avenue in Conshohocken.',
      'The market is run by the Norris Square Neighborhood Project at 2217 N 2nd Street.',
      'Point Breeze Brewing is located at 1225 South 28th Street.',
    ])
      expect(problems(f), f).toContain('address');
    for (const f of ['The cafe sits on 1st Avenue in Conshohocken.', 'The plant opened on North 7th Street in 1916.'])
      expect(problems(f), f).not.toContain('address');
  });

  it('catches a person as owner or operator, but keeps institutions and past owners', () => {
    for (const f of [
      'La Scala is owned by Chandra de Silva.',
      'A Spanish takeout and specialty food store run by Gabriela Silva, who is from Madrid.',
      'Love Life Café is run by Veronica Menin and Diego Tosoni.',
      'Lil Greenhouse Grill is co-owned by Nicole Gates.',
      'Owned by Pete Fry.',
      'Owned and operated by the West Philadelphia Cultural Alliance.',
    ])
      expect(problems(f), f).toContain('staff');
    for (const f of [
      'Independence Hall is owned by the National Park Service.',
      'The pool is run by the city.',
      'Penn Museum is owned by University of Pennsylvania.',
      'Gypsy Wood Preserve is run by Natural Lands.',
      'Owned by the Fisher family until the city bought it in 1868.',
      'Strawberry Mansion was built as a summer home by Judge William Lewis.',
      'Managed by Evergreen Events as a producer-only market.',
      'Operated by Barnes and Noble.',
      'A Man Full of Trouble was owned by Colonel Blaithewaite Jones and John Wood, a clockmaker.',
    ])
      expect(problems(f), f).not.toContain('staff');
  });
});

describe('fact rules: owner and chain lines the re-review caught', () => {
  it('flags every current owner, family, restaurateur, sister and second-shop line', () => {
    for (const f of [
      'Casa Lupe is owned by Pete West.',
      'Casa Lupe is owned by Ana Park and her brother.',
      'Casa Lupe is owned by Ana Way.',
      'Casa Lupe is owned by Air Jordan Smith.',
      'Casa Lupe is owned by Chandra de Silva and Park City local John Smith.',
      'The bakery, owned by Ana Ruiz, sells conchas.',
      'Casa Lupe is owned by brothers Juan and Pedro Lopez.',
      'Casa Lupe is owned by Philadelphia native Ana Ruiz.',
      'Ana Ruiz owns Taqueria Lupe with her brother.',
      'Ana Ruiz has run Taqueria Lupe since 2010.',
      "Casa Lupe's owner, Ana Ruiz, grew up in Puebla.",
      'Casa Lupe has sister shops in Ambler and Media.',
      'Casa Lupe has a second shop in Fishtown.',
      'Casa Lupe is one of three Lupe shops in the city.',
      'Casa Lupe belongs to the Starr Restaurants portfolio.',
      'Casa Lupe is run by the Ruiz family.',
      'Kraftwork is owned by Fishtown Hospitality.',
      'Family-owned pizzeria with a brick oven.',
      'Hometown Barbecue is owned by restaurateur Billy Durney.',
      'Chef Oscar del Rivero leads the restaurant.',
      'Chef John Iatrellis, who helped open Claudie in Miami, now runs its kitchen.',
      'Versailles outlets at MIA are run by Global Miami, a joint venture of Global Concessions.',
      'Fairlawn Community Park is run by Miami Beach restaurateur Ana Ruiz.',
    ])
      expect(problems(f).some((r) => r === 'staff' || r === 'chain'), f).toBe(true);
  });

  it('keeps past owners, founders, organisations named in full and plain "part of" lines', () => {
    for (const f of [
      'The house was owned by the Fisher family until the city bought it in 1868.',
      'The mill was owned by John Smith until 1900.',
      'Le Procope was opened in 1686 by Sicilian chef Francesco Procopio dei Coltelli.',
      'Love City Brewing was founded by Melissa Walter.',
      'Ormiston Mansion became part of Fairmount Park in 1869.',
      'East Falls Farmers Market hosts farmers, musicians and community groups.',
      "The Palacio de Cristal in Madrid's Retiro Park was inspired by the Crystal Palace in London.",
      'The Rittenhouse Square market sits on 22nd Street.',
      'Delta Sky Club is run by Delta Air Lines.',
      'The Campo del Moro is managed by Patrimonio Nacional.',
      'Gypsy Wood Preserve is run by Natural Lands.',
      'The store is operated by Follett and sits on Stanford Drive.',
      'Edgar Allan Poe National Historic Site is run by National Park Service.',
      'Miami-Dade County owns the property, which operates as a public museum.',
      'Museo Lázaro Galdiano owns Saint John the Baptist in Meditation.',
      'Eastern State Penitentiary operated from 1829 until 1971 and now runs as a museum.',
      "Frost Science's volunteer program has run restoration projects at the preserve.",
    ])
      expect(problems(f), f).toEqual([]);
  });
});

describe('fact rules: owner and chain lines the third review caught', () => {
  it('flags still-run, since, couple-own, family-run, took-over, sibling and second-brand lines', () => {
    for (const f of [
      'Casa Lupe is still run by Ana Ruiz.',
      'Casa Lupe has been operated by Ana Ruiz since 2010.',
      'The bar, operated by Juan Lopez since 1998, pours local beer.',
      'Ana Ruiz and Juan Lopez own Casa Lupe.',
      'Ana Ruiz and her husband own Casa Lupe.',
      'The Ruiz family has operated Casa Lupe since 1972.',
      'A family-run Cuban restaurant serving Miami since 1977.',
      'Ana Ruiz runs the kitchen at Casa Lupe.',
      "After the founder died, his son took over and still runs the shop.",
      'Lee Kessler, a longtime regular, took over the bar in 2012.',
      'Casa Lupe is overseen by Ana Ruiz.',
      'Casa Lupe has been in the hands of the Ruiz family since 1972.',
      'Casa Lupe is the newest venture from Ana Ruiz.',
      'Proprietor Ana Ruiz greets every table.',
      'Casa Lupe opened in 2006 under owner Adam Meltzer.',
      'Dale Palomino, who started working there at 16, is the head chef.',
      'Concept chef Jorge Cabrera guides the menu.',
      'Casa Lupe is the sibling restaurant of Lupe Taqueria.',
      'Casa Lupe has a sister spot in Fishtown.',
      'Second taproom of Wissahickon Brewing Co., opened in Olde Kensington.',
      'Papi Steak was co-created with David Einhorn, and a second Papi Steak operates in Las Vegas.',
      'Nautical-themed tavern; the Rittenhouse location is the original.',
      'The Wayne location opened in 2000.',
      "Casa Lupe is the Ruiz family's second restaurant.",
      "El Rey de las Fritas is now run by the founders' children, Mercedes and Yamil Gonzalez.",
      'Casa Lupe is run by the chef, Ana Ruiz.',
      'Casa Lupe is run by the Gonzalez brothers Juan and Pedro.',
      'Casa Lupe is run by Miami-Dade County native Ana Ruiz.',
      'Casa Lupe is owned by Temple University graduate Ana Ruiz.',
      'The kiosk is run by National Park Service ranger Ana Ruiz.',
      'Casa Lupe is run by Miami.',
    ])
      expect(problems(f).some((r) => r === 'staff' || r === 'chain'), f).toBe(true);
  });

  it('keeps organisations, history and plain names', () => {
    for (const f of [
      'Owned by the Fisher family until the city bought it in 1868.',
      'The National Park Service took over the property in 1978 and reopened it to the public in 1980.',
      'AMC took over management in September 2016.',
      'Took over the space that was most recently Snap Custom Pizza.',
      'Gypsy Wood Preserve is run by Natural Lands since 1990.',
      'The store is operated by Follett and sits on Stanford Drive.',
      'The Alte Oper was destroyed in the Second World War in 1944.',
      'Second Bank of the United States was designed by William Strickland.',
      'The Red Bull Ring hosted a second Formula One race, the Styrian Grand Prix, in 2020 and 2021.',
      'Philadelphia City Hall was constructed from 1871 to 1901 in the French Second Empire style.',
      'Wagner Free Institute of Science opened its building in 1865.',
      'Eastern State Penitentiary operated from 1829 until 1971 and now runs as a museum.',
      'Veronica "Bonnie" Leone began running the bar in 1974.',
    ])
      expect(problems(f), f).toEqual([]);
  });
});

// Silicon Valley review (2026-12-09): a public body passes by the shape of
// its name ("City of ...", "... University", "... Services"), not a list.
describe('fact rules: public bodies by name shape', () => {
  it('keeps public bodies and institutions as owners', () => {
    for (const f of [
      'Lick Observatory is owned and operated by the University of California, and researchers from many campuses use its telescopes.',
      'The Susan and Phil Hammer Theatre Center in downtown San José is operated by San José State University.',
      "Lucy Evans Baylands Nature Interpretive Center is run by City of Palo Alto's Open Space, Parks and Golf Administration.",
      'Palo Alto Art Center is run by City of Palo Alto.',
      'California Theatre is run by Team San Jose.',
      'Montgomery Theater is run by Team San Jose.',
      'San Jose Center for the Performing Arts is run by Team San Jose.',
      'San Jose Civic is run by Team San Jose.',
      'Bedwell Bayfront Park is run by Menlo Park.',
      'Byxbee Park is run by City of Palo Alto.',
      'Corn Palace Park is run by City of Sunnyvale.',
      'Parque de los Pobladores is run by San José Parks, Recreation and Neighborhood Services.',
      'Redwood Grove Nature Preserve is run by City of Los Altos.',
      'Santa Clara County owns Sunnyvale Baylands Park, and the City of Sunnyvale manages it.',
      'NASA Ames Research Center is run by NASA.',
      'Mission Santa Clara de Asís is run by the Jesuits.',
      'The mission is run by the Franciscans.',
      'The abbey is run by the Benedictines.',
      'The ballpark is owned by the Giants.',
      'The arena is operated by the Sharks.',
      'The villa is owned by the FAI and used as a filming location for Star Wars and Casino Royale.',
    ])
      expect(problems(f), f).toEqual([]);
  });

  it('still flags a person as owner', () => {
    for (const f of [
      'Casa Lupe is owned by Ana Ruiz.',
      'Casa Lupe is owned by University of Miami graduate Ana Ruiz.',
      'Casa Lupe is run by Joe Smith.',
      'Casa Lupe is owned and operated by Ana Ruiz.',
      'Casa Lupe is owned and operated by the Ruiz family.',
      'Casa Lupe is owned by Ana Ruiz and Temple University.',
      'Casa Lupe is run by Temple University and Joe Smith.',
      'Casa Lupe is owned by University of California Professor Ana Ruiz.',
      'Casa Lupe is run by City of San Jose Councilmember Ana Ruiz.',
      'Casa Lupe is run by Joe Smith of Santa Clara County.',
      'Casa Lupe is owned by Ana Ruiz of Stanford University.',
      "Casa Lupe is run by City of Palo Alto's Ana Ruiz.",
      'Casa Lupe is owned and operated by Joe Smith of Santa Clara County.',
      'Casa Lupe is run by City of Sunnyvale Mayor Ruiz.',
      'Casa Lupe is owned by the Smiths and the City of Palo Alto.',
      'Casa Lupe is owned by the City of Palo Alto and Ana Ruiz.',
      'Casa Lupe is owned by the City of Palo Alto and the Smiths.',
      'Casa Lupe is run by Ana Ruiz, Stanford University.',
      'Casa Lupe is owned and operated by Ana Ruiz, Stanford University.',
      'The cafe is run by Ana Ruiz, Santa Clara County.',
      'Hidden Villa is run by Joe Smith, Executive Director, Hidden Villa Foundation.',
      'The center is managed by Ana Ruiz, Director, Palo Alto Community Services.',
      'Casa Lupe is run by Ruiz Family Trust.',
      'Casa Lupe is run by Ana Ruiz Foundation.',
    ])
      expect(problems(f), f).toContain('staff');
  });
});

describe('fact rules: lines the fourth review caught', () => {
  it('flags the reworded chain, operator and ranking lines', () => {
    for (const [f, rule] of [
      ['Run independently by Brogue Hydroponics as a partner market of The Food Trust.', 'chain'],
      ['Airport stall of Versailles, founded by Felipe Valls Sr. in 1971.', 'chain'],
      ['Antique pendant lights from the original shop hang inside.', 'chain'],
      ['Casa Lupe moved into the original space on Main Street.', 'chain'],
      ['Bë Bakery opened its first bakery there in 2018.', 'chain'],
      ["Joey's was opened in 2008 as the first restaurant in the Wynwood arts district.", 'chain'],
      ['Casa Lupe has a sister shop in Media.', 'chain'],
      ["Casa Lupe is the Ruiz family's third taqueria.", 'chain'],
      ['Ana Ruiz also runs Taqueria Lupe.', 'chain'],
      ['The founder opened it in 1950, and his son still runs it.', 'chain'],
      ['Casa Lupe is part of a growing restaurant empire.', 'chain'],
      ['Edgar Allan Poe National Historic Site is the sole surviving Philadelphia house where Poe lived.', 'ranking'],
      ["Only intact building remaining from the valley's industrial era.", 'ranking'],
    ])
      expect(problems(f), f).toContain(rule);
  });

  it('keeps names and plain history', () => {
    for (const f of [
      'Philadelphia City Hall was built in the French Second Empire style.',
      'The Empire State Building opened in 1931.',
      'The main Sedgeley mansion, designed by Latrobe, was demolished.',
      'The Food Trust lists Fitler Square Farmers Market as a partner market.',
      "Pat's King of Steaks opened a restaurant by 1940 on the same spot as its original stand.",
    ])
      expect(problems(f), f).toEqual([]);
  });
});

describe('fact rules: final verification', () => {
  it('flags a "the first ... in <Place>" ranking', () => {
    for (const f of [
      'Fay Fay Music opened in 2005 as the first Chinese music studio in Philadelphia Chinatown.',
      "Joey's opened in 2008 as the first restaurant in the Wynwood arts district.",
      'It became the first public library in America.',
    ])
      expect(problems(f), f).toContain('ranking');
  });

  it('keeps historic sequences, empires, routes, market halls, institutions and nonprofits', () => {
    for (const f of [
      'Congress met in the second Carpenters\' Hall building after 1774.',
      'The congregation moved to the second Christ Church building in 1727.',
      'Gibraltar was held by the British empire from 1713.',
      'The Schuylkill River Trail also runs past the Water Works.',
      'Wissahickon Creek still runs through the gorge below the bridge.',
      'Reading Terminal opened its first market hall in 1893.',
      'The building was the original space of the Academy of Natural Sciences.',
      'The trolley line is run by SEPTA.',
      'The bookshop is run by a nonprofit.',
    ])
      expect(problems(f), f).toEqual([]);
  });
});

describe('fact rules: firsts and rankings the last review caught', () => {
  it('flags possessive firsts, "the area\'s first", "first ... on <Street>" and smallest', () => {
    for (const f of [
      "Grails opened in 2019 as Wynwood's first sports bar.",
      "Combined brewery and winery, billed as the area's first, in a repurposed firehouse.",
      "The Schuylkill Center was founded in 1965 as Philadelphia's first environmental education center.",
      "The Tower Theater opened in 1928 as one of Upper Darby's first movie houses.",
      "Matheson and his son donated about 85 acres, creating the county's first public park.",
      'It was the first new park on the Miami River in nearly 20 years.',
      'At 0.02 acres, it is the smallest unit of the National Park System.',
    ])
      expect(problems(f), f).toContain('ranking');
  });

  it('keeps sequences and history', () => {
    for (const f of [
      "The first Continental Congress met in Carpenters' Hall in 1774.",
      'The first phase was completed in Philadelphia in 1915.',
      'The first meeting was held in Independence Hall.',
      "Miami International Airport's first terminal was designed by Delano & Aldrich of New York City.",
      "Rathskeller's first building was torn down in 2011.",
      'Roma Bakery first opened on Flagler Street before settling on SW 8th Street.',
    ])
      expect(problems(f), f).toEqual([]);
  });
});

describe('fact rules: possessive firsts only for venues', () => {
  it('flags a venue or business first and passes a person\'s or a service\'s first', () => {
    for (const f of ["The hall was the town's first public building.", "Grails opened as Wynwood's first sports bar."])
      expect(problems(f), f).toContain('ranking');
    for (const f of [
      "Benjamin Franklin's first printing press stood on Market Street.",
      "Grace Kelly's first home was in East Falls.",
      "Andrew Wyeth's first solo show opened in 1937.",
      "The church held its first service on Christmas Day in 1700.",
    ])
      expect(problems(f), f).toEqual([]);
  });
});
