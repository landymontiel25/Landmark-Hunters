// Major airports (owner, 2026-12-25): the airports a traveler would
// actually land at for each city, state and region in the app, added
// 2026-12-26. One entry per airport, in its home region, even when it also
// serves a neighboring region (servesRegions): landmark ids are looked up
// by id alone for check-ins, so a shared airport cannot live twice.
// Miami International, Milan Malpensa, Leonard M. Thompson and Frankfurt
// Airport already existed in their region files or place packs and are not
// repeated here. Full list, scope and sources: docs/airports.md.
//
// Coordinates are the OpenStreetMap aerodrome point Nominatim returned for
// the researched airport name and place (osmUrl on each entry, query and
// returned display name in docs/airports.md). No coordinate was typed by
// hand. Facts cite the page that states them (factSources). Photos are
// Wikimedia Commons files, credited in src/data/imageCredits.js.
// Check-in and points work like every other landmark: categories
// ['airports'], a wide checkInRadiusMeters for a big airfield (the server
// caps verified presence at 1000 m, src/lib/presence.js), and the usual
// 100, then 20, then 10 points per paid visit (src/lib/checkinPoints.js).
export const AIRPORT_LANDMARKS = [
  {
    "id": "fort-lauderdale-hollywood-international-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "Fort Lauderdale",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Fort_Lauderdale%E2%80%93Hollywood_International_Airport.jpg?width=1200"
    ],
    "name": "Fort Lauderdale-Hollywood International Airport",
    "region": "miami",
    "lat": 26.072017,
    "lng": -80.1509967,
    "address": "100 Terminal Drive, Fort Lauderdale, Florida, 33315, United States",
    "osmUrl": "https://www.openstreetmap.org/way/209681674",
    "iataCode": "FLL",
    "servesRegions": [
      "miami"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Fort Lauderdale-Hollywood International Airport (FLL), in Broward County between Fort Lauderdale, Hollywood and Dania Beach.",
    "facts": [
      "Fort Lauderdale-Hollywood International Airport has the IATA code FLL.",
      "Fort Lauderdale-Hollywood International Airport is roughly 3 miles southwest of downtown Fort Lauderdale and 21 miles north of Miami.",
      "Fort Lauderdale-Hollywood International Airport serves the Fort Lauderdale and Hollywood areas.",
      "Fort Lauderdale-Hollywood International Airport is bounded by the cities of Fort Lauderdale, Hollywood and Dania Beach.",
      "Fort Lauderdale-Hollywood International Airport opened on May 1, 1929, as Merle Fogg Field."
    ],
    "factSources": {
      "Fort Lauderdale-Hollywood International Airport has the IATA code FLL.": "https://en.wikipedia.org/wiki/Fort_Lauderdale%E2%80%93Hollywood_International_Airport",
      "Fort Lauderdale-Hollywood International Airport is roughly 3 miles southwest of downtown Fort Lauderdale and 21 miles north of Miami.": "https://en.wikipedia.org/wiki/Fort_Lauderdale%E2%80%93Hollywood_International_Airport",
      "Fort Lauderdale-Hollywood International Airport serves the Fort Lauderdale and Hollywood areas.": "https://en.wikipedia.org/wiki/Fort_Lauderdale%E2%80%93Hollywood_International_Airport",
      "Fort Lauderdale-Hollywood International Airport is bounded by the cities of Fort Lauderdale, Hollywood and Dania Beach.": "https://en.wikipedia.org/wiki/Fort_Lauderdale%E2%80%93Hollywood_International_Airport",
      "Fort Lauderdale-Hollywood International Airport opened on May 1, 1929, as Merle Fogg Field.": "https://en.wikipedia.org/wiki/Fort_Lauderdale%E2%80%93Hollywood_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "president-donald-j-trump-international-airport",
    "popularity": 7,
    "cost": "Free",
    "neighborhood": "West Palm Beach",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Palm_Beach_International_Airport_photo_Don_Ramey_Logan.jpg?width=1200"
    ],
    "name": "President Donald J. Trump International Airport",
    "region": "miami",
    "lat": 26.6856933,
    "lng": -80.0928913,
    "address": "1000 James L Turnage Boulevard, West Palm Beach, Florida, 33406, United States",
    "osmUrl": "https://www.openstreetmap.org/way/209830458",
    "iataCode": "DJT",
    "servesRegions": [
      "miami"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "President Donald J. Trump International Airport (DJT), just west of West Palm Beach in Palm Beach County.",
    "facts": [
      "President Donald J. Trump International Airport has the IATA code DJT.",
      "President Donald J. Trump International Airport is located just west of the city of West Palm Beach.",
      "President Donald J. Trump International Airport serves Boca Raton, Wellington, Boynton Beach, Jupiter and Palm Beach Gardens.",
      "President Donald J. Trump International Airport was formerly known as Palm Beach International Airport, and the renaming took effect on July 9, 2026.",
      "President Donald J. Trump International Airport had its IATA code changed from PBI to DJT on August 18, 2026."
    ],
    "factSources": {
      "President Donald J. Trump International Airport has the IATA code DJT.": "https://en.wikipedia.org/wiki/President_Donald_J._Trump_International_Airport",
      "President Donald J. Trump International Airport is located just west of the city of West Palm Beach.": "https://en.wikipedia.org/wiki/President_Donald_J._Trump_International_Airport",
      "President Donald J. Trump International Airport serves Boca Raton, Wellington, Boynton Beach, Jupiter and Palm Beach Gardens.": "https://en.wikipedia.org/wiki/President_Donald_J._Trump_International_Airport",
      "President Donald J. Trump International Airport was formerly known as Palm Beach International Airport, and the renaming took effect on July 9, 2026.": "https://en.wikipedia.org/wiki/President_Donald_J._Trump_International_Airport",
      "President Donald J. Trump International Airport had its IATA code changed from PBI to DJT on August 18, 2026.": "https://en.wikipedia.org/wiki/President_Donald_J._Trump_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "san-francisco-international-airport",
    "popularity": 9,
    "cost": "Free",
    "neighborhood": "San Mateo County",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/San_Francisco_International_Airport_aerial_view%2C_Sept._2026_-_03.jpg?width=1200"
    ],
    "name": "San Francisco International Airport",
    "region": "san-francisco",
    "lat": 37.622452,
    "lng": -122.3839894,
    "address": "780 South Airport Boulevard, San Francisco, California, 94128, United States",
    "osmUrl": "https://www.openstreetmap.org/way/545819287",
    "iataCode": "SFO",
    "servesRegions": [
      "san-francisco",
      "silicon-valley"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "San Francisco International Airport (SFO), in San Mateo County about 12 miles southeast of San Francisco.",
    "facts": [
      "San Francisco International Airport has the IATA code SFO.",
      "San Francisco International Airport is in an unincorporated area of San Mateo County, approximately 12 miles southeast of San Francisco.",
      "San Francisco International Airport serves the San Francisco Bay Area.",
      "San Francisco International Airport opened a new passenger terminal in 1937.",
      "San Francisco International Airport opened its Terminal Building on August 27, 1954."
    ],
    "factSources": {
      "San Francisco International Airport has the IATA code SFO.": "https://en.wikipedia.org/wiki/San_Francisco_International_Airport",
      "San Francisco International Airport is in an unincorporated area of San Mateo County, approximately 12 miles southeast of San Francisco.": "https://en.wikipedia.org/wiki/San_Francisco_International_Airport",
      "San Francisco International Airport serves the San Francisco Bay Area.": "https://en.wikipedia.org/wiki/San_Francisco_International_Airport",
      "San Francisco International Airport opened a new passenger terminal in 1937.": "https://en.wikipedia.org/wiki/San_Francisco_International_Airport",
      "San Francisco International Airport opened its Terminal Building on August 27, 1954.": "https://en.wikipedia.org/wiki/San_Francisco_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "oakland-san-francisco-bay-airport",
    "popularity": 7,
    "cost": "Free",
    "neighborhood": "Oakland",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Oakland-International-Airport-Aerial-2.jpg?width=1200"
    ],
    "name": "Oakland San Francisco Bay Airport",
    "region": "san-francisco",
    "lat": 37.7222592,
    "lng": -122.2170166,
    "address": "Airport Drive, Oakland, California, 94614, United States",
    "osmUrl": "https://www.openstreetmap.org/way/54363486",
    "iataCode": "OAK",
    "servesRegions": [
      "san-francisco",
      "silicon-valley"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Oakland San Francisco Bay Airport (OAK), in Oakland on the east side of San Francisco Bay.",
    "facts": [
      "Oakland San Francisco Bay Airport has the IATA code OAK.",
      "Oakland San Francisco Bay Airport is seven miles south of downtown Oakland and twelve miles east of San Francisco.",
      "Oakland San Francisco Bay Airport serves the East Bay of the San Francisco Bay Area.",
      "Oakland San Francisco Bay Airport covers 2,600 acres of land.",
      "Terminal 1 at Oakland San Francisco Bay Airport opened in 1962."
    ],
    "factSources": {
      "Oakland San Francisco Bay Airport has the IATA code OAK.": "https://en.wikipedia.org/wiki/Oakland_San_Francisco_Bay_Airport",
      "Oakland San Francisco Bay Airport is seven miles south of downtown Oakland and twelve miles east of San Francisco.": "https://en.wikipedia.org/wiki/Oakland_San_Francisco_Bay_Airport",
      "Oakland San Francisco Bay Airport serves the East Bay of the San Francisco Bay Area.": "https://en.wikipedia.org/wiki/Oakland_San_Francisco_Bay_Airport",
      "Oakland San Francisco Bay Airport covers 2,600 acres of land.": "https://en.wikipedia.org/wiki/Oakland_San_Francisco_Bay_Airport",
      "Terminal 1 at Oakland San Francisco Bay Airport opened in 1962.": "https://en.wikipedia.org/wiki/Oakland_San_Francisco_Bay_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "san-jose-mineta-international-airport",
    "popularity": 7,
    "cost": "Free",
    "neighborhood": "San Jose",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/San%20Jose%20CA%20airport%20terminal%20photo%20Don%20Ramey%20Logan.jpg?width=1200"
    ],
    "name": "San Jose Mineta International Airport",
    "region": "silicon-valley",
    "lat": 37.3633299,
    "lng": -121.9293365,
    "address": "1701 Airport Boulevard, San Jose, California, 95110, United States",
    "osmUrl": "https://www.openstreetmap.org/way/648903263",
    "iataCode": "SJC",
    "servesRegions": [
      "silicon-valley",
      "san-francisco"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "San Jose Mineta International Airport (SJC), about 3 miles northwest of downtown San Jose.",
    "facts": [
      "San Jose Mineta International Airport has the IATA code SJC.",
      "San Jose Mineta International Airport is located 3 miles northwest of downtown San Jose.",
      "San Jose Mineta International Airport serves San Jose, Santa Clara County and the greater Bay Area.",
      "San Jose Mineta International Airport is named after San Jose native Norman Mineta.",
      "San Jose Mineta International Airport has two runways, both 11,000 feet in length."
    ],
    "factSources": {
      "San Jose Mineta International Airport has the IATA code SJC.": "https://en.wikipedia.org/wiki/San_Jose_International_Airport",
      "San Jose Mineta International Airport is located 3 miles northwest of downtown San Jose.": "https://en.wikipedia.org/wiki/San_Jose_International_Airport",
      "San Jose Mineta International Airport serves San Jose, Santa Clara County and the greater Bay Area.": "https://en.wikipedia.org/wiki/San_Jose_International_Airport",
      "San Jose Mineta International Airport is named after San Jose native Norman Mineta.": "https://en.wikipedia.org/wiki/San_Jose_International_Airport",
      "San Jose Mineta International Airport has two runways, both 11,000 feet in length.": "https://en.wikipedia.org/wiki/San_Jose_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "john-f-kennedy-international-airport",
    "popularity": 9,
    "cost": "Free",
    "neighborhood": "Queens",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/JFK_Aerial_Nov_14_2018.jpg?width=1200"
    ],
    "name": "John F. Kennedy International Airport",
    "region": "nyc",
    "lat": 40.6429479,
    "lng": -73.7793734,
    "address": "Pan Am Road, Queens, New York, 11430, United States",
    "osmUrl": "https://www.openstreetmap.org/way/158042008",
    "iataCode": "JFK",
    "servesRegions": [
      "nyc"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "John F. Kennedy International Airport (JFK), in Queens on Jamaica Bay, southeast of Midtown Manhattan.",
    "facts": [
      "John F. Kennedy International Airport has the IATA code JFK.",
      "John F. Kennedy International Airport is in Queens, New York City, bordering Jamaica Bay.",
      "John F. Kennedy International Airport is 16 miles southeast of Midtown Manhattan.",
      "John F. Kennedy International Airport has five passenger terminals and four runways.",
      "John F. Kennedy International Airport opened in 1948 as New York International Airport."
    ],
    "factSources": {
      "John F. Kennedy International Airport has the IATA code JFK.": "https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport",
      "John F. Kennedy International Airport is in Queens, New York City, bordering Jamaica Bay.": "https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport",
      "John F. Kennedy International Airport is 16 miles southeast of Midtown Manhattan.": "https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport",
      "John F. Kennedy International Airport has five passenger terminals and four runways.": "https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport",
      "John F. Kennedy International Airport opened in 1948 as New York International Airport.": "https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "laguardia-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "East Elmhurst",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Terminal%20B%20at%20LaGuardia%20Airport%20%281%29.jpg?width=1200"
    ],
    "name": "LaGuardia Airport",
    "region": "nyc",
    "lat": 40.7757145,
    "lng": -73.873364,
    "address": "Grand Central Parkway, East Elmhurst, Queens, New York, 11371, United States",
    "osmUrl": "https://www.openstreetmap.org/way/198597589",
    "iataCode": "LGA",
    "servesRegions": [
      "nyc"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "LaGuardia Airport (LGA), in East Elmhurst, Queens, on Flushing Bay.",
    "facts": [
      "LaGuardia Airport has the IATA code LGA.",
      "LaGuardia Airport is in East Elmhurst, Queens, New York City, bordering Flushing Bay.",
      "LaGuardia Airport is named after Fiorello La Guardia, a former mayor of New York City.",
      "LaGuardia Airport began operating as a public airport in 1939.",
      "LaGuardia Airport covers 680 acres as of July 1, 2026."
    ],
    "factSources": {
      "LaGuardia Airport has the IATA code LGA.": "https://en.wikipedia.org/wiki/LaGuardia_Airport",
      "LaGuardia Airport is in East Elmhurst, Queens, New York City, bordering Flushing Bay.": "https://en.wikipedia.org/wiki/LaGuardia_Airport",
      "LaGuardia Airport is named after Fiorello La Guardia, a former mayor of New York City.": "https://en.wikipedia.org/wiki/LaGuardia_Airport",
      "LaGuardia Airport began operating as a public airport in 1939.": "https://en.wikipedia.org/wiki/LaGuardia_Airport",
      "LaGuardia Airport covers 680 acres as of July 1, 2026.": "https://en.wikipedia.org/wiki/LaGuardia_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "newark-liberty-international-airport",
    "popularity": 9,
    "cost": "Free",
    "neighborhood": "Newark",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Newark_Airport_2026.jpg?width=1200"
    ],
    "name": "Newark Liberty International Airport",
    "region": "nyc",
    "lat": 40.6890641,
    "lng": -74.1772549,
    "address": "3 Brewster Road, Newark, New Jersey, 07114, United States",
    "osmUrl": "https://www.openstreetmap.org/way/141207228",
    "iataCode": "EWR",
    "servesRegions": [
      "nyc"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Newark Liberty International Airport (EWR), in Newark and Elizabeth, New Jersey, west of Manhattan.",
    "facts": [
      "Newark Liberty International Airport has the IATA code EWR.",
      "Newark Liberty International Airport is located in both Newark and neighboring Elizabeth in New Jersey.",
      "Newark Liberty International Airport is approximately 9 miles west-southwest of Manhattan.",
      "Newark Liberty International Airport opened on October 1, 1928, as Newark Metropolitan Airport.",
      "AirTrain Newark connects the terminals of Newark Liberty International Airport with its airport station."
    ],
    "factSources": {
      "Newark Liberty International Airport has the IATA code EWR.": "https://en.wikipedia.org/wiki/Newark_Liberty_International_Airport",
      "Newark Liberty International Airport is located in both Newark and neighboring Elizabeth in New Jersey.": "https://en.wikipedia.org/wiki/Newark_Liberty_International_Airport",
      "Newark Liberty International Airport is approximately 9 miles west-southwest of Manhattan.": "https://en.wikipedia.org/wiki/Newark_Liberty_International_Airport",
      "Newark Liberty International Airport opened on October 1, 1928, as Newark Metropolitan Airport.": "https://en.wikipedia.org/wiki/Newark_Liberty_International_Airport",
      "AirTrain Newark connects the terminals of Newark Liberty International Airport with its airport station.": "https://en.wikipedia.org/wiki/Newark_Liberty_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "cape-town-international-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "Cape Town",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/2013.01.03_Ciudad_del_Cabo%2C_ZA_%2822%29.JPG?width=1200"
    ],
    "name": "Cape Town International Airport",
    "region": "cape-town",
    "lat": -33.9718458,
    "lng": 18.6021125,
    "address": "Borcherds Quarry Road, Cape Town, Western Cape, 7490, South Africa",
    "osmUrl": "https://www.openstreetmap.org/way/66024072",
    "iataCode": "CPT",
    "servesRegions": [
      "cape-town"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Cape Town International Airport (CPT), about 20 km from the Cape Town city center.",
    "facts": [
      "Cape Town International Airport has the IATA code CPT.",
      "Cape Town International Airport is located approximately 20 km from the Cape Town CBD.",
      "Cape Town International Airport opened in 1954 to replace Wingfield Aerodrome.",
      "Cape Town International Airport has domestic and international terminals, linked by a common central terminal.",
      "Cape Town International Airport has direct flights to Johannesburg and Durban."
    ],
    "factSources": {
      "Cape Town International Airport has the IATA code CPT.": "https://en.wikipedia.org/wiki/Cape_Town_International_Airport",
      "Cape Town International Airport is located approximately 20 km from the Cape Town CBD.": "https://en.wikipedia.org/wiki/Cape_Town_International_Airport",
      "Cape Town International Airport opened in 1954 to replace Wingfield Aerodrome.": "https://en.wikipedia.org/wiki/Cape_Town_International_Airport",
      "Cape Town International Airport has domestic and international terminals, linked by a common central terminal.": "https://en.wikipedia.org/wiki/Cape_Town_International_Airport",
      "Cape Town International Airport has direct flights to Johannesburg and Durban.": "https://en.wikipedia.org/wiki/Cape_Town_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "adolfo-suarez-madrid-barajas-airport",
    "popularity": 9,
    "cost": "Free",
    "neighborhood": "Barajas",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Terminal%204%20del%20aeropuerto%20de%20Madrid-Barajas%2C%20Espa%C3%B1a%2C%202013-01-09%2C%20DD%2001.jpg?width=1200"
    ],
    "name": "Adolfo Suárez Madrid-Barajas Airport",
    "region": "madrid",
    "lat": 40.4952269,
    "lng": -3.5733733,
    "address": "Madrid, Comunidad de Madrid, 28042, España",
    "osmUrl": "https://www.openstreetmap.org/way/167025457",
    "iataCode": "MAD",
    "servesRegions": [
      "madrid",
      "el-escorial",
      "aranjuez"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Adolfo Suárez Madrid-Barajas Airport (MAD), in the Barajas district of Madrid, northeast of the city center.",
    "facts": [
      "Adolfo Suárez Madrid-Barajas Airport has the IATA code MAD.",
      "Adolfo Suárez Madrid-Barajas Airport serves Madrid and its metropolitan area.",
      "Adolfo Suárez Madrid-Barajas Airport is 13 km northeast of the Puerta del Sol in Madrid.",
      "Adolfo Suárez Madrid-Barajas Airport opened in 1931.",
      "Adolfo Suárez Madrid-Barajas Airport has five passenger terminals, T1, T2, T3, T4 and T4S."
    ],
    "factSources": {
      "Adolfo Suárez Madrid-Barajas Airport has the IATA code MAD.": "https://en.wikipedia.org/wiki/Madrid%E2%80%93Barajas_Airport",
      "Adolfo Suárez Madrid-Barajas Airport serves Madrid and its metropolitan area.": "https://en.wikipedia.org/wiki/Madrid%E2%80%93Barajas_Airport",
      "Adolfo Suárez Madrid-Barajas Airport is 13 km northeast of the Puerta del Sol in Madrid.": "https://en.wikipedia.org/wiki/Madrid%E2%80%93Barajas_Airport",
      "Adolfo Suárez Madrid-Barajas Airport opened in 1931.": "https://en.wikipedia.org/wiki/Madrid%E2%80%93Barajas_Airport",
      "Adolfo Suárez Madrid-Barajas Airport has five passenger terminals, T1, T2, T3, T4 and T4S.": "https://en.wikipedia.org/wiki/Madrid%E2%80%93Barajas_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "milan-linate-airport",
    "popularity": 7,
    "cost": "Free",
    "neighborhood": "Milan",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Terminal_Linate.jpg?width=1200"
    ],
    "name": "Milan Linate Airport",
    "region": "milan",
    "lat": 45.444205,
    "lng": 9.2778329,
    "address": "Milan, Lombardia, 20138, Italia",
    "osmUrl": "https://www.openstreetmap.org/relation/20187378",
    "iataCode": "LIN",
    "servesRegions": [
      "milan",
      "lake-como"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Milan Linate Airport (LIN), a city airport in Milan.",
    "facts": [
      "Milan Linate Airport has the IATA code LIN.",
      "Milan Linate Airport is located in Milan, Italy.",
      "Milan Linate Airport has one three-story passenger terminal building.",
      "Milan Linate Airport served 10.6 million passengers in 2024.",
      "Milan Linate Airport forms the Milan airport system together with Milan Malpensa Airport and Milan Bergamo Airport."
    ],
    "factSources": {
      "Milan Linate Airport has the IATA code LIN.": "https://en.wikipedia.org/wiki/Milan_Linate_Airport",
      "Milan Linate Airport is located in Milan, Italy.": "https://en.wikipedia.org/wiki/Milan_Linate_Airport",
      "Milan Linate Airport has one three-story passenger terminal building.": "https://en.wikipedia.org/wiki/Milan_Linate_Airport",
      "Milan Linate Airport served 10.6 million passengers in 2024.": "https://en.wikipedia.org/wiki/Milan_Linate_Airport",
      "Milan Linate Airport forms the Milan airport system together with Milan Malpensa Airport and Milan Bergamo Airport.": "https://en.wikipedia.org/wiki/Milan_Linate_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "milan-bergamo-airport",
    "popularity": 7,
    "cost": "Free",
    "neighborhood": "Orio al Serio",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Bergamo_airport.jpg?width=1200"
    ],
    "name": "Milan Bergamo Airport",
    "region": "milan",
    "lat": 45.6708936,
    "lng": 9.6987542,
    "address": "13 Via Aeroporto, Orio al Serio, 24050, Italia",
    "osmUrl": "https://www.openstreetmap.org/way/74362857",
    "iataCode": "BGY",
    "servesRegions": [
      "milan",
      "lake-como"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Milan Bergamo Airport (BGY), in Orio al Serio, northeast of Milan.",
    "facts": [
      "Milan Bergamo Airport has the IATA code BGY.",
      "Milan Bergamo Airport is located in Orio al Serio, 3.7 km southeast of Bergamo and 45 km northeast of Milan.",
      "Milan Bergamo Airport's official name is Il Caravaggio International Airport.",
      "Milan Bergamo Airport served almost 17.4 million passengers in 2024.",
      "Milan Bergamo Airport forms the Milan airport system together with Milan Malpensa Airport and Milan Linate Airport."
    ],
    "factSources": {
      "Milan Bergamo Airport has the IATA code BGY.": "https://en.wikipedia.org/wiki/Milan_Bergamo_Airport",
      "Milan Bergamo Airport is located in Orio al Serio, 3.7 km southeast of Bergamo and 45 km northeast of Milan.": "https://en.wikipedia.org/wiki/Milan_Bergamo_Airport",
      "Milan Bergamo Airport's official name is Il Caravaggio International Airport.": "https://en.wikipedia.org/wiki/Milan_Bergamo_Airport",
      "Milan Bergamo Airport served almost 17.4 million passengers in 2024.": "https://en.wikipedia.org/wiki/Milan_Bergamo_Airport",
      "Milan Bergamo Airport forms the Milan airport system together with Milan Malpensa Airport and Milan Linate Airport.": "https://en.wikipedia.org/wiki/Milan_Bergamo_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "salt-lake-city-international-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "Salt Lake City",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/SLC_airport%2C_2010.jpg?width=1200"
    ],
    "name": "Salt Lake City International Airport",
    "region": "park-city",
    "lat": 40.7900661,
    "lng": -111.9798985,
    "address": "3920 Terminal Drive, Salt Lake City, Utah, 84122, United States",
    "osmUrl": "https://www.openstreetmap.org/way/33005585",
    "iataCode": "SLC",
    "servesRegions": [
      "park-city"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Salt Lake City International Airport (SLC), the airport for Salt Lake City and Park City, about 4 miles west of downtown Salt Lake City.",
    "facts": [
      "Salt Lake City International Airport has the IATA code SLC.",
      "Salt Lake City International Airport is located about 4 miles west of downtown Salt Lake City, Utah.",
      "Salt Lake City International Airport is a joint civil-military international airport.",
      "Salt Lake City International Airport served 28,364,610 passengers in 2024.",
      "Salt Lake City International Airport had a terminal and administration building built in 1933."
    ],
    "factSources": {
      "Salt Lake City International Airport has the IATA code SLC.": "https://en.wikipedia.org/wiki/Salt_Lake_City_International_Airport",
      "Salt Lake City International Airport is located about 4 miles west of downtown Salt Lake City, Utah.": "https://en.wikipedia.org/wiki/Salt_Lake_City_International_Airport",
      "Salt Lake City International Airport is a joint civil-military international airport.": "https://en.wikipedia.org/wiki/Salt_Lake_City_International_Airport",
      "Salt Lake City International Airport served 28,364,610 passengers in 2024.": "https://en.wikipedia.org/wiki/Salt_Lake_City_International_Airport",
      "Salt Lake City International Airport had a terminal and administration building built in 1933.": "https://en.wikipedia.org/wiki/Salt_Lake_City_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "philadelphia-international-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "Philadelphia",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Philadelphia%20International%20Airport.jpg?width=1200"
    ],
    "name": "Philadelphia International Airport",
    "region": "philly",
    "lat": 39.875018,
    "lng": -75.2352128,
    "address": "8000 Essington Avenue, Philadelphia, Pennsylvania, 19153, United States",
    "osmUrl": "https://www.openstreetmap.org/way/113482644",
    "iataCode": "PHL",
    "servesRegions": [
      "philly",
      "villanova"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Philadelphia International Airport (PHL), about 7 miles from Center City Philadelphia.",
    "facts": [
      "Philadelphia International Airport has the IATA code PHL.",
      "Philadelphia International Airport serves Philadelphia, Pennsylvania.",
      "Philadelphia International Airport is located 7 miles from Center City Philadelphia.",
      "Philadelphia International Airport covers 2,302 acres and has four runways.",
      "Philadelphia International Airport was dedicated as Philadelphia Municipal Airport in 1927."
    ],
    "factSources": {
      "Philadelphia International Airport has the IATA code PHL.": "https://en.wikipedia.org/wiki/Philadelphia_International_Airport",
      "Philadelphia International Airport serves Philadelphia, Pennsylvania.": "https://en.wikipedia.org/wiki/Philadelphia_International_Airport",
      "Philadelphia International Airport is located 7 miles from Center City Philadelphia.": "https://en.wikipedia.org/wiki/Philadelphia_International_Airport",
      "Philadelphia International Airport covers 2,302 acres and has four runways.": "https://en.wikipedia.org/wiki/Philadelphia_International_Airport",
      "Philadelphia International Airport was dedicated as Philadelphia Municipal Airport in 1927.": "https://en.wikipedia.org/wiki/Philadelphia_International_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "frankfurt-hahn-airport",
    "popularity": 5,
    "cost": "Free",
    "neighborhood": "Hahn",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Aerial_image_of_the_Frankfurt-Hahn_airport.jpg?width=1200"
    ],
    "name": "Frankfurt-Hahn Airport",
    "region": "frankfurt",
    "lat": 49.9446334,
    "lng": 7.2612103,
    "address": "Lautzenhausen, Rheinland-Pfalz, Deutschland",
    "osmUrl": "https://www.openstreetmap.org/relation/3936874",
    "iataCode": "HHN",
    "servesRegions": [
      "frankfurt"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Frankfurt-Hahn Airport (HHN), in Hahn in Rhineland-Palatinate, about 120 km from Frankfurt by road.",
    "facts": [
      "Frankfurt-Hahn Airport has the IATA code HHN.",
      "Frankfurt-Hahn Airport is in the municipality of Hahn, Rhineland-Palatinate, Germany.",
      "Frankfurt-Hahn Airport is about 120 km from Frankfurt by road.",
      "Frankfurt-Hahn Airport consists of two passenger terminals and one cargo terminal.",
      "Frankfurt-Hahn Airport has a runway of 3,800 m in the direction of 03/21."
    ],
    "factSources": {
      "Frankfurt-Hahn Airport has the IATA code HHN.": "https://en.wikipedia.org/wiki/Hahn_Airport",
      "Frankfurt-Hahn Airport is in the municipality of Hahn, Rhineland-Palatinate, Germany.": "https://en.wikipedia.org/wiki/Hahn_Airport",
      "Frankfurt-Hahn Airport is about 120 km from Frankfurt by road.": "https://en.wikipedia.org/wiki/Hahn_Airport",
      "Frankfurt-Hahn Airport consists of two passenger terminals and one cargo terminal.": "https://en.wikipedia.org/wiki/Hahn_Airport",
      "Frankfurt-Hahn Airport has a runway of 3,800 m in the direction of 03/21.": "https://en.wikipedia.org/wiki/Hahn_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 60
  },
  {
    "id": "paris-charles-de-gaulle-airport",
    "popularity": 9,
    "cost": "Free",
    "neighborhood": "Roissy-en-France",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Charles%20de%20Gaulle%20Airport%20terminal%202E.jpg?width=1200"
    ],
    "name": "Paris Charles de Gaulle Airport",
    "region": "paris",
    "lat": 49.0068908,
    "lng": 2.571082,
    "address": "Tremblay-en-France, Ile-de-France, 93290, France",
    "osmUrl": "https://www.openstreetmap.org/way/294032205",
    "iataCode": "CDG",
    "servesRegions": [
      "paris"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Paris Charles de Gaulle Airport (CDG), in Roissy-en-France, northeast of Paris.",
    "facts": [
      "Paris Charles de Gaulle Airport has the IATA code CDG.",
      "Paris Charles de Gaulle Airport serves Paris, the capital of France.",
      "Paris Charles de Gaulle Airport is located in Roissy-en-France, 23 km northeast of the city center of Paris.",
      "Paris Charles de Gaulle Airport opened in 1974.",
      "Paris Charles de Gaulle Airport is named after Charles de Gaulle."
    ],
    "factSources": {
      "Paris Charles de Gaulle Airport has the IATA code CDG.": "https://en.wikipedia.org/wiki/Paris_Charles_de_Gaulle_Airport",
      "Paris Charles de Gaulle Airport serves Paris, the capital of France.": "https://en.wikipedia.org/wiki/Paris_Charles_de_Gaulle_Airport",
      "Paris Charles de Gaulle Airport is located in Roissy-en-France, 23 km northeast of the city center of Paris.": "https://en.wikipedia.org/wiki/Paris_Charles_de_Gaulle_Airport",
      "Paris Charles de Gaulle Airport opened in 1974.": "https://en.wikipedia.org/wiki/Paris_Charles_de_Gaulle_Airport",
      "Paris Charles de Gaulle Airport is named after Charles de Gaulle.": "https://en.wikipedia.org/wiki/Paris_Charles_de_Gaulle_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "paris-orly-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "Orly",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Orly%20South%20Terminal.jpg?width=1200"
    ],
    "name": "Paris Orly Airport",
    "region": "paris",
    "lat": 48.7300596,
    "lng": 2.3678313,
    "address": "Avenue Bernard Lathiere, Orly, Ile-de-France, 91200, France",
    "osmUrl": "https://www.openstreetmap.org/relation/10867719",
    "iataCode": "ORY",
    "servesRegions": [
      "paris"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Paris Orly Airport (ORY), in and named after Orly, south of Paris.",
    "facts": [
      "Paris Orly Airport has the IATA code ORY.",
      "Paris Orly Airport serves Paris, France.",
      "Paris Orly Airport is located partially in and named after Orly, 13 km south of Paris.",
      "Paris Orly Airport opened in 1932 as Villeneuve-Orly Airport.",
      "Paris Orly Airport operates flights to destinations in Europe, the Middle East, Africa, the Caribbean, South America and North America."
    ],
    "factSources": {
      "Paris Orly Airport has the IATA code ORY.": "https://en.wikipedia.org/wiki/Paris_Orly_Airport",
      "Paris Orly Airport serves Paris, France.": "https://en.wikipedia.org/wiki/Paris_Orly_Airport",
      "Paris Orly Airport is located partially in and named after Orly, 13 km south of Paris.": "https://en.wikipedia.org/wiki/Paris_Orly_Airport",
      "Paris Orly Airport opened in 1932 as Villeneuve-Orly Airport.": "https://en.wikipedia.org/wiki/Paris_Orly_Airport",
      "Paris Orly Airport operates flights to destinations in Europe, the Middle East, Africa, the Caribbean, South America and North America.": "https://en.wikipedia.org/wiki/Paris_Orly_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "paris-beauvais-airport",
    "popularity": 5,
    "cost": "Free",
    "neighborhood": "Tillé",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Beauvais_airport_2012_-_panoramio.jpg?width=1200"
    ],
    "name": "Paris Beauvais Airport",
    "region": "paris",
    "lat": 49.4543222,
    "lng": 2.1116687,
    "address": "Rue de Tilloy, Beauvais, Hauts-de-France, 60000, France",
    "osmUrl": "https://www.openstreetmap.org/way/42019302",
    "iataCode": "BVA",
    "servesRegions": [
      "paris"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Paris Beauvais Airport (BVA), near Beauvais in the commune of Tillé, north-northwest of Paris.",
    "facts": [
      "Paris Beauvais Airport has the IATA code BVA.",
      "Paris Beauvais Airport is branded as Paris-Beauvais Airport and is also called Beauvais-Tillé Airport.",
      "Paris Beauvais Airport is near the city of Beauvais in the commune of Tillé in France.",
      "Paris Beauvais Airport is located 69 km north-northwest of Paris.",
      "Paris Beauvais Airport handled 3,997,856 passengers in 2016."
    ],
    "factSources": {
      "Paris Beauvais Airport has the IATA code BVA.": "https://en.wikipedia.org/wiki/Beauvais%E2%80%93Till%C3%A9_Airport",
      "Paris Beauvais Airport is branded as Paris-Beauvais Airport and is also called Beauvais-Tillé Airport.": "https://en.wikipedia.org/wiki/Beauvais%E2%80%93Till%C3%A9_Airport",
      "Paris Beauvais Airport is near the city of Beauvais in the commune of Tillé in France.": "https://en.wikipedia.org/wiki/Beauvais%E2%80%93Till%C3%A9_Airport",
      "Paris Beauvais Airport is located 69 km north-northwest of Paris.": "https://en.wikipedia.org/wiki/Beauvais%E2%80%93Till%C3%A9_Airport",
      "Paris Beauvais Airport handled 3,997,856 passengers in 2016.": "https://en.wikipedia.org/wiki/Beauvais%E2%80%93Till%C3%A9_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 60
  },
  {
    "id": "zurich-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "Kloten",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Aerial_view_of_the_Zurich_Airport%2C_April_2019.jpg?width=1200"
    ],
    "name": "Zurich Airport",
    "region": "switzerland",
    "lat": 47.4633881,
    "lng": 8.5533661,
    "address": "Im Brünnli, Glattbrugg, Zürich, 8058, Schweiz",
    "osmUrl": "https://www.openstreetmap.org/relation/13368029",
    "iataCode": "ZRH",
    "servesRegions": [
      "switzerland"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Zurich Airport (ZRH), north of central Zurich in the canton of Zurich.",
    "facts": [
      "Zurich Airport has the IATA code ZRH.",
      "Zurich Airport serves Zurich and, with its surface transport links, much of the rest of Switzerland.",
      "Zurich Airport is located nine km north of central Zurich.",
      "Zurich Airport is in the municipalities of Kloten, Rümlang, Oberglatt, Winkel and Opfikon.",
      "Zurich Airport is in the canton of Zurich."
    ],
    "factSources": {
      "Zurich Airport has the IATA code ZRH.": "https://en.wikipedia.org/wiki/Zurich_Airport",
      "Zurich Airport serves Zurich and, with its surface transport links, much of the rest of Switzerland.": "https://en.wikipedia.org/wiki/Zurich_Airport",
      "Zurich Airport is located nine km north of central Zurich.": "https://en.wikipedia.org/wiki/Zurich_Airport",
      "Zurich Airport is in the municipalities of Kloten, Rümlang, Oberglatt, Winkel and Opfikon.": "https://en.wikipedia.org/wiki/Zurich_Airport",
      "Zurich Airport is in the canton of Zurich.": "https://en.wikipedia.org/wiki/Zurich_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "geneva-airport",
    "popularity": 8,
    "cost": "Free",
    "neighborhood": "Le Grand-Saconnex",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Geneva_airport_from_air.jpg?width=1200"
    ],
    "name": "Geneva Airport",
    "region": "switzerland",
    "lat": 46.2377125,
    "lng": 6.1079823,
    "address": "Chemin Auguste-Vilbert, Le Grand-Saconnex, Genève, 1218, Schweiz",
    "osmUrl": "https://www.openstreetmap.org/relation/21154378",
    "iataCode": "GVA",
    "servesRegions": [
      "switzerland"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "Geneva Airport (GVA), northwest of the Geneva city center, along the Swiss and French border.",
    "facts": [
      "Geneva Airport has the IATA code GVA.",
      "Geneva Airport is the international airport for Geneva, Switzerland.",
      "Geneva Airport is located 4 km northwest of the Geneva city center.",
      "Geneva Airport was formerly known as Cointrin Airport.",
      "Geneva Airport lies entirely within Swiss territory, and its northern limit runs along the Swiss-French border."
    ],
    "factSources": {
      "Geneva Airport has the IATA code GVA.": "https://en.wikipedia.org/wiki/Geneva_Airport",
      "Geneva Airport is the international airport for Geneva, Switzerland.": "https://en.wikipedia.org/wiki/Geneva_Airport",
      "Geneva Airport is located 4 km northwest of the Geneva city center.": "https://en.wikipedia.org/wiki/Geneva_Airport",
      "Geneva Airport was formerly known as Cointrin Airport.": "https://en.wikipedia.org/wiki/Geneva_Airport",
      "Geneva Airport lies entirely within Swiss territory, and its northern limit runs along the Swiss-French border.": "https://en.wikipedia.org/wiki/Geneva_Airport"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  },
  {
    "id": "euroairport-basel-mulhouse-freiburg",
    "popularity": 6,
    "cost": "Free",
    "neighborhood": "Saint-Louis",
    "firstTimerPriority": "Low",
    "images": [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Euroairport_from_the_air_%287262130986%29.jpg?width=1200"
    ],
    "name": "EuroAirport Basel-Mulhouse-Freiburg",
    "region": "switzerland",
    "lat": 47.6032369,
    "lng": 7.5243481,
    "address": "Rue de Blotzheim, Hésingue, Grand Est, 68220, France",
    "osmUrl": "https://www.openstreetmap.org/way/231093392",
    "iataCode": "BSL",
    "servesRegions": [
      "switzerland"
    ],
    "checkInRadiusMeters": 1500,
    "categories": [
      "airports"
    ],
    "summary": "EuroAirport Basel-Mulhouse-Freiburg (BSL), in France near Basel, Mulhouse and Freiburg.",
    "facts": [
      "EuroAirport Basel-Mulhouse-Freiburg has the IATA codes BSL, MLH and EAP.",
      "EuroAirport Basel-Mulhouse-Freiburg is located in France, in Saint-Louis, Hésingue and Blotzheim.",
      "EuroAirport Basel-Mulhouse-Freiburg is 3.5 km northwest of Basel, 20 km southeast of Mulhouse and 46 km south-southwest of Freiburg im Breisgau.",
      "EuroAirport Basel-Mulhouse-Freiburg is jointly administered by France and Switzerland.",
      "EuroAirport Basel-Mulhouse-Freiburg consists of a single terminal building."
    ],
    "factSources": {
      "EuroAirport Basel-Mulhouse-Freiburg has the IATA codes BSL, MLH and EAP.": "https://en.wikipedia.org/wiki/EuroAirport_Basel%E2%80%93Mulhouse%E2%80%93Freiburg",
      "EuroAirport Basel-Mulhouse-Freiburg is located in France, in Saint-Louis, Hésingue and Blotzheim.": "https://en.wikipedia.org/wiki/EuroAirport_Basel%E2%80%93Mulhouse%E2%80%93Freiburg",
      "EuroAirport Basel-Mulhouse-Freiburg is 3.5 km northwest of Basel, 20 km southeast of Mulhouse and 46 km south-southwest of Freiburg im Breisgau.": "https://en.wikipedia.org/wiki/EuroAirport_Basel%E2%80%93Mulhouse%E2%80%93Freiburg",
      "EuroAirport Basel-Mulhouse-Freiburg is jointly administered by France and Switzerland.": "https://en.wikipedia.org/wiki/EuroAirport_Basel%E2%80%93Mulhouse%E2%80%93Freiburg",
      "EuroAirport Basel-Mulhouse-Freiburg consists of a single terminal building.": "https://en.wikipedia.org/wiki/EuroAirport_Basel%E2%80%93Mulhouse%E2%80%93Freiburg"
    },
    "free": true,
    "bookingUrl": null,
    "typicalMinutes": 120
  }
];
