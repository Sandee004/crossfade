import type {
  AlternativeCandidate,
  GuestLinkPart,
  Platform,
  SamplePlaylist,
  TrackItem,
  TrackStatus,
} from '../types';

export const COVER_IMAGES = {
  midnightPulse: '/src/assets/images/cover_midnight_pulse_1796159293632.jpg',
  analogSessions: '/src/assets/images/cover_analog_sessions_1796159295559.jpg',
  tokyoNights: '/src/assets/images/cover_tokyo_nights_1796159294565.jpg',
  grandArchive: '/src/assets/images/cover_grand_archive_1796159297008.jpg',
} as const;

interface RawTrackSeed {
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  status?: TrackStatus;
  reviewReason?: string;
  matchedTitle?: string;
  matchedChannelOrArtist?: string;
  alternatives?: Omit<AlternativeCandidate, 'id' | 'videoId'>[];
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatTotalDuration(totalSec: number): string {
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) {
    return `${hours} hr ${mins} min`;
  }
  return `${mins} min`;
}

function deterministicVideoId(seed: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let id = '';
  for (let i = 0; i < 11; i++) {
    hash = Math.imul(hash ^ (i * 31 + 17), 16777619);
    const idx = Math.abs(hash) % alphabet.length;
    id += alphabet[idx];
  }
  return id;
}

function hydrateTracks(prefix: string, seeds: RawTrackSeed[]): TrackItem[] {
  return seeds.map((seed, idx) => {
    const vid = deterministicVideoId(`${prefix}-${idx}-${seed.title}-${seed.artist}`);
    const alternatives: AlternativeCandidate[] | undefined = seed.alternatives?.map((alt, aIdx) => ({
      ...alt,
      id: `${prefix}-alt-${idx}-${aIdx}`,
      videoId: deterministicVideoId(`${prefix}-alt-${idx}-${aIdx}-${alt.title}`),
    }));

    return {
      id: `${prefix}-track-${idx + 1}`,
      index: idx + 1,
      title: seed.title,
      artist: seed.artist,
      album: seed.album,
      duration: formatSeconds(seed.durationSec),
      durationSec: seed.durationSec,
      status: seed.status ?? 'matched',
      matchedTitle: seed.matchedTitle ?? `${seed.title}`,
      matchedChannelOrArtist: seed.matchedChannelOrArtist ?? seed.artist,
      reviewReason: seed.reviewReason,
      videoId: vid,
      alternatives,
      resolved: false,
      removed: false,
    };
  });
}

