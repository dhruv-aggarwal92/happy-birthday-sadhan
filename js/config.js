// Everything you might want to change lives here.
export const CONFIG = {
  name: 'Sadhan',
  from: 'Dhruv',

  // Before this moment (visitor's local time) the site shows a countdown.
  // Add ?preview to the URL to skip it while testing, e.g. index.html?preview
  birthday: '2026-12-02T00:00:00',

  // Music: put songs in site/song/ and run compress_photos.py — they play in order, looping.
  letter: 'letter.txt',
  candles: 5,

  // The story, top to bottom. `section` = photo folder name (lowercase).
  // New photo folders you add are shown automatically as extra carousels.
  chapters: [
    { type: 'hero' },
    {
      type: 'tunnel',
      section: 'main',
      title: 'The Whole Gang',
      subtitle: 'Every photo here is a story we still tell.',
      // these photos come last, in this order; the final one is the photo we fly into
      ending: ['74', 'all2', 'all3', 'all'],
    },
    { type: 'carousel', section: 'solo', title: 'Main Character Energy', subtitle: 'Sadhan, starring as himself.' },
    // 'me' is locked: question + answer live in locks.json
    { type: 'helix', section: 'me', title: 'Dhruv × Sadhan', subtitle: 'Same braincell. Different bodies.' },
    {
      type: 'orbits',
      sections: ['aaru', 'deva', 'priyansha'],
      names: ['Aaru', 'Deva', 'Priyansha'],
      title: 'Your People',
      subtitle: 'The ones who make life louder.',
    },
    {
      type: 'chaos',
      section: 'funny',
      title: 'Chaos Zone 🤡',
      subtitle: 'You asked for this. (You did not.)',
      // photos in this folder show up in the CAPTCHA as "not clowns" (selecting them fails)
      decoys: 'captcha',
      // what the CAPTCHA says when one of those photos is selected (by file name)
      decoyMessages: {
        aaru: 'Aaru maar de isse, Abhi khatam kar de agar side pe hai',
        deva: 'Hai to deva bhai joker jese hi but aaj nahi',
        dhruv: 'Ladle hoshiyari nahi, unselect kar de muje bete',
      },
    },
    { type: 'vault', section: 'us', title: 'Us', subtitle: 'Some memories deserve a lock.' },
    { type: 'letter' },
    { type: 'finale' },
  ],
};
