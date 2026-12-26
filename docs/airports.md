# Major airports

Owner, 2026-12-25, added 2026-12-26 (piece 1 of the airports, landing,
Guides and Park City category quiz job). Every major airport for every
city, state and region currently in the app is a landmark in the catalog,
with check-in and points like every other landmark (100, then 20, then 10
points per paid visit, src/lib/checkinPoints.js).

## Scope

Major means an airport with scheduled commercial passenger service that a
traveler would actually land at for that place: the principal gateways of
the metro or region, including the marketed secondary airports travelers
use for it (Fort Lauderdale and West Palm Beach for Miami, Oakland for San
Francisco, Bergamo for Milan, Beauvais for Paris, Hahn for Frankfurt).
Tiny private airstrips and small general aviation or charter fields are
out. That leaves out, for example, Treasure Cay Airport in the Abacos
(mostly charter and general aviation traffic, and no credited Commons
photo could be sourced for it), Provo and Ogden for Park City (Salt Lake
City International is the gateway travelers use), Trenton, Wilmington and
Atlantic City for Philadelphia, and Stewart, Westchester and Islip for New
York City.

One entry per airport, in its home region. Landmark ids are looked up by
id alone for check-ins, ratings and photos, so a shared airport cannot
live in two regions. Each new entry names the neighboring regions it also
serves in `servesRegions` (src/data/landmarks.airports.js):

- Adolfo Suárez Madrid-Barajas Airport (Madrid) also serves El Escorial
  and Aranjuez, which have no major airport of their own.
- Milan Malpensa (already in the app), Milan Linate and Milan Bergamo
  (Milan) also serve Lake Como, which has no major airport of its own.
- Philadelphia International Airport (Philadelphia) also serves
  Villanova, which has no major airport of its own.
- San Francisco International and Oakland San Francisco Bay airports also
  serve Silicon Valley; San Jose Mineta also serves San Francisco.
- Formula 1 Circuits is worldwide, not a place, so it has no airport.

Already in the catalog before this change, and not duplicated: Miami
International Airport (Miami place pack), Milan Malpensa Airport,
Leonard M. Thompson International Airport (Abacos) and Frankfurt Airport.
Miami Seaplane Base was also already in the Miami pack; it is not a major
airport and stays as it was.

Two researched names differ from the names travelers may expect, because
the sources use the current names: Palm Beach International Airport was
renamed President Donald J. Trump International Airport in 2026 (IATA code
DJT), and Oakland International Airport is now Oakland San Francisco Bay
Airport (OAK). Both facts are sourced on their entries.

## Counts before and after

Airport-category entries in the catalog (built-in landmarks plus place
packs), by home region. Miami before includes Miami Seaplane Base.

| Region | Before | After |
| --- | ---: | ---: |
| Miami | 2 | 4 |
| San Francisco | 0 | 2 |
| Silicon Valley | 0 | 1 |
| New York City | 0 | 3 |
| Cape Town | 0 | 1 |
| Madrid | 0 | 1 |
| El Escorial | 0 | 0 (served from Madrid) |
| Aranjuez | 0 | 0 (served from Madrid) |
| Milan / Monza | 1 | 3 |
| Lake Como | 0 | 0 (served from Milan) |
| Abacos | 1 | 1 |
| Park City | 0 | 1 |
| Philadelphia | 0 | 1 |
| Villanova University | 0 | 0 (served from Philadelphia) |
| Frankfurt | 1 | 2 |
| Paris | 0 | 3 |
| Switzerland | 0 | 3 |
| Formula 1 Circuits | 0 | 0 (worldwide, not a place) |
| Total | 5 | 26 |

21 airports were added. Excluding the seaplane base, major airports went
from 4 to 25.

## How each new airport was sourced

Coordinates were never typed by hand. For each airport, Nominatim
(OpenStreetMap) was queried with the researched airport name and place,
and the returned aerodrome point is the catalog pin. The query, the
returned display name, the OpenStreetMap feature and the returned
coordinates are listed below, and each entry also carries its `osmUrl`
and researched `address`. Facts cite the page that states them in
`factSources` on each entry. Photos are Wikimedia Commons files, viewed
on a contact sheet before use (each shows the airport or its terminal),
credited in src/data/imageCredits.js.