const MIDNIGHT_CONCRETE_SEEDS: RawTrackSeed[] = [
  { title: 'Archangel', artist: 'Burial', album: 'Untrue', durationSec: 238 },
  { title: 'Two Thousand and Seventeen', artist: 'Four Tet', album: 'New Energy', durationSec: 252 },
  { title: 'Cirrus', artist: 'Bonobo', album: 'The North Borders', durationSec: 352 },
  { title: 'Kiasmos — Looped', artist: 'Kiasmos', album: 'Kiasmos', durationSec: 361 },
  { title: 'Breathe', artist: 'Télépopmusik', album: 'Genetic World', durationSec: 279 },
  {
    title: 'Opal (Four Tet Remix)',
    artist: 'Bicep',
    album: 'Opal',
    durationSec: 494,
    status: 'review',
    reviewReason: 'Matched 6:08 Radio Edit instead of 8:14 Full Remix',
    matchedTitle: 'Bicep - Opal (Four Tet Remix) [Radio Edit]',
    matchedChannelOrArtist: 'Ninja Tune',
    alternatives: [
      {
        title: 'Bicep - Opal (Four Tet Remix) [Official Audio]',
        channelOrArtist: 'Bicep — Topic',
        duration: '8:14',
        note: 'Exact duration match',
      },
      {
        title: 'Bicep - Opal (Four Tet Remix) [Live at Printworks]',
        channelOrArtist: 'Bicep Official',
        duration: '7:48',
        note: 'Live recording',
      },
      {
        title: 'Bicep - Opal (Original Mix)',
        channelOrArtist: 'Ninja Tune',
        duration: '5:08',
        note: 'Original album cut',
      },
    ],
  },
  { title: 'A New Error', artist: 'Moderat', album: 'Moderat', durationSec: 367 },
  { title: 'Emerald Rush', artist: 'Jon Hopkins', album: 'Singularity', durationSec: 336 },
  { title: 'Windowlicker', artist: 'Aphex Twin', album: 'Windowlicker', durationSec: 367 },
  { title: 'Dayvan Cowboy', artist: 'Boards of Canada', album: 'The Campfire Headphase', durationSec: 300 },
  { title: 'Losing You', artist: 'Solomun', album: 'Kackvogel EP', durationSec: 412 },
  { title: 'Midnight City', artist: 'M83', album: 'Hurry Up, We’re Dreaming', durationSec: 243 },
  { title: 'Nights Off', artist: 'Siriusmo', album: 'Mosaik', durationSec: 229 },
  {
    title: 'Glue',
    artist: 'Bicep',
    album: 'Bicep',
    durationSec: 269,
    status: 'review',
    reviewReason: 'Matched official music video with 18s intro',
    matchedTitle: 'Bicep | Glue (Official Video)',
    matchedChannelOrArtist: 'Ninja Tune',
    alternatives: [
      {
        title: 'Glue (Official Audio)',
        channelOrArtist: 'Bicep — Topic',
        duration: '4:29',
        note: 'Clean studio audio',
      },
      {
        title: 'Glue (Live at Glastonbury)',
        channelOrArtist: 'BBC Music',
        duration: '5:12',
        note: 'Festival recording',
      },
    ],
  },
  { title: 'Odessa', artist: 'Caribou', album: 'Swim', durationSec: 315 },
  { title: 'Teardrop', artist: 'Massive Attack', album: 'Mezzanine', durationSec: 330 },
  { title: 'Kiara', artist: 'Bonobo', album: 'Black Sands', durationSec: 230 },
  { title: 'Xtal', artist: 'Aphex Twin', album: 'Selected Ambient Works 85–92', durationSec: 294 },
  { title: 'Shelter', artist: 'The xx', album: 'xx', durationSec: 270 },
  { title: 'Bad Kingdom', artist: 'Moderat', album: 'II', durationSec: 263 },
  { title: 'Singing in the Rain', artist: 'Röyksopp', album: 'Senior', durationSec: 266 },
  { title: 'Open Eye Signal', artist: 'Jon Hopkins', album: 'Immunity', durationSec: 468 },
  { title: 'Everything In Its Right Place', artist: 'Radiohead', album: 'Kid A', durationSec: 251 },
  { title: 'Kusanagi', artist: 'ODESZA', album: 'In Return', durationSec: 208 },
];

