/**
 * More official-artwork entries (see official.ts). Each list is "Answer|Page title~" where:
 *   - the page title defaults to the answer, and is looked up on the given wiki, then on Wikipedia
 *   - a trailing "~" marks the entry medium difficulty, "~~" hard
 * If a page has no image, the wiki's search is used as a fallback (see source-official.ts).
 */
import { type OfficialSpec } from "./official";

function many(category: string, wiki: string, names: string[], wpFallback = true): OfficialSpec[] {
  return names.map((raw) => {
    const hard = raw.endsWith("~~");
    const medium = !hard && raw.endsWith("~");
    const clean = raw.replace(/~+$/, "");
    const [answer, page = answer] = clean.split("|");
    return {
      category,
      answer,
      alternates: [],
      difficulty: hard ? "hard" : medium ? "medium" : "easy",
      sources: [`${wiki}:${page}`, ...(wpFallback ? [`wp:${page}`] : [])],
    };
  });
}

const pokemon = (list: [string, number][]): OfficialSpec[] =>
  list.map(([answer, dex], i) => ({ category: "pokemon", answer, alternates: [], difficulty: dex <= 151 && i < 90 ? "easy" : "medium", sources: [`pokeapi:${dex}`] }));

export const OFFICIAL_MORE: OfficialSpec[] = [
  ...many("movie-characters", "sw", ["Boba Fett", "Han Solo", "Princess Leia|Leia Organa", "Luke Skywalker", "Obi-Wan Kenobi", "C-3PO", "BB-8", "Jabba the Hutt~", "Darth Maul~", "Din Djarin|Din Djarin~", "Grogu", "Kylo Ren~", "Ewok~"]),
  ...many("movie-characters", "dc", ["Wonder Woman|Diana of Themyscira (New Earth)", "Aquaman|Arthur Curry (New Earth)", "The Flash|Barry Allen (New Earth)", "Harley Quinn|Harleen Quinzel (New Earth)", "Catwoman|Selina Kyle (New Earth)", "Robin|Dick Grayson (New Earth)~", "Green Lantern|Hal Jordan (New Earth)~", "Lex Luthor|Lex Luthor (New Earth)~", "Bane|Bane (New Earth)~~"]),
  ...many("movie-characters", "hp", ["Hermione Granger", "Ron Weasley", "Albus Dumbledore", "Lord Voldemort", "Rubeus Hagrid", "Dobby", "Severus Snape~", "Hedwig~"]),
  ...many("movie-characters", "lotr", ["Frodo Baggins", "Gollum", "Legolas~", "Aragorn~", "Sauron~", "Samwise Gamgee~"]),
  ...many("movie-characters", "wiki", ["Forrest Gump", "Mary Poppins (character)|Mary Poppins", "Edward Scissorhands (character)|Edward Scissorhands", "Beetlejuice (character)|Beetlejuice", "Freddy Krueger", "Jason Voorhees", "Michael Myers (Halloween)|Michael Myers", "Chucky (Child's Play)|Chucky", "Pennywise the Dancing Clown|Pennywise", "Hannibal Lecter", "Dracula", "Frankenstein's monster", "James Bond (literary character)|James Bond", "John Wick (character)|John Wick~", "Rambo|John Rambo~", "RoboCop (character)|RoboCop", "Predator (alien)|Predator~", "Xenomorph", "Optimus Prime", "Bumblebee (Transformers)|Bumblebee", "Toothless (How to Train Your Dragon)|Toothless", "Puss in Boots (Shrek)|Puss in Boots", "Gru (Despicable Me)|Gru", "Po (Kung Fu Panda)|Po", "Tyrannosaurus|T. rex", "Neo (The Matrix)|Neo~", "Marty McFly~", "Slimer~", "Stay Puft Marshmallow Man~", "Dorothy Gale", "Tin Man (Oz)|Tin Man~", "Wicked Witch of the West~", "Scarecrow (Oz)|Scarecrow~", "Cowardly Lion~", "Ferris Bueller~~", "Napoleon Dynamite~~", "Dr. Emmett Brown|Doc Brown~", "Mad Max (character)|Mad Max~", "Pink Panther (character)|Pink Panther~"]),

  ...many("disney-pixar", "disney", ["Cinderella", "Snow White", "Aurora|Princess Aurora", "Ariel", "Belle", "Jasmine", "Pocahontas~", "Rapunzel", "Tiana", "Merida", "Anna", "Olaf", "Kristoff~", "Sven~", "Maui", "Mushu~", "Genie", "Jafar", "Scar", "Mufasa", "Nala", "Timon", "Pumbaa", "Rafiki~", "Ursula", "Maleficent", "Cruella de Vil", "Captain Hook", "Peter Pan", "Dumbo", "Bambi", "Thumper~", "Pinocchio", "Jiminy Cricket~", "Baloo", "Mowgli~", "Pluto", "Daisy Duck", "Chip 'n' Dale|Chip and Dale", "Tigger", "Piglet", "Eeyore", "Gaston~", "Beast|Prince Adam", "Hades~", "Hercules~", "Olaf", "Mirabel Madrigal~", "Judy Hopps", "Nick Wilde~", "Miguel Rivera|Miguel~", "Chip and Dale"]),
  ...many("disney-pixar", "pixar", ["Dory", "Nemo", "Marlin~", "WALL-E", "EVE|EVE (WALL-E)~", "Remy", "Sulley|James P. Sullivan", "Boo~", "Jessie", "Rex", "Hamm~", "Slinky Dog", "Mr. Potato Head", "Lotso~", "Forky", "Carl Fredricksen", "Russell~", "Dug~", "Joy", "Sadness~", "Anger~", "Mater", "Edna Mode~~", "Mr. Incredible|Bob Parr", "Elastigirl|Helen Parr", "Dash Parr~", "Syndrome~", "Bing Bong~"]),

  ...many("marvel", "marvel", ["Scarlet Witch|Wanda Maximoff (Earth-616)", "Vision|Vision (Earth-616)", "Falcon|Samuel Wilson (Earth-616)", "Winter Soldier|James Buchanan Barnes (Earth-616)", "War Machine|James Rhodes (Earth-616)~", "Nick Fury|Nicholas Fury (Earth-616)", "Rocket Raccoon|Rocket Raccoon (Earth-616)", "Star-Lord|Peter Quill (Earth-616)", "Gamora|Gamora (Earth-616)", "Drax|Drax the Destroyer (Earth-616)", "Nebula|Nebula (Earth-616)~", "Mantis|Mantis (Earth-616)~", "Wasp|Janet van Dyne (Earth-616)~", "Daredevil|Matthew Murdock (Earth-616)", "Punisher|Frank Castle (Earth-616)", "Ghost Rider|Johnathon Blaze (Earth-616)", "Luke Cage|Luke Cage (Earth-616)~", "Moon Knight|Marc Spector (Earth-616)~", "She-Hulk|Jennifer Walters (Earth-616)", "Ms. Marvel|Kamala Khan (Earth-616)", "Miles Morales|Miles Morales (Earth-1610)", "Spider-Gwen|Gwendolyn Stacy (Earth-65)~", "Green Goblin|Norman Osborn (Earth-616)", "Doctor Octopus|Otto Octavius (Earth-616)", "Sandman|William Baker (Earth-616)~", "Magneto|Erik Lehnsherr (Earth-616)", "Professor X|Charles Xavier (Earth-616)", "Cyclops|Scott Summers (Earth-616)", "Jean Grey|Jean Grey (Earth-616)", "Beast|Henry McCoy (Earth-616)", "Rogue|Anna Marie (Earth-616)", "Gambit|Remy LeBeau (Earth-616)", "Nightcrawler|Kurt Wagner (Earth-616)", "Colossus|Piotr Rasputin (Earth-616)~", "Mystique|Raven Darkholme (Earth-616)~", "Silver Surfer|Norrin Radd (Earth-616)", "Galactus|Galan (Earth-616)", "Doctor Doom|Victor von Doom (Earth-616)", "Mister Fantastic|Reed Richards (Earth-616)", "Invisible Woman|Susan Storm (Earth-616)~", "Human Torch|Jonathan Storm (Earth-616)~", "Thing|Benjamin Grimm (Earth-616)", "Kingpin|Wilson Fisk (Earth-616)", "Ultron|Ultron (Earth-616)", "Red Skull|Johann Schmidt (Earth-616)~", "Hela|Hela (Earth-616)~", "Namor|Namor McKenzie (Earth-616)~", "Blade|Eric Brooks (Earth-616)~", "Shang-Chi|Shang-Chi (Earth-616)~", "Hulk|Robert Bruce Banner (Earth-616)", "Iron Fist|Daniel Rand (Earth-616)~~", "Cable|Nathan Summers (Earth-616)~~", "Emma Frost|Emma Frost (Earth-616)~~", "Venom|Eddie Brock (Earth-616)"]),

  ...pokemon([
    ["Venusaur", 3], ["Ivysaur", 2], ["Charmeleon", 5], ["Wartortle", 8], ["Blastoise", 9], ["Caterpie", 10], ["Butterfree", 12], ["Weedle", 13], ["Pidgey", 16], ["Rattata", 19], ["Spearow", 21],
    ["Ekans", 23], ["Raichu", 26], ["Sandshrew", 27], ["Clefairy", 35], ["Vulpix", 37], ["Ninetales", 38], ["Zubat", 41], ["Oddish", 43], ["Paras", 46], ["Diglett", 50], ["Persian", 53], ["Golduck", 55],
    ["Mankey", 56], ["Growlithe", 58], ["Arcanine", 59], ["Poliwag", 60], ["Abra", 63], ["Alakazam", 65], ["Machop", 66], ["Machamp", 68], ["Bellsprout", 69], ["Tentacool", 72], ["Geodude", 74],
    ["Ponyta", 77], ["Rapidash", 78], ["Slowpoke", 79], ["Magnemite", 81], ["Farfetch'd", 83], ["Doduo", 84], ["Seel", 86], ["Grimer", 88], ["Shellder", 90], ["Gastly", 92], ["Haunter", 93],
    ["Onix", 95], ["Drowzee", 96], ["Krabby", 98], ["Voltorb", 100], ["Exeggutor", 103], ["Cubone", 104], ["Hitmonlee", 106], ["Lickitung", 108], ["Koffing", 109], ["Rhydon", 112], ["Chansey", 113],
    ["Tangela", 114], ["Kangaskhan", 115], ["Horsea", 116], ["Goldeen", 118], ["Staryu", 120], ["Starmie", 121], ["Mr. Mime", 122], ["Scyther", 123], ["Jynx", 124], ["Electabuzz", 125], ["Magmar", 126],
    ["Pinsir", 127], ["Tauros", 128], ["Magikarp", 129], ["Gyarados", 130], ["Ditto", 132], ["Vaporeon", 134], ["Jolteon", 135], ["Flareon", 136], ["Porygon", 137], ["Omanyte", 138], ["Kabuto", 140],
    ["Aerodactyl", 142], ["Articuno", 144], ["Zapdos", 145], ["Moltres", 146], ["Dratini", 147], ["Dragonite", 149], ["Mew", 151], ["Chikorita", 152], ["Cyndaquil", 155], ["Totodile", 158],
    ["Pichu", 172], ["Mareep", 179], ["Marill", 183], ["Sudowoodo", 185], ["Espeon", 196], ["Umbreon", 197], ["Wobbuffet", 202], ["Steelix", 208], ["Scizor", 212], ["Heracross", 214], ["Houndoom", 229],
    ["Tyranitar", 248], ["Lugia", 249], ["Ho-Oh", 250], ["Celebi", 251], ["Treecko", 252], ["Torchic", 255], ["Blaziken", 257], ["Mudkip", 258], ["Gardevoir", 282], ["Sableye", 302], ["Absol", 359],
    ["Kyogre", 382], ["Groudon", 383], ["Rayquaza", 384], ["Turtwig", 387], ["Chimchar", 390], ["Gible", 443], ["Garchomp", 445], ["Riolu", 447], ["Dialga", 483], ["Palkia", 484], ["Giratina", 487],
    ["Darkrai", 491], ["Arceus", 493], ["Snivy", 495], ["Tepig", 498], ["Oshawott", 501], ["Zoroark", 571], ["Reshiram", 643], ["Zekrom", 644], ["Chespin", 650], ["Fennekin", 653], ["Froakie", 656],
    ["Greninja", 658], ["Sylveon", 700], ["Rowlet", 722], ["Litten", 725], ["Popplio", 728], ["Lycanroc", 745], ["Mimikyu", 778], ["Grookey", 810], ["Scorbunny", 813], ["Cinderace", 815], ["Sobble", 816],
    ["Corviknight", 823], ["Sprigatito", 906], ["Fuecoco", 909], ["Quaxly", 912], ["Pawmi", 921],
  ]),

  ...many("cartoons", "looney", ["Daffy Duck", "Porky Pig", "Tweety", "Sylvester", "Road Runner", "Wile E. Coyote", "Elmer Fudd", "Yosemite Sam~", "Tasmanian Devil|Taz", "Pepé Le Pew~", "Foghorn Leghorn~", "Speedy Gonzales~", "Lola Bunny~"]),
  ...many("cartoons", "spongebob", ["Patrick Star", "Squidward Tentacles", "Mr. Krabs|Eugene H. Krabs", "Sandy Cheeks", "Plankton|Sheldon J. Plankton", "Gary the Snail|Gary"]),
  ...many("cartoons", "simpsons", ["Homer Simpson", "Bart Simpson", "Lisa Simpson", "Marge Simpson", "Maggie Simpson~", "Ned Flanders~", "Mr. Burns|Charles Montgomery Burns~"]),
  ...many("cartoons", "flint", ["Fred Flintstone", "Barney Rubble~", "Dino~", "Wilma Flintstone~"]),
  ...many("cartoons", "sanrio", ["My Melody", "Cinnamoroll", "Kuromi", "Pompompurin", "Keroppi~", "Badtz-Maru~"]),
  ...many("cartoons", "peanuts", ["Lucy van Pelt|Lucy", "Linus van Pelt|Linus", "Woodstock~", "Peppermint Patty~"]),
  ...many("cartoons", "muppet", ["Cookie Monster", "Oscar the Grouch", "Bert", "Ernie", "Count von Count|The Count", "Miss Piggy", "Fozzie Bear", "Gonzo"]),
  ...many("cartoons", "naruto", ["Naruto Uzumaki", "Sasuke Uchiha~", "Kakashi Hatake~"]),
  ...many("cartoons", "dragonball", ["Goku", "Vegeta~", "Piccolo~"]),
  ...many("cartoons", "onepiece", ["Monkey D. Luffy|Luffy", "Roronoa Zoro|Zoro~"]),
  ...many("cartoons", "ghibli", ["Totoro", "No-Face~", "Jiji|Jiji~"]),
  ...many("cartoons", "avatar", ["Aang", "Appa~", "Zuko~"]),
  ...many("cartoons", "adventure", ["Finn the Human|Finn", "Jake the Dog|Jake", "Princess Bubblegum~"]),
  ...many("cartoons", "gravity", ["Dipper Pines", "Mabel Pines~"]),
  ...many("cartoons", "ppg", ["Blossom~", "Bubbles~", "Buttercup~"]),
  ...many("cartoons", "fop", ["Timmy Turner~", "Cosmo~"]),
  ...many("cartoons", "mlp", ["Twilight Sparkle~", "Rainbow Dash~"]),
  ...many("cartoons", "paw", ["Chase|Chase", "Marshall~", "Skye~"]),
  ...many("cartoons", "bluey", ["Bluey Heeler|Bluey", "Bingo Heeler|Bingo"]),
  ...many("cartoons", "thomas", ["Thomas the Tank Engine|Thomas", "Percy~", "James~"]),
  ...many("cartoons", "dora", ["Dora the Explorer|Dora", "Boots the Monkey|Boots~", "Swiper~"]),
  ...many("cartoons", "tmnt", ["Leonardo~", "Michelangelo~", "Raphael~", "Donatello~"]),
  ...many("cartoons", "sailor", ["Sailor Moon|Usagi Tsukino"]),
  ...many("cartoons", "wiki", ["Woody Woodpecker", "Mr. Magoo~", "Care Bears", "Pingu~", "Hamtaro~", "Casper the Friendly Ghost|Casper", "Popeye", "Pink Panther|The Pink Panther~", "Rugrats~", "Dexter's Laboratory|Dexter (Dexter's Laboratory)~", "Ben 10~", "Teddy Ruxpin~~", "Inspector Gadget~", "Mighty Mouse~~", "He-Man~", "Optimus Prime|Optimus Prime", "Scooby-Doo|Scooby-Doo (character)", "Pinky and the Brain~", "Bluey|Bluey (TV series)"]),

  ...many("video-games", "mariowiki", ["Luigi", "Princess Peach", "Bowser", "Yoshi", "Toad", "Wario", "Waluigi~", "Koopa Troopa~", "Goomba", "Bullet Bill~", "Piranha Plant~", "Boo", "Diddy Kong~", "Rosalina~", "Super Mushroom", "Fire Flower~", "Super Star~", "Mario Kart|Mario Kart (series)~"]),
  ...many("video-games", "zelda", ["Princess Zelda|Zelda", "Ganondorf", "Epona~", "Navi~", "Master Sword~"]),
  ...many("video-games", "kirby", ["Meta Knight~", "King Dedede~"]),
  ...many("video-games", "sonic", ["Tails|Miles \"Tails\" Prower", "Knuckles the Echidna", "Dr. Eggman|Doctor Eggman", "Amy Rose~", "Shadow the Hedgehog~"]),
  ...many("video-games", "metroid", ["Samus Aran~"]),
  ...many("video-games", "acnh", ["Tom Nook~", "Isabelle~"]),
  ...many("video-games", "splatoon", ["Inkling~"]),
  ...many("video-games", "crash", ["Crash Bandicoot"]),
  ...many("video-games", "spyro", ["Spyro"]),
  ...many("video-games", "sf", ["Ryu", "Chun-Li~"]),
  ...many("video-games", "mk", ["Scorpion~", "Sub-Zero~"]),
  ...many("video-games", "fnaf", ["Freddy Fazbear~"]),
  ...many("video-games", "undertale", ["Sans~", "Flowey~~"]),
  ...many("video-games", "minecraft", ["Minecraft Steve|Steve", "Enderman~", "Minecraft Pig|Pig~", "Zombie~"]),
  ...many("video-games", "pacman", ["Blinky~", "Ms. Pac-Man~"]),
  ...many("video-games", "wiki", ["Mega Man~", "Q*bert~~", "Pong~", "Fortnite~", "Roblox~", "Rayman~~", "Crash Bandicoot", "Cortana~", "Solid Snake~~", "Kratos (God of War)|Kratos~", "Geralt of Rivia~~", "Pikmin~~", "Sackboy~~", "Chocobo~~", "Cloud Strife~~", "Animal Crossing~", "Zelda|The Legend of Zelda"]),

  ...many("tv-shows", "wiki", ["Wednesday (TV series)|Wednesday", "The Mandalorian", "The Office (American TV series)|The Office", "The Big Bang Theory", "The Walking Dead (TV series)|The Walking Dead", "The Addams Family", "Bluey (TV series)|Bluey", "PAW Patrol", "Thomas & Friends", "Mister Rogers' Neighborhood", "I Love Lucy", "Money Heist", "Dora the Explorer", "Blue's Clues", "Adventure Time", "Gravity Falls", "Rugrats", "Avatar: The Last Airbender", "Naruto", "One Piece", "Dragon Ball", "Sailor Moon", "Teenage Mutant Ninja Turtles", "Baywatch", "The Joy of Painting", "Bob the Builder~", "Peppa Pig", "Pokémon (TV series)|Pokémon", "Looney Tunes", "SpongeBob SquarePants", "Seinfeld", "Frasier~", "Cheers~", "Lost (TV series)|Lost~", "The Crown (TV series)|The Crown~", "Bridgerton~", "The Last of Us (TV series)|The Last of Us~", "House of the Dragon~"], false),
  ...many("tv-shows", "office", ["Michael Scott|Michael Scott"]),
  ...many("tv-shows", "bigbang", ["Sheldon Cooper"]),
  ...many("tv-shows", "walkingdead", ["Rick Grimes"]),
  ...many("tv-shows", "addams", ["Wednesday Addams"]),
  ...many("tv-shows", "paw", ["Chase"]),

  ...many("holiday-movies", "wiki", ["Klaus (2019 film)|Klaus", "Arthur Christmas", "The Santa Clause", "Jingle All the Way", "Love Actually", "The Holiday (film)|The Holiday", "Die Hard", "Gremlins", "Jack Frost (1998 film)|Jack Frost", "Fred Claus", "Elf (2003 film)|Elf", "Krampus (film)|Krampus", "Bad Santa", "The Muppet Christmas Carol", "A Charlie Brown Christmas", "How the Grinch Stole Christmas! (TV special)|How the Grinch Stole Christmas!", "Home Alone 2: Lost in New York|Home Alone 2", "Santa Claus Is Comin' to Town (film)|Santa Claus Is Comin' to Town", "The Year Without a Santa Claus", "Mickey's Christmas Carol", "The Snowman (1982 film)|The Snowman", "The Polar Express (film)|The Polar Express", "Christmas Vacation|National Lampoon's Christmas Vacation", "Four Christmases", "Noelle (film)|Noelle", "Olaf's Frozen Adventure", "The Nutcracker|The Nutcracker and the Four Realms"], false),
  ...many("holiday-movies", "xmas", ["Frosty the Snowman", "Rudolph the Red-Nosed Reindeer", "Santa Claus", "Heat Miser", "Snow Miser"]),
];