Check-in radius is 1500 m on each new airport, like Miami International
and Milan Malpensa. Verified presence is capped at 1000 m by the server
(src/lib/presence.js), so the pin is the aerodrome point and a check-in
counts within 1000 m of it. The landing notification and its plus 10
points are piece 2 of the same job, not this change.

## Airports added


### Fort Lauderdale-Hollywood International Airport (FLL), home region miami

- Serves regions: miami
- Address: 100 Terminal Drive, Fort Lauderdale, Florida, 33315, United States
- Nominatim query: Fort Lauderdale-Hollywood International Airport, Florida
- Nominatim returned: Fort Lauderdale-Hollywood International Airport, 100, Terminal Drive, Fort Lauderdale, Broward County, Florida, 33315, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/209681674
- Coordinates returned by Nominatim: 26.072017, -80.1509967
- Facts source: https://en.wikipedia.org/wiki/Fort_Lauderdale%E2%80%93Hollywood_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Fort_Lauderdale%E2%80%93Hollywood_International_Airport.jpg (Quintin Soloviev, CC BY 4.0)

### President Donald J. Trump International Airport (DJT), home region miami

- Serves regions: miami
- Address: 1000 James L Turnage Boulevard, West Palm Beach, Florida, 33406, United States
- Nominatim query: Palm Beach International Airport, Florida
- Nominatim returned: President Donald J. Trump International Airport, 1000, James L Turnage Boulevard, West Palm Beach, Palm Beach County, Florida, 33406, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/209830458
- Coordinates returned by Nominatim: 26.6856933, -80.0928913
- Facts source: https://en.wikipedia.org/wiki/President_Donald_J._Trump_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Palm_Beach_International_Airport_photo_Don_Ramey_Logan.jpg (Don Ramey Logan, CC BY 4.0)

### San Francisco International Airport (SFO), home region san-francisco

- Serves regions: san-francisco, silicon-valley
- Address: 780 South Airport Boulevard, San Francisco, California, 94128, United States
- Nominatim query: San Francisco International Airport, California
- Nominatim returned: San Francisco International Airport, 780, South Airport Boulevard, San Francisco, San Mateo County, California, 94128, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/545819287
- Coordinates returned by Nominatim: 37.622452, -122.3839894
- Facts source: https://en.wikipedia.org/wiki/San_Francisco_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:San_Francisco_International_Airport_aerial_view,_Sept._2026_-_03.jpg (SounderBruce, CC BY-SA 4.0)

### Oakland San Francisco Bay Airport (OAK), home region san-francisco

- Serves regions: san-francisco, silicon-valley
- Address: Airport Drive, Oakland, California, 94614, United States
- Nominatim query: Oakland International Airport, California
- Nominatim returned: Oakland International Airport, Airport Drive, Oakland, Alameda County, California, 94614, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/54363486
- Coordinates returned by Nominatim: 37.7222592, -122.2170166
- Facts source: https://en.wikipedia.org/wiki/Oakland_San_Francisco_Bay_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Oakland-International-Airport-Aerial-2.jpg (4300streetcar, CC BY-SA 4.0)

### San Jose Mineta International Airport (SJC), home region silicon-valley

- Serves regions: silicon-valley, san-francisco
- Address: 1701 Airport Boulevard, San Jose, California, 95110, United States
- Nominatim query: San Jose Mineta International Airport, California
- Nominatim returned: San José Mineta International Airport, 1701, Airport Boulevard, North San Jose, San Jose, Santa Clara County, California, 95110, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/648903263
- Coordinates returned by Nominatim: 37.3633299, -121.9293365
- Facts source: https://en.wikipedia.org/wiki/San_Jose_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:San_Jose_CA_airport_terminal_photo_Don_Ramey_Logan.jpg (Don Ramey Logan, CC BY-SA 4.0)

### John F. Kennedy International Airport (JFK), home region nyc