const ANALOG_SESSIONS_SEEDS: RawTrackSeed[] = [
  { title: 'Holocene (Live Studio Session)', artist: 'Bon Iver', album: 'Bon Iver, Bon Iver', durationSec: 336 },
  { title: 'Pink Moon', artist: 'Nick Drake', album: 'Pink Moon', durationSec: 125 },
  { title: 'Motion Sickness', artist: 'Phoebe Bridgers', album: 'Stranger in the Alps', durationSec: 229 },
  {
    title: 'Myth (KEXP Live Acoustic)',
    artist: 'Beach House',
    album: 'Bloom',
    durationSec: 258,
    status: 'review',
    reviewReason: 'KEXP live upload matched to studio album master',
    matchedTitle: 'Myth',
    matchedChannelOrArtist: 'Beach House',
    alternatives: [
      {
        title: 'Myth (Album Master)',
        channelOrArtist: 'Beach House · Bloom',
        duration: '4:18',
        note: 'Official studio release',
      },
      {
        title: 'Myth — iTunes Session',
        channelOrArtist: 'Beach House',
        duration: '4:24',
        note: 'Closest live studio cut',
      },
    ],
  },
  { title: 'Cherry Wine (Live)', artist: 'Hozier', album: 'Hozier', durationSec: 240 },
  { title: 'White Winter Hymnal', artist: 'Fleet Foxes', album: 'Fleet Foxes', durationSec: 147 },
  { title: 'Between the Bars', artist: 'Elliott Smith', album: 'Either/Or', durationSec: 141 },
  { title: 'Rivers and Roads', artist: 'The Head and the Heart', album: 'The Head and the Heart', durationSec: 284 },
  { title: 'To Build a Home', artist: 'The Cinematic Orchestra', album: 'Ma Fleur', durationSec: 370 },
  { title: 'Mystery of Love', artist: 'Sufjan Stevens', album: 'Call Me By Your Name', durationSec: 248 },
  { title: 'Re: Stacks', artist: 'Bon Iver', album: 'For Emma, Forever Ago', durationSec: 401 },
  {
    title: 'Canyon Moon (Unreleased Porch Tape)',
    artist: 'Adrianne Lenker',
    album: 'Songs',
    durationSec: 196,
    status: 'unmatched',
    reviewReason: 'Bootleg YouTube recording has no official Spotify release',
    matchedTitle: 'Not found on Spotify',
    matchedChannelOrArtist: 'No exact catalog release',
    alternatives: [
      {
        title: 'anything',
        channelOrArtist: 'Adrianne Lenker · songs',
        duration: '3:22',
        note: 'Same recording session',
      },
      {
        title: 'two reverse',
        channelOrArtist: 'Adrianne Lenker · songs',
        duration: '3:33',
        note: 'Similar acoustic track',
      },
    ],
  },
  { title: 'Harvest Moon', artist: 'Neil Young', album: 'Harvest Moon', durationSec: 303 },
  { title: 'Such Great Heights', artist: 'Iron & Wine', album: 'Around the Well', durationSec: 250 },
  { title: 'Landslide', artist: 'Fleetwood Mac', album: 'Fleetwood Mac', durationSec: 199 },
  { title: 'Heartbeats', artist: 'José González', album: 'Veneer', durationSec: 160 },
  { title: 'The Night We Met', artist: 'Lord Huron', album: 'Strange Trails', durationSec: 208 },
  { title: 'Blackbird', artist: 'The Beatles', album: 'The Beatles (White Album)', durationSec: 138 },
  {
    title: 'Nude (From the Basement)',
    artist: 'Radiohead',
    album: 'In Rainbows',
    durationSec: 255,
    status: 'review',
    reviewReason: 'Live session matched to standard In Rainbows track',
    matchedTitle: 'Nude',
    matchedChannelOrArtist: 'Radiohead',
    alternatives: [
      {
        title: 'Nude (In Rainbows Studio)',
        channelOrArtist: 'Radiohead',
        duration: '4:15',
        note: 'Studio album version',
      },
      {
        title: 'Nude (Early Band Version)',
        channelOrArtist: 'Radiohead',
        duration: '4:31',
        note: 'Alternate studio recording',
      },
    ],
  },
  { title: 'Angeles', artist: 'Elliott Smith', album: 'Either/Or', durationSec: 176 },
  { title: 'Skinny Love', artist: 'Bon Iver', album: 'For Emma, Forever Ago', durationSec: 238 },
  { title: 'Fast Car', artist: 'Tracy Chapman', album: 'Tracy Chapman', durationSec: 296 },
  { title: 'First Day of My Life', artist: 'Bright Eyes', album: 'I’m Wide Awake, It’s Morning', durationSec: 188 },
  { title: 'Bloom', artist: 'The Paper Kites', album: 'Woodland', durationSec: 210 },
  { title: 'Naked As We Came', artist: 'Iron & Wine', album: 'Our Endless Numbered Days', durationSec: 153 },
  { title: 'Paul', artist: 'Big Thief', album: 'Masterpiece', durationSec: 184 },
  { title: 'Blue Ridge Mountains', artist: 'Fleet Foxes', album: 'Fleet Foxes', durationSec: 264 },
  { title: 'Fourth of July', artist: 'Sufjan Stevens', album: 'Carrie & Lowell', durationSec: 279 },
];

const TOKYO_NIGHTS_SEEDS: RawTrackSeed[] = [
  { title: 'Plastic Love', artist: 'Mariya Takeuchi', album: 'Variety', durationSec: 293 },
  { title: 'Stay With Me (Mayonaka no Door)', artist: 'Miki Matsubara', album: 'Pocket Park', durationSec: 312 },
  { title: 'Remember Summer Days', artist: 'Anri', album: 'Timely!!', durationSec: 296 },
  { title: 'Ride on Time', artist: 'Tatsuro Yamashita', album: 'Ride on Time', durationSec: 355 },
  { title: 'Bay City', artist: 'Junko Yagami', album: 'Communication', durationSec: 254 },
  {
    title: '4:00 A.M.',
    artist: 'Taeko Onuki',
    album: 'Mignonne',
    durationSec: 334,
    status: 'review',
    reviewReason: 'Matched 2018 Vinyl Remaster (3s duration delta)',
    matchedTitle: 'Taeko Onuki - 4:00 A.M. (2018 Remaster)',
    matchedChannelOrArtist: 'Taeko Onuki — Topic',
    alternatives: [
      {
        title: '4:00 A.M. (2018 Remaster)',
        channelOrArtist: 'Taeko Onuki — Topic',
        duration: '5:37',
        note: 'High-res remaster',
      },
      {
        title: '4:00 A.M. (1978 Original Master)',
        channelOrArtist: 'RCA Japan Archive',
        duration: '5:34',
        note: 'Original release',
      },
    ],
  },
  { title: 'Midnight Pretenders', artist: 'Tomoko Aran', album: 'Fuyü-Kükan', durationSec: 342 },
  { title: 'Dress Down', artist: 'Kaoru Akimoto', album: 'Cologne', durationSec: 253 },
  { title: 'Telephone Number', artist: 'Junko Ohashi', album: 'Magical', durationSec: 248 },
  { title: 'Sparkle', artist: 'Tatsuro Yamashita', album: 'For You', durationSec: 255 },
  { title: 'Windy Summer', artist: 'Anri', album: 'Timely!!', durationSec: 247 },
  { title: 'Fantasy', artist: 'Meiko Nakahara', album: '2時までのシンデレラ', durationSec: 229 },
  { title: 'Last Summer Whisper', artist: 'Anri', album: 'Heaven Beach', durationSec: 301 },
  { title: 'I Can’t Stop the Loneliness', artist: 'Anri', album: 'Timely!!', durationSec: 263 },
  { title: 'Tasogare', artist: 'Mai Yamane', album: 'Tasogare', durationSec: 227 },
  { title: 'Just a Joke', artist: 'Yurie Kokubu', album: 'Relief 72 Hours', durationSec: 196 },
  { title: 'Flyday Chinatown', artist: 'Yasuha', album: 'Transit', durationSec: 207 },
  { title: 'Shyness Boy', artist: 'Anri', album: 'Timely!!', durationSec: 196 },
];

