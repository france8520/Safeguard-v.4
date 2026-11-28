/*
 * English word list.
 *
 * Pattern syntax (shared by every list and by the user's custom words):
 *   word     whole word only            "ass" hides "ass", not "class"
 *   *word*   anywhere inside a word     "*fuck*" hides "motherfucker"
 *   word*    words starting with it     "slut*" hides "slutty"
 *   *word    words ending with it
 *
 * Matching ignores case and accents, undoes common leetspeak (sh1t, $hit, a55),
 * and catches stretched spellings (fuuuck, shiiit).
 *
 * strong  always hidden
 * mild    hidden only in Strict mode
 * allow   never hidden, even if a pattern above matches (fixes false positives)
 *
 * Keep identity words (nationalities, religions, orientations) OUT of these
 * lists. Hiding "gay" or "muslim" is not a profanity filter, it's a bug.
 */
(function (root) {
  'use strict';
  const lists = (root.SafeguardWordlists = root.SafeguardWordlists || {});

  lists.en = {
    strong: [
      // f-word family
      '*fuck*', 'fuk', 'fuks', 'fukk', 'fukker', 'fukkin', 'fuking', 'fuker', 'fck', 'fcking', 'fckin',
      'fcuk', 'fcuking', 'fvck', 'phuck', 'phucking', 'phuk', 'phuking', 'phuq',
      // s-word family
      '*shit*', 'shyt', 'shiz',
      // c-word, b-word, w-word
      '*cunt*', '*bitch*', 'biatch', 'biotch', 'beyotch', 'byatch', '*whore*',
      // anatomy used as insults
      'asshole', 'assholes', 'arsehole', 'arseholes', 'asshat', 'asshats', 'asswipe', 'asswipes',
      'assface', 'asslicker', 'assfuck',
      'dick', 'dicks', 'dickhead', 'dickheads', 'dickface', 'dickwad', 'dickweed', 'dicksucker',
      'cock', 'cocks', 'cockhead', 'cocksucker', 'cocksuckers', 'cocksucking',
      'pussy', 'pussies', 'twat', 'twats', 'clit', 'clits',
      // sexual
      'slut*', 'cumslut', 'skank', 'skanks', 'skanky', 'wank', 'wanked', 'wanking', 'wanker', 'wankers',
      'jizz*', 'cumshot', 'cumshots', 'blowjob', 'blowjobs', 'handjob', 'handjobs', 'rimjob',
      'gangbang', 'gangbangs',
      // generic insults
      'bastard', 'bastards', 'douchebag', 'douchebags', 'motherfucker',
      // slurs (these ARE the bad words, unlike the identity words they target)
      '*nigger*', '*nigga*', 'nigguh',
      'fag', 'fags', 'faggot', 'faggots', 'faggy', 'dyke', 'dykes', 'tranny', 'trannies',
      'retard', 'retards',
      'spic', 'spics', 'gook', 'gooks', 'kike', 'kikes', 'wetback', 'wetbacks', 'beaner', 'beaners',
      'raghead', 'ragheads', 'towelhead', 'towelheads', 'coon', 'coons', 'paki', 'pakis', 'jap', 'japs',
      'wop', 'wops', 'dago', 'dagos', 'gyppo', 'pikey', 'zipperhead', 'porchmonkey', 'junglebunny',
      'jigaboo', 'golliwog',
      // harassment shorthand
      'kys',
    ],

    mild: [
      'ass', 'asses', 'arse', 'arses', 'badass', 'smartass', 'kissass', 'fatass', 'lardass', 'dumbass', 'jackass',
      'butthole', 'buttholes',
      'damn', 'dammit', 'damnit', 'goddamn', 'goddamned', 'goddamnit', 'goddammit',
      'hell', 'crap', 'crappy', 'crapper',
      'piss', 'pissed', 'pissing', 'pisses', 'pissoff',
      'bugger', 'buggered', 'bollocks', 'bollock', 'tosser', 'tossers', 'knobhead', 'bellend', 'pillock',
      'minge', 'slag', 'slags',
      'prick', 'pricks', 'douche', 'douches', 'pecker', 'schlong', 'boner', 'boners',
      'nutsack', 'ballsack', 'jerkoff', 'jackoff',
      'boob', 'boobs', 'boobies', 'tit', 'tits', 'titty', 'titties', 'turd', 'turds',
      'milf', 'thot', 'thots', 'chink', 'chinks',
      'wtf', 'stfu', 'gtfo', 'omfg', 'lmfao', 'ffs',
      // real uses are common: Latin "cum laude", Chorlton-cum-Hardy; "retarded growth"
      'cum', 'retarded',
    ],

    allow: [
      'scunthorpe',     // contains c***
      '*shita*',        // Yamashita, Matsushita, Kinoshita, shitake
      'shiitake', 'shittim',
      'snigger*',       // "to snigger" contains n****r
      'niggard*',       // "niggardly" (= stingy) contains n***a
      'wankel',         // the engine
      'bitche',         // town in France (Rohrbach-lès-Bitche)
      '*shitz',         // surnames: Lipshitz, Lifshitz, Libshitz
      // Phrases protect a word only in that phrase (hyphens count as spaces).
      'maine coon', 'maine coons', 'pussy willow', 'pussy willows',
      'cum laude', 'magna cum laude', 'summa cum laude', 'cum grano salis',
      'moby dick', 'dick whittington', 'dick van dyke', 'dick cheney', 'dick tracy', 'philip k dick', 'philip k. dick',
      'spic and span', 'spick and span', 'chink in the armor', 'chink in the armour', 'chink in his armor', 'chink in her armor',
    ],
  };

  if (typeof module === 'object' && module.exports) module.exports = lists.en;
})(typeof globalThis !== 'undefined' ? globalThis : this);