- Serves regions: nyc
- Address: Pan Am Road, Queens, New York, 11430, United States
- Nominatim query: John F. Kennedy International Airport, New York
- Nominatim returned: John F. Kennedy International Airport, Pan Am Road, Queens, Queens County, New York, 11430, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/158042008
- Coordinates returned by Nominatim: 40.6429479, -73.7793734
- Facts source: https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:JFK_Aerial_Nov_14_2018.jpg (User:KenzieAbraham, CC BY-SA 4.0)

### LaGuardia Airport (LGA), home region nyc

- Serves regions: nyc
- Address: Grand Central Parkway, East Elmhurst, Queens, New York, 11371, United States
- Nominatim query: LaGuardia Airport, New York
- Nominatim returned: LaGuardia Airport, Grand Central Parkway, East Elmhurst, Queens, Queens County, New York, 11371, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/198597589
- Coordinates returned by Nominatim: 40.7757145, -73.873364
- Facts source: https://en.wikipedia.org/wiki/LaGuardia_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Terminal_B_at_LaGuardia_Airport_(1).jpg (David from Simply Aviation, CC BY 4.0)

### Newark Liberty International Airport (EWR), home region nyc

- Serves regions: nyc
- Address: 3 Brewster Road, Newark, New Jersey, 07114, United States
- Nominatim query: Newark Liberty International Airport, New Jersey
- Nominatim returned: Newark Liberty International Airport, 3, Brewster Road, Newark, Essex County, New Jersey, 07114, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/141207228
- Coordinates returned by Nominatim: 40.6890641, -74.1772549
- Facts source: https://en.wikipedia.org/wiki/Newark_Liberty_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Newark_Airport_2026.jpg (Antony-22, CC BY-SA 4.0)

### Cape Town International Airport (CPT), home region cape-town

- Serves regions: cape-town
- Address: Borcherds Quarry Road, Cape Town, Western Cape, 7490, South Africa
- Nominatim query: Cape Town International Airport, South Africa
- Nominatim returned: Cape Town International Airport, Borcherds Quarry Road, Bishop Lavis, Cape Town Ward 24, Elsiesriver, City of Cape Town, Western Cape, 7490, South Africa
- OpenStreetMap feature: https://www.openstreetmap.org/way/66024072
- Coordinates returned by Nominatim: -33.9718458, 18.6021125
- Facts source: https://en.wikipedia.org/wiki/Cape_Town_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:2013.01.03_Ciudad_del_Cabo,_ZA_(22).JPG (BlogDeBanderas, CC BY-SA 4.0)

### Adolfo Suárez Madrid-Barajas Airport (MAD), home region madrid

- Serves regions: madrid, el-escorial, aranjuez
- Address: Madrid, Comunidad de Madrid, 28042, España
- Nominatim query: Adolfo Suarez Madrid-Barajas Airport, Spain
- Nominatim returned: Aeropuerto Adolfo Suárez Madrid-Barajas, Aeropuerto, Barajas, Madrid, Comunidad de Madrid, 28042, España
- OpenStreetMap feature: https://www.openstreetmap.org/way/167025457
- Coordinates returned by Nominatim: 40.4952269, -3.5733733
- Facts source: https://en.wikipedia.org/wiki/Madrid%E2%80%93Barajas_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Terminal_4_del_aeropuerto_de_Madrid-Barajas,_Espa%C3%B1a,_2013-01-09,_DD_01.jpg (Diego Delso, CC BY-SA 3.0)

### Milan Linate Airport (LIN), home region milan

- Serves regions: milan, lake-como
- Address: Milan, Lombardia, 20138, Italia
- Nominatim query: Milan Linate Airport, Italy
- Nominatim returned: Aeroporto di Milano-Linate, Pista Ciclopedonale Gino Bartali, Metanopoli, Triulzo Superiore, Triulzo Inferiore, Triulzo, San Donato Milanese, Rodano, Milano, Lombardia, 20138, Italia
- OpenStreetMap feature: https://www.openstreetmap.org/relation/20187378
- Coordinates returned by Nominatim: 45.444205, 9.2778329
- Facts source: https://en.wikipedia.org/wiki/Milan_Linate_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Terminal_Linate.jpg (Saggittarius A, CC BY-SA 4.0)