// Curated 112-track crate-digging archive to showcase multi-part guest YouTube splitting (Parts 1, 2, 3)
const ARCHIVE_EXTRA_TRACKS: RawTrackSeed[] = [
  { title: 'Redbone', artist: 'Childish Gambino', album: 'Awaken, My Love!', durationSec: 326 },
  { title: 'Nights', artist: 'Frank Ocean', album: 'Blonde', durationSec: 307 },
  { title: 'Nude', artist: 'Radiohead', album: 'In Rainbows', durationSec: 255 },
  { title: 'Electric Feel', artist: 'MGMT', album: 'Oracular Spectacular', durationSec: 229 },
  { title: 'Tame Impala — Let It Happen', artist: 'Tame Impala', album: 'Currents', durationSec: 467 },
  { title: 'Dreams', artist: 'Fleetwood Mac', album: 'Rumours', durationSec: 257 },
  { title: 'Lovely Day', artist: 'Bill Withers', album: 'Menagerie', durationSec: 254 },
  { title: 'Them Changes', artist: 'Thundercat', album: 'Drunk', durationSec: 188 },
  { title: 'Feels Like We Only Go Backwards', artist: 'Tame Impala', album: 'Lonerism', durationSec: 192 },
  { title: 'Cranes in the Sky', artist: 'Solange', album: 'A Seat at the Table', durationSec: 250 },
  { title: 'Get Lucky', artist: 'Daft Punk', album: 'Random Access Memories', durationSec: 369 },
  { title: 'Digital Love', artist: 'Daft Punk', album: 'Discovery', durationSec: 301 },
  { title: 'Do I Wanna Know?', artist: 'Arctic Monkeys', album: 'AM', durationSec: 272 },
  { title: 'Breezeblocks', artist: 'alt-J', album: 'An Awesome Wave', durationSec: 227 },
  { title: 'Borderline', artist: 'Tame Impala', album: 'The Slow Rush', durationSec: 237 },
  { title: 'September', artist: 'Earth, Wind & Fire', album: 'The Best of Earth, Wind & Fire', durationSec: 215 },
  { title: 'Golden Hour', artist: 'JVKE', album: 'this is what ____ feels like', durationSec: 209 },
  { title: 'Best Part (feat. H.E.R.)', artist: 'Daniel Caesar', album: 'Freudian', durationSec: 209 },
  { title: 'Pink + White', artist: 'Frank Ocean', album: 'Blonde', durationSec: 184 },
  { title: 'Gooey', artist: 'Glass Animals', album: 'ZABA', durationSec: 289 },
  { title: 'Chamber of Reflection', artist: 'Mac DeMarco', album: 'Salad Days', durationSec: 231 },
  { title: 'Space Song', artist: 'Beach House', album: 'Depression Cherry', durationSec: 320 },
  { title: 'Instant Crush', artist: 'Daft Punk & Julian Casablancas', album: 'Random Access Memories', durationSec: 337 },
  { title: 'Feel It Still', artist: 'Portugal. The Man', album: 'Woodstock', durationSec: 163 },
  { title: 'Come Away With Me', artist: 'Norah Jones', album: 'Come Away With Me', durationSec: 198 },
  { title: 'Put Your Records On', artist: 'Corinne Bailey Rae', album: 'Corinne Bailey Rae', durationSec: 215 },
  { title: 'Valerie', artist: 'Mark Ronson & Amy Winehouse', album: 'Version', durationSec: 219 },
  { title: 'Superstition', artist: 'Stevie Wonder', album: 'Talking Book', durationSec: 266 },
  { title: 'Sir Duke', artist: 'Stevie Wonder', album: 'Songs in the Key of Life', durationSec: 234 },
  { title: 'What’s Going On', artist: 'Marvin Gaye', album: 'What’s Going On', durationSec: 233 },
  { title: 'Ain’t No Sunshine', artist: 'Bill Withers', album: 'Just as I Am', durationSec: 125 },
  { title: 'Sittin’ On The Dock of the Bay', artist: 'Otis Redding', album: 'The Dock of the Bay', durationSec: 163 },
  { title: 'So What', artist: 'Miles Davis', album: 'Kind of Blue', durationSec: 562 },
  { title: 'Take Five', artist: 'The Dave Brubeck Quartet', album: 'Time Out', durationSec: 324 },
  { title: 'Autumn Leaves', artist: 'Chet Baker', album: 'Chet in Paris', durationSec: 282 },
  { title: 'In a Sentimental Mood', artist: 'Duke Ellington & John Coltrane', album: 'Duke Ellington & John Coltrane', durationSec: 256 },
  { title: 'My Favorite Things', artist: 'John Coltrane', album: 'My Favorite Things', durationSec: 821 },
  { title: 'Luv (sic.) Pt. 3', artist: 'Nujabes feat. Shing02', album: 'Modal Soul', durationSec: 336 },
  { title: 'Feather', artist: 'Nujabes', album: 'Modal Soul', durationSec: 175 },
  { title: 'Aruarian Dance', artist: 'Nujabes', album: 'Samurai Champloo Music Record', durationSec: 250 },
  { title: 'Electric Relaxation', artist: 'A Tribe Called Quest', album: 'Midnight Marauders', durationSec: 226 },
  { title: 'Accordion', artist: 'Madvillain', album: 'Madvillainy', durationSec: 118 },
  { title: '93 ’Til Infinity', artist: 'Souls of Mischief', album: '93 ’Til Infinity', durationSec: 286 },
  { title: 'N.Y. State of Mind', artist: 'Nas', album: 'Illmatic', durationSec: 294 },
  { title: 'C.R.E.A.M.', artist: 'Wu-Tang Clan', album: 'Enter the Wu-Tang', durationSec: 252 },
  { title: 'The Less I Know The Better', artist: 'Tame Impala', album: 'Currents', durationSec: 216 },
  { title: 'Reckoner', artist: 'Radiohead', album: 'In Rainbows', durationSec: 290 },
  { title: 'Weird Fishes / Arpeggi', artist: 'Radiohead', album: 'In Rainbows', durationSec: 318 },
  { title: 'Jigsaw Falling Into Place', artist: 'Radiohead', album: 'In Rainbows', durationSec: 249 },
  { title: '1979', artist: 'The Smashing Pumpkins', album: 'Mellon Collie', durationSec: 266 },
  { title: 'Everlong', artist: 'Foo Fighters', album: 'The Colour and the Shape', durationSec: 250 },
  { title: 'Disorder', artist: 'Joy Division', album: 'Unknown Pleasures', durationSec: 212 },
  { title: 'Just Like Heaven', artist: 'The Cure', album: 'Kiss Me, Kiss Me, Kiss Me', durationSec: 212 },
  { title: 'Bizarre Love Triangle', artist: 'New Order', album: 'Brotherhood', durationSec: 262 },
  { title: 'There Is a Light That Never Goes Out', artist: 'The Smiths', album: 'The Queen Is Dead', durationSec: 244 },
  { title: 'Pictures of You', artist: 'The Cure', album: 'Disintegration', durationSec: 448 },
  { title: 'Fade Into You', artist: 'Mazzy Star', album: 'So Tonight That I Might See', durationSec: 295 },
  { title: 'Heaven or Las Vegas', artist: 'Cocteau Twins', album: 'Heaven or Las Vegas', durationSec: 298 },
  { title: 'When You Sleep', artist: 'my bloody valentine', album: 'loveless', durationSec: 251 },
  { title: 'Glory Box', artist: 'Portishead', album: 'Dummy', durationSec: 306 },
  { title: 'Roads', artist: 'Portishead', album: 'Dummy', durationSec: 304 },
  { title: 'Angel', artist: 'Massive Attack', album: 'Mezzanine', durationSec: 379 },
  { title: 'Porcelain', artist: 'Moby', album: 'Play', durationSec: 241 },
  { title: 'La Femme d’Argent', artist: 'Air', album: 'Moon Safari', durationSec: 430 },
  { title: 'Kelly Watch the Stars', artist: 'Air', album: 'Moon Safari', durationSec: 224 },
  { title: 'Around the World', artist: 'Daft Punk', album: 'Homework', durationSec: 429 },
  { title: 'Voyager', artist: 'Daft Punk', album: 'Discovery', durationSec: 227 },
  { title: 'Something About Us', artist: 'Daft Punk', album: 'Discovery', durationSec: 231 },
  { title: 'Music Sounds Better With You', artist: 'Stardust', album: 'Single', durationSec: 261 },
  { title: 'Lady (Hear Me Tonight)', artist: 'Modjo', album: 'Modjo', durationSec: 307 },
  { title: 'Inspector Norse', artist: 'Todd Terje', album: 'It’s Album Time', durationSec: 401 },
  { title: 'Gosh', artist: 'Jamie xx', album: 'In Colour', durationSec: 291 },
  { title: 'Loud Places', artist: 'Jamie xx feat. Romy', album: 'In Colour', durationSec: 283 },
  { title: 'Intro', artist: 'The xx', album: 'xx', durationSec: 127 },
  { title: 'Crystalised', artist: 'The xx', album: 'xx', durationSec: 201 },
  { title: 'Sunset', artist: 'The Midnight', album: 'Endless Summer', durationSec: 276 },
  { title: 'Nightcall', artist: 'Kavinsky', album: 'OutRun', durationSec: 258 },
  { title: 'A Real Hero', artist: 'College & Electric Youth', album: 'Drive OST', durationSec: 267 },
  { title: 'Resonance', artist: 'Home', album: 'Odyssey', durationSec: 212 },
  { title: 'After Dark', artist: 'Mr.Kitty', album: 'Time', durationSec: 257 },
  { title: 'Little Dark Age', artist: 'MGMT', album: 'Little Dark Age', durationSec: 299 },
  { title: 'Kids', artist: 'MGMT', album: 'Oracular Spectacular', durationSec: 302 },
  { title: '1901', artist: 'Phoenix', album: 'Wolfgang Amadeus Phoenix', durationSec: 193 },
  { title: 'Lisztomania', artist: 'Phoenix', album: 'Wolfgang Amadeus Phoenix', durationSec: 241 },
  { title: 'Walking on a Dream', artist: 'Empire of the Sun', album: 'Walking on a Dream', durationSec: 198 },
  { title: 'A-Punk', artist: 'Vampire Weekend', album: 'Vampire Weekend', durationSec: 137 },
  { title: 'Step', artist: 'Vampire Weekend', album: 'Modern Vampires of the City', durationSec: 251 },
  { title: 'Float On', artist: 'Modest Mouse', album: 'Good News for People Who Love Bad News', durationSec: 208 },
  { title: 'Two Weeks', artist: 'Grizzly Bear', album: 'Veckatimest', durationSec: 243 },
  { title: 'Elephant', artist: 'Tame Impala', album: 'Lonerism', durationSec: 211 },
  { title: 'Someday', artist: 'The Strokes', album: 'Is This It', durationSec: 183 },
  { title: 'Reptilia', artist: 'The Strokes', album: 'Room on Fire', durationSec: 219 },
  { title: 'Ode to the Mets', artist: 'The Strokes', album: 'The New Abnormal', durationSec: 351 },
  { title: 'Obstacle 1', artist: 'Interpol', album: 'Turn On the Bright Lights', durationSec: 251 },
  { title: 'PDA', artist: 'Interpol', album: 'Turn On the Bright Lights', durationSec: 300 },
  { title: 'Maps', artist: 'Yeah Yeah Yeahs', album: 'Fever to Tell', durationSec: 219 },
  { title: 'Young Folks', artist: 'Peter Bjorn and John', album: 'Writer’s Block', durationSec: 276 },
  { title: 'Take Me Out', artist: 'Franz Ferdinand', album: 'Franz Ferdinand', durationSec: 237 },
  { title: 'Time to Pretend', artist: 'MGMT', album: 'Oracular Spectacular', durationSec: 261 },
  { title: 'Riptide', artist: 'Vance Joy', album: 'Dream Your Life Away', durationSec: 204 },
  { title: 'Sweater Weather', artist: 'The Neighbourhood', album: 'I Love You.', durationSec: 240 },
  { title: '505', artist: 'Arctic Monkeys', album: 'Favourite Worst Nightmare', durationSec: 253 },
  { title: 'Fluorescent Adolescent', artist: 'Arctic Monkeys', album: 'Favourite Worst Nightmare', durationSec: 173 },
  { title: 'R U Mine?', artist: 'Arctic Monkeys', album: 'AM', durationSec: 201 },
  { title: 'Somebody Else', artist: 'The 1975', album: 'I like it when you sleep', durationSec: 347 },
  { title: 'Robbers', artist: 'The 1975', album: 'The 1975', durationSec: 254 },
  { title: 'Lovers Rock', artist: 'TV Girl', album: 'French Exit', durationSec: 213 },
  { title: 'Not Allowed', artist: 'TV Girl', album: 'Who Really Cares', durationSec: 167 },
  {
    title: 'Show Me How (Extended 12")',
    artist: 'Men I Trust',
    album: 'Oncle Jazz',
    durationSec: 231,
    status: 'review',
    reviewReason: 'Matched standard album edit instead of 12" vinyl mix',
    matchedTitle: 'Men I Trust - Show Me How',
    matchedChannelOrArtist: 'Men I Trust',
    alternatives: [
      {
        title: 'Men I Trust - Show Me How (Album Version)',
        channelOrArtist: 'Men I Trust',
        duration: '3:35',
        note: 'Official album release',
      },
      {
        title: 'Men I Trust - Show Me How (Garage Session)',
        channelOrArtist: 'Men I Trust',
        duration: '3:52',
        note: 'Live studio cut',
      },
    ],
  },
  {
    title: 'Lauren (Live in Montreal)',
    artist: 'Men I Trust',
    album: 'Forever Live Sessions',
    durationSec: 224,
    status: 'review',
    reviewReason: 'Matched studio cut instead of Forever Live Sessions recording',
    matchedTitle: 'Men I Trust - Lauren',
    matchedChannelOrArtist: 'Men I Trust',
    alternatives: [
      {
        title: 'Men I Trust - Lauren (Forever Live Sessions)',
        channelOrArtist: 'Men I Trust',
        duration: '3:44',
        note: 'Exact live version',
      },
      {
        title: 'Men I Trust - Lauren (Official Audio)',
        channelOrArtist: 'Men I Trust',
        duration: '3:17',
        note: 'Original studio mix',
      },
    ],
  },
  { title: 'Numb', artist: 'Men I Trust', album: 'Oncle Jazz', durationSec: 218 },
  { title: 'Say Can You Hear', artist: 'Men I Trust', album: 'Oncle Jazz', durationSec: 193 },
];

const midnightTracks = hydrateTracks('midnight', MIDNIGHT_CONCRETE_SEEDS);
const analogTracks = hydrateTracks('analog', ANALOG_SESSIONS_SEEDS);
const tokyoTracks = hydrateTracks('tokyo', TOKYO_NIGHTS_SEEDS);
const archiveTracks = hydrateTracks('archive', ARCHIVE_EXTRA_TRACKS);

export const SAMPLE_PLAYLISTS: SamplePlaylist[] = [
  {
    id: 'midnight-concrete',
    title: 'Midnight Concrete',
    curator: 'Noah Vance',
    sourcePlatform: 'spotify',
    url: 'https://open.spotify.com/playlist/4mR9xL2vK8nQ3wT6yH1pJc',
    coverUrl: COVER_IMAGES.midnightPulse,
    description: 'Deep electronic, ambient house & nocturnal club textures',
    totalDuration: formatTotalDuration(midnightTracks.reduce((s, t) => s + t.durationSec, 0)),
    trackCount: midnightTracks.length,
    tracks: midnightTracks,
  },
  {
    id: 'analog-sessions',
    title: 'Studio Tape Sessions',
    curator: 'Maren Lindqvist',
    sourcePlatform: 'youtube',
    url: 'https://www.youtube.com/playlist?list=PL8rK4mNx2pV9qL7wT3cH6yB',
    coverUrl: COVER_IMAGES.analogSessions,
    description: 'Unplugged studio recordings, acoustic folk & intimate rooms',
    totalDuration: formatTotalDuration(analogTracks.reduce((s, t) => s + t.durationSec, 0)),
    trackCount: analogTracks.length,
    tracks: analogTracks,
  },
  {
    id: 'grand-archive',
    title: 'All-Time Vinyl Archive',
    curator: 'Crate Collective',
    sourcePlatform: 'spotify',
    url: 'https://open.spotify.com/playlist/7kW2vN9bQ4mR6tY8xP1cLs',
    coverUrl: COVER_IMAGES.grandArchive,
    description: '112-track marathon — demonstrates automatic 3-part guest YouTube splitting',
    totalDuration: formatTotalDuration(archiveTracks.reduce((s, t) => s + t.durationSec, 0)),
    trackCount: archiveTracks.length,
    tracks: archiveTracks,
  },
  {
    id: 'tokyo-nights',
    title: 'Tokyo Rain, 2 AM',
    curator: 'Kenji Sato',
    sourcePlatform: 'spotify',
    url: 'https://open.spotify.com/playlist/2nP8cV5kM3rL9qW1xT4bFd',
    coverUrl: COVER_IMAGES.tokyoNights,
    cropTight: true,
    description: '1980s city pop, midnight funk & analog synth grooves',
    totalDuration: formatTotalDuration(tokyoTracks.reduce((s, t) => s + t.durationSec, 0)),
    trackCount: tokyoTracks.length,
    tracks: tokyoTracks,
  },
];