### Milan Bergamo Airport (BGY), home region milan

- Serves regions: milan, lake-como
- Address: 13 Via Aeroporto, Orio al Serio, 24050, Italia
- Nominatim query: Aeroporto di Bergamo-Orio al Serio, Italy
- Nominatim returned: Aeroporto internazionale il Caravaggio di Bergamo-Orio al Serio, 13, Via Aeroporto, Orio al Serio, Bergamo, Lombardia, 24050, Italia
- OpenStreetMap feature: https://www.openstreetmap.org/way/74362857
- Coordinates returned by Nominatim: 45.6708936, 9.6987542
- Facts source: https://en.wikipedia.org/wiki/Milan_Bergamo_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Bergamo_airport.jpg (Arne Müseler, CC BY-SA 3.0 de)

### Salt Lake City International Airport (SLC), home region park-city

- Serves regions: park-city
- Address: 3920 Terminal Drive, Salt Lake City, Utah, 84122, United States
- Nominatim query: Salt Lake City International Airport, Utah
- Nominatim returned: Salt Lake City International Airport, 3920, Terminal Drive, Jordan Meadows, Salt Lake City, Salt Lake County, Utah, 84122, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/33005585
- Coordinates returned by Nominatim: 40.7900661, -111.9798985
- Facts source: https://en.wikipedia.org/wiki/Salt_Lake_City_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:SLC_airport,_2010.jpg (Doc Searls from Santa Barbara, USA, CC BY 2.0)

### Philadelphia International Airport (PHL), home region philly

- Serves regions: philly, villanova
- Address: 8000 Essington Avenue, Philadelphia, Pennsylvania, 19153, United States
- Nominatim query: Philadelphia International Airport, Pennsylvania
- Nominatim returned: Philadelphia International Airport, 8000, Essington Avenue, Philadelphia, Delaware County, Pennsylvania, 19153, United States
- OpenStreetMap feature: https://www.openstreetmap.org/way/113482644
- Coordinates returned by Nominatim: 39.875018, -75.2352128
- Facts source: https://en.wikipedia.org/wiki/Philadelphia_International_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Philadelphia_International_Airport.jpg (Andreas Praefcke, Public domain)

### Frankfurt-Hahn Airport (HHN), home region frankfurt

- Serves regions: frankfurt
- Address: Lautzenhausen, Rheinland-Pfalz, Deutschland
- Nominatim query: Frankfurt-Hahn Airport, Germany
- Nominatim returned: Hahn Airport, Lautzenhausen, Kirchberg (Hunsrück), Rhein-Hunsrück-Kreis, Rheinland-Pfalz, Deutschland
- OpenStreetMap feature: https://www.openstreetmap.org/relation/3936874
- Coordinates returned by Nominatim: 49.9446334, 7.2612103
- Facts source: https://en.wikipedia.org/wiki/Hahn_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Aerial_image_of_the_Frankfurt-Hahn_airport.jpg (Carsten Steger, CC BY-SA 4.0)

### Paris Charles de Gaulle Airport (CDG), home region paris

- Serves regions: paris
- Address: Tremblay-en-France, Ile-de-France, 93290, France
- Nominatim query: Aéroport de Paris-Charles-de-Gaulle, France
- Nominatim returned: Aéroport de Paris-Charles-de-Gaulle, Tremblay-en-France, Le Raincy, Seine-Saint-Denis, Île-de-France, France métropolitaine, 93290, France
- OpenStreetMap feature: https://www.openstreetmap.org/way/294032205
- Coordinates returned by Nominatim: 49.0068908, 2.571082
- Facts source: https://en.wikipedia.org/wiki/Paris_Charles_de_Gaulle_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Charles_de_Gaulle_Airport_terminal_2E.jpg (Syced, CC0)

### Paris Orly Airport (ORY), home region paris