export function buildGuestYouTubeParts(tracks: TrackItem[], chunkSize = 50): GuestLinkPart[] {
  const activeTracks = tracks.filter((t) => !t.removed && t.status !== 'unmatched');
  if (activeTracks.length === 0) return [];

  const parts: GuestLinkPart[] = [];
  for (let i = 0; i < activeTracks.length; i += chunkSize) {
    const slice = activeTracks.slice(i, i + chunkSize);
    const totalSec = slice.reduce((sum, t) => sum + t.durationSec, 0);
    const ids = slice.map((t) => t.videoId).join(',');
    parts.push({
      partNumber: parts.length + 1,
      startIndex: i + 1,
      endIndex: i + slice.length,
      trackCount: slice.length,
      url: `https://www.youtube.com/watch_videos?video_ids=${ids}`,
      durationLabel: formatTotalDuration(totalSec),
    });
  }
  return parts;
}

export function detectPlatformFromUrl(input: string): Platform | null {
  const lowered = input.toLowerCase().trim();
  if (lowered.includes('spotify.com') || lowered.startsWith('spotify:')) {
    return 'spotify';
  }
  if (lowered.includes('youtube.com') || lowered.includes('youtu.be') || lowered.includes('music.youtube')) {
    return 'youtube';
  }
  return null;
}