- Serves regions: paris
- Address: Avenue Bernard Lathiere, Orly, Ile-de-France, 91200, France
- Nominatim query: Paris Orly Airport, France
- Nominatim returned: Aéroport de Paris-Orly, Avenue Bernard Lathière, Cataplas, Athis-Mons, Palaiseau, Essonne, Île-de-France, France métropolitaine, 91200, France
- OpenStreetMap feature: https://www.openstreetmap.org/relation/10867719
- Coordinates returned by Nominatim: 48.7300596, 2.3678313
- Facts source: https://en.wikipedia.org/wiki/Paris_Orly_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Orly_South_Terminal.jpg (Bair175, CC BY-SA 4.0)

### Paris Beauvais Airport (BVA), home region paris

- Serves regions: paris
- Address: Rue de Tilloy, Beauvais, Hauts-de-France, 60000, France
- Nominatim query: Paris Beauvais Airport, France
- Nominatim returned: Aéroport de Beauvais-Tillé, Rue de Tilloy, Zone des Champs Dolent, Argentine, Beauvais, Oise, Hauts-de-France, France métropolitaine, 60000, France
- OpenStreetMap feature: https://www.openstreetmap.org/way/42019302
- Coordinates returned by Nominatim: 49.4543222, 2.1116687
- Facts source: https://en.wikipedia.org/wiki/Beauvais%E2%80%93Till%C3%A9_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Beauvais_airport_2012_-_panoramio.jpg (Валерий Дед, CC BY 3.0)

### Zurich Airport (ZRH), home region switzerland

- Serves regions: switzerland
- Address: Im Brünnli, Glattbrugg, Zürich, 8058, Schweiz
- Nominatim query: Zurich Airport, Switzerland
- Nominatim returned: Flughafen Zürich, Im Brünnli, Glattpark, Glattbrugg, Opfikon, Bezirk Bülach, Zürich, 8058, Schweiz / Suisse / Svizzera / Svizra
- OpenStreetMap feature: https://www.openstreetmap.org/relation/13368029
- Coordinates returned by Nominatim: 47.4633881, 8.5533661
- Facts source: https://en.wikipedia.org/wiki/Zurich_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Aerial_view_of_the_Zurich_Airport,_April_2019.jpg (Henry Töpel, CC BY-SA 4.0)

### Geneva Airport (GVA), home region switzerland

- Serves regions: switzerland
- Address: Chemin Auguste-Vilbert, Le Grand-Saconnex, Genève, 1218, Schweiz
- Nominatim query: Geneva Airport, Switzerland
- Nominatim returned: Aéroport international de Genève, Chemin Auguste-Vilbert, Octagon, Le Grand-Saconnex, Genève, 1218, Schweiz / Suisse / Svizzera / Svizra
- OpenStreetMap feature: https://www.openstreetmap.org/relation/21154378
- Coordinates returned by Nominatim: 46.2377125, 6.1079823
- Facts source: https://en.wikipedia.org/wiki/Geneva_Airport
- Photo: https://commons.wikimedia.org/wiki/File:Geneva_airport_from_air.jpg (Schutz, CC BY-SA 3.0)

### EuroAirport Basel-Mulhouse-Freiburg (BSL), home region switzerland

- Serves regions: switzerland
- Address: Rue de Blotzheim, Hésingue, Grand Est, 68220, France
- Nominatim query: EuroAirport Basel-Mulhouse-Freiburg
- Nominatim returned: EuroAirport Bâle-Mulhouse-Fribourg, Rue de Blotzheim, Hésingue, Mulhouse, Haut-Rhin, Grand Est, France métropolitaine, 68220, France
- OpenStreetMap feature: https://www.openstreetmap.org/way/231093392
- Coordinates returned by Nominatim: 47.6032369, 7.5243481
- Facts source: https://en.wikipedia.org/wiki/EuroAirport_Basel%E2%80%93Mulhouse%E2%80%93Freiburg
- Photo: https://commons.wikimedia.org/wiki/File:Euroairport_from_the_air_(7262130986).jpg (Aero Icarus from Zürich, Switzerland, CC BY-SA 2.0)