export function validatePlaylistUrl(
  rawInput: string,
  expectedPlatform: Platform
): { valid: boolean; error?: string; detectedPlatform?: Platform } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: `Paste a ${expectedPlatform === 'spotify' ? 'Spotify' : 'YouTube'} playlist link or pick a sample deck below.`,
    };
  }

  const detected = detectPlatformFromUrl(trimmed);
  if (!detected) {
    return {
      valid: false,
      error: 'Enter a valid Spotify (open.spotify.com/playlist/...) or YouTube (youtube.com/playlist?list=...) link.',
    };
  }

  return { valid: true, detectedPlatform: detected };
}

export function resolvePlaylistFromInput(
  rawInput: string,
  sourcePlatform: Platform
): SamplePlaylist {
  const trimmed = rawInput.trim();
  const exactMatch = SAMPLE_PLAYLISTS.find(
    (p) => p.url.toLowerCase() === trimmed.toLowerCase()
  );
  if (exactMatch) {
    return {
      ...exactMatch,
      tracks: exactMatch.tracks.map((t) => ({ ...t })),
    };
  }

  // Deterministic realistic playlist derived from any pasted custom URL
  const pool = sourcePlatform === 'spotify' ? midnightTracks : analogTracks;
  const extended = [...pool, ...tokyoTracks.slice(0, 10)].map((t, idx) => ({
    ...t,
    id: `custom-${idx + 1}`,
    index: idx + 1,
    resolved: false,
    removed: false,
  }));

  const slugMatch = trimmed.match(/(?:playlist\/|list=)([A-Za-z0-9_-]{4,})/);
  const shortCode = slugMatch ? slugMatch[1].slice(0, 6).toUpperCase() : 'CUSTOM';

  return {
    id: `custom-${shortCode}`,
    title:
      sourcePlatform === 'spotify'
        ? `Spotify Mix · ${shortCode}`
        : `YouTube Queue · ${shortCode}`,
    curator: 'Imported Link',
    sourcePlatform,
    url: trimmed,
    coverUrl:
      sourcePlatform === 'spotify'
        ? COVER_IMAGES.midnightPulse
        : COVER_IMAGES.analogSessions,
    description: 'Converted directly from pasted playlist link',
    totalDuration: formatTotalDuration(extended.reduce((s, t) => s + t.durationSec, 0)),
    trackCount: extended.length,
    tracks: extended,
  };
}
